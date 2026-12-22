-- 0044：抽獎名單可以加入平台現有成員（挑選或 @ 標記）
-- 在 0037、0038 之後，於 Supabase SQL Editor 執行（可重複執行）
-- 同一個人不會有兩次機會：成員、報名者、中獎紀錄用平台帳號互相比對

alter table public.raffle_guests add column if not exists member_id uuid references public.profiles (id) on delete cascade;
alter table public.raffle_winners add column if not exists member_id uuid references public.profiles (id) on delete set null;

-- 手打的名字不能重複；成員改用帳號判斷，所以暱稱相同的兩位成員都能加入
alter table public.raffle_guests drop constraint if exists raffle_guests_project_id_name_key;
create unique index if not exists raffle_guests_name_key on public.raffle_guests (project_id, name) where member_id is null;
create unique index if not exists raffle_guests_member_key on public.raffle_guests (project_id, member_id) where member_id is not null;

-- 已經抽過的紀錄補上帳號
update public.raffle_winners w set member_id = r.user_id
from public.registrations r
where r.id = w.registration_id and w.member_id is null and r.user_id is not null;

-- ===== 可以抽的名單 =====
drop function if exists public.raffle_pool(uuid, uuid);
create function public.raffle_pool(p_project uuid, p_prize uuid default null)
returns table (id uuid, kind text, name text, discord text, member_id uuid)
language sql stable security definer set search_path = public as $$
  with repeatable as (
    select coalesce((select z.allow_repeat from public.raffle_prizes z where z.id = p_prize and z.project_id = p_project), false) as ok
  ),
  taken as ( -- 中過獎的人；不在場或放棄的人之後都不再抽
    select w.registration_id, w.guest_id, w.member_id from public.raffle_winners w
    where w.project_id = p_project
      and (w.status = 'forfeited' or w.prize_id = p_prize or not (select ok from repeatable))
  ),
  regs as ( -- 已報到，而且票種可以抽
    select r.id, r.name, r.discord, r.user_id
    from public.registrations r
    where public.is_member() and r.project_id = p_project
      and r.status in ('paid', 'free') and r.checked_in_at is not null
      and not exists (select 1 from public.raffle_settings s where s.project_id = p_project
                      and cardinality(s.ticket_ids) > 0 and (r.ticket_type_id = any (s.ticket_ids)) is not true)
  )
  select r.id, 'reg', r.name, r.discord, r.user_id
  from regs r
  where not exists (select 1 from public.raffle_exclusions x where x.registration_id = r.id)
    and not exists (select 1 from taken t where t.registration_id = r.id or t.member_id = r.user_id)
  union all
  select g.id, 'guest', coalesce(p.display_name, g.name), null, g.member_id
  from public.raffle_guests g left join public.profiles p on p.id = g.member_id
  where public.is_member() and g.project_id = p_project
    and not exists (select 1 from taken t where t.guest_id = g.id or t.member_id = g.member_id)
    -- 已經在報到名單上的人（同帳號、同姓名或同 Discord 名稱）只算報到的那一位
    and not exists (
      select 1 from regs r
      where r.user_id = g.member_id
         or lower(btrim(r.name)) = lower(btrim(coalesce(p.display_name, g.name)))
         or lower(ltrim(btrim(r.discord), '@')) = lower(btrim(coalesce(p.display_name, g.name)))
    )
$$;
revoke all on function public.raffle_pool(uuid, uuid) from public, anon;
grant execute on function public.raffle_pool(uuid, uuid) to authenticated;

-- 加入名單：手打的名字與平台成員，已經在名單上的略過。回傳新加入幾位
create or replace function public.raffle_add(p_project uuid, p_names text[] default '{}', p_members uuid[] default '{}')
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_names integer;
  v_members integer;
begin
  if not public.is_member() then raise exception '只有夥伴可以修改抽獎名單'; end if;
  insert into public.raffle_guests (project_id, name)
  select distinct p_project, btrim(n) from unnest(p_names) n where btrim(n) <> ''
  on conflict do nothing;
  get diagnostics v_names = row_count;
  insert into public.raffle_guests (project_id, name, member_id)
  select p_project, left(coalesce(nullif(btrim(p.display_name), ''), '未命名'), 50), p.id
  from public.profiles p where p.id = any (p_members) and p.role::text <> 'pending'
  on conflict do nothing;
  get diagnostics v_members = row_count;
  return v_names + v_members;
end $$;
revoke all on function public.raffle_add(uuid, text[], uuid[]) from public, anon;
grant execute on function public.raffle_add(uuid, text[], uuid[]) to authenticated;

-- 抽獎：和 0037 相同，只多記錄得獎人的平台帳號
create or replace function public.raffle_draw(p_prize uuid, p_count integer, p_batch uuid)
returns setof public.raffle_winners language plpgsql security definer set search_path = public as $$
declare
  z public.raffle_prizes;
  v_left integer;
begin
  if not public.is_member() then raise exception '只有夥伴可以抽獎'; end if;
  if p_batch is null then raise exception '缺少抽獎代碼'; end if;
  select * into z from public.raffle_prizes where id = p_prize;
  if z.id is null then raise exception '找不到這個獎項'; end if;

  -- 同一個活動一次只能有一個人在抽
  perform pg_advisory_xact_lock(hashtextextended('raffle:' || z.project_id, 0));
  if exists (select 1 from public.raffle_winners where batch = p_batch) then
    return query select * from public.raffle_winners where batch = p_batch and prize_id = p_prize order by name;
    return;
  end if;

  select quantity - (select count(*) from public.raffle_winners w where w.prize_id = p_prize and w.status = 'won')
    into v_left from public.raffle_prizes where id = p_prize;
  if v_left <= 0 then raise exception '「%」已經全部抽出', z.name; end if;

  insert into public.raffle_settings (project_id, current_prize) values (z.project_id, z.id)
  on conflict (project_id) do update set current_prize = excluded.current_prize;

  return query
  insert into public.raffle_winners (project_id, prize_id, batch, registration_id, guest_id, member_id, name, discord, drawn_by)
  select z.project_id, z.id, p_batch,
         case when p.kind = 'reg' then p.id end, case when p.kind = 'guest' then p.id end, p.member_id,
         p.name, p.discord, auth.uid()
  from public.raffle_pool(z.project_id, z.id) p
  order by gen_random_uuid() -- 密碼學等級的亂數
  limit least(greatest(coalesce(p_count, 1), 1), v_left, 50)
  returning *;
  if not found then raise exception '沒有可以抽的人，請確認報到名單'; end if;
end $$;
