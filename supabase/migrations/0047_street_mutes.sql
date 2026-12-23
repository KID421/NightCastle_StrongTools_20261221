-- 0047：夜城街道禁聲（管理員讓某人暫時不能播語音、發表情）
-- 需要先執行過 0024。0027（編輯紀錄）已執行過的話會一起串接。可以重複執行

create table if not exists public.street_mutes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  name text, -- 禁聲當時的名字，給編輯紀錄顯示
  until timestamptz, -- 空白＝直到管理員解除
  reason text not null default '' check (char_length(reason) <= 100),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- 只能透過下面的函式讀寫，原因不會被其他人看到
alter table public.street_mutes enable row level security;
revoke all on public.street_mutes from anon, authenticated;

-- 目前被禁聲的人。街上每個人都需要知道要忽略誰；名字與原因只給管理員和本人
create or replace function public.street_mute_list()
returns table (user_id uuid, name text, until timestamptz, left_ms bigint, reason text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  adm boolean := coalesce(public.is_admin(), false);
begin
  if uid is null or not coalesce(public.is_community(), false) then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  return query
  select m.user_id,
    case when adm or m.user_id = uid then p.display_name end,
    m.until,
    ceil(extract(epoch from m.until - now()) * 1000)::bigint,
    case when adm or m.user_id = uid then m.reason end
  from public.street_mutes m join public.profiles p on p.id = m.user_id
  where (m.until is null or m.until > now()) and p.role::text <> 'admin'
  order by m.created_at desc;
end $$;
revoke all on function public.street_mute_list() from public, anon;
grant execute on function public.street_mute_list() to authenticated;

-- 禁聲；已經被禁聲的人會改成新的時間與原因。p_minutes 空白＝直到管理員解除
create or replace function public.street_mute(p_user uuid, p_minutes integer default null, p_reason text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  target public.profiles;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception '只有管理員可以禁聲' using errcode = '42501';
  end if;
  if p_minutes is not null and p_minutes not between 1 and 525600 then
    raise exception '禁聲時間要在 1 分鐘到 1 年之間';
  end if;
  select * into target from public.profiles p where p.id = p_user;
  if target.id is null then raise exception '找不到這位成員'; end if;
  if target.role::text = 'admin' then raise exception '不能禁聲管理員'; end if;

  insert into public.street_mutes as m (user_id, name, until, reason, created_by)
  values (p_user, target.display_name, now() + make_interval(mins => p_minutes),
    left(btrim(coalesce(p_reason, '')), 100), auth.uid())
  on conflict (user_id) do update
  set name = excluded.name, until = excluded.until, reason = excluded.reason,
      created_by = excluded.created_by, created_at = now();
end $$;
revoke all on function public.street_mute(uuid, integer, text) from public, anon;
grant execute on function public.street_mute(uuid, integer, text) to authenticated;

create or replace function public.street_unmute(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception '只有管理員可以解除禁聲' using errcode = '42501';
  end if;
  delete from public.street_mutes m where m.user_id = p_user;
end $$;
revoke all on function public.street_unmute(uuid) from public, anon;
grant execute on function public.street_unmute(uuid) to authenticated;

-- 編輯紀錄（0027）：不記原因
do $$
begin
  if to_regprocedure('public.write_activity_log()') is not null then
    drop trigger if exists zz_activity_street_mutes on public.street_mutes;
    create trigger zz_activity_street_mutes after insert or update or delete on public.street_mutes
      for each row execute function public.write_activity_log('skip', 'user_id,reason', '');
  end if;
end $$;
