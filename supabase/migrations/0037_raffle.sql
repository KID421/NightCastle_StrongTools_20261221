-- 0037：抽獎大螢幕——獎項、抽獎、中獎紀錄
-- 在 0036 之後，於 Supabase SQL Editor 執行（可重複執行）
--
-- 抽獎由資料庫執行：前端只能要求「抽這個獎項」，不能指定誰中獎，也不能直接改中獎紀錄。
-- 名單＝已付款或免費、而且已報到的報名者，加上手動加入的名字，扣掉不參加抽獎與已中獎的人。

create table if not exists public.raffle_prizes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  sponsor text check (length(sponsor) <= 60),
  quantity integer not null default 1 check (quantity between 1 and 500),
  photo text,
  allow_repeat boolean not null default false, -- 已經中過其他獎的人也能抽（加碼獎用）
  sort integer not null default 0,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists raffle_prizes_project_idx on public.raffle_prizes (project_id, sort);

create table if not exists public.raffle_settings (
  project_id uuid primary key references public.projects (id) on delete cascade,
  ticket_ids uuid[] not null default '{}', -- 空的＝所有票種都能抽
  name_style text not null default 'discord' check (name_style in ('discord', 'masked', 'full')),
  current_prize uuid references public.raffle_prizes (id) on delete set null -- 大螢幕現在顯示的獎項
);

-- 手動加入的名字（現場來賓，或是報名不在平台上的人）
create table if not exists public.raffle_guests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 50),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, name)
);

-- 不參加抽獎的報名者（例如主辦、工作人員）
create table if not exists public.raffle_exclusions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  registration_id uuid not null unique references public.registrations (id) on delete cascade,
  name text not null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.raffle_winners (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  prize_id uuid not null references public.raffle_prizes (id), -- 抽過的獎項不能刪除
  batch uuid not null, -- 同一次抽出的人
  registration_id uuid references public.registrations (id) on delete set null,
  guest_id uuid references public.raffle_guests (id) on delete set null,
  name text not null, -- 抽出當時的名字，之後刪除報名也看得到
  discord text,
  status text not null default 'won' check (status in ('won', 'forfeited')),
  claimed_at timestamptz,
  claimed_by uuid references public.profiles (id) on delete set null,
  drawn_by uuid references public.profiles (id) on delete set null,
  drawn_at timestamptz not null default now()
);
create index if not exists raffle_winners_project_idx on public.raffle_winners (project_id, drawn_at);
create index if not exists raffle_winners_prize_idx on public.raffle_winners (prize_id);

-- ===== 權限 =====
alter table public.raffle_prizes enable row level security;
alter table public.raffle_settings enable row level security;
alter table public.raffle_guests enable row level security;
alter table public.raffle_exclusions enable row level security;
alter table public.raffle_winners enable row level security;

do $$
declare t text;
begin
  foreach t in array array['raffle_prizes', 'raffle_settings', 'raffle_guests', 'raffle_exclusions'] loop
    execute format('drop policy if exists "members manage raffle" on public.%I', t);
    execute format('create policy "members manage raffle" on public.%I for all using (public.is_member()) with check (public.is_member())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- 中獎紀錄只能看；新增與修改一律走下面的函式
drop policy if exists "members read raffle winners" on public.raffle_winners;
create policy "members read raffle winners" on public.raffle_winners for select using (public.is_member());
revoke all on public.raffle_winners from anon, authenticated;
grant select on public.raffle_winners to authenticated;

-- ===== 可以抽的名單 =====
create or replace function public.raffle_pool(p_project uuid, p_prize uuid default null)
returns table (id uuid, kind text, name text, discord text)
language sql stable security definer set search_path = public as $$
  with repeatable as (
    select coalesce((select z.allow_repeat from public.raffle_prizes z where z.id = p_prize and z.project_id = p_project), false) as ok
  ),
  taken as ( -- 中過獎的人；不在場或放棄的人之後都不再抽
    select w.registration_id, w.guest_id from public.raffle_winners w
    where w.project_id = p_project
      and (w.status = 'forfeited' or w.prize_id = p_prize or not (select ok from repeatable))
  )
  select r.id, 'reg', r.name, r.discord
  from public.registrations r
  where public.is_member() and r.project_id = p_project
    and r.status in ('paid', 'free') and r.checked_in_at is not null
    and not exists (select 1 from public.raffle_settings s where s.project_id = p_project
                    and cardinality(s.ticket_ids) > 0 and (r.ticket_type_id = any (s.ticket_ids)) is not true)
    and not exists (select 1 from public.raffle_exclusions x where x.registration_id = r.id)
    and not exists (select 1 from taken t where t.registration_id = r.id)
  union all
  select g.id, 'guest', g.name, null
  from public.raffle_guests g
  where public.is_member() and g.project_id = p_project
    and not exists (select 1 from taken t where t.guest_id = g.id)
    -- 手動名單和報到名單同名時只算報到的那一位，避免一個人有兩次機會
    and not exists (select 1 from public.registrations r where r.project_id = p_project
                    and r.status in ('paid', 'free') and r.checked_in_at is not null
                    and lower(btrim(r.name)) = lower(btrim(g.name)))
$$;

-- ===== 抽獎 =====
-- p_batch 由前端產生：網路斷線後用同一個代碼重送，會拿回同一批結果，不會多抽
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
  insert into public.raffle_winners (project_id, prize_id, batch, registration_id, guest_id, name, discord, drawn_by)
  select z.project_id, z.id, p_batch,
         case when p.kind = 'reg' then p.id end, case when p.kind = 'guest' then p.id end,
         p.name, p.discord, auth.uid()
  from public.raffle_pool(z.project_id, z.id) p
  order by gen_random_uuid() -- 密碼學等級的亂數
  limit least(greatest(coalesce(p_count, 1), 1), v_left, 50)
  returning *;
  if not found then raise exception '沒有可以抽的人，請確認報到名單'; end if;
end $$;

-- 不在場或放棄：名額釋出，這個人之後不再抽。p_undo＝恢復中獎（名額還在才行）
create or replace function public.raffle_forfeit(p_winner uuid, p_undo boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  w public.raffle_winners;
begin
  if not public.is_member() then raise exception '只有夥伴可以修改中獎紀錄'; end if;
  select * into w from public.raffle_winners where id = p_winner;
  if w.id is null then raise exception '找不到這筆中獎紀錄'; end if;
  perform pg_advisory_xact_lock(hashtextextended('raffle:' || w.project_id, 0));
  select * into w from public.raffle_winners where id = p_winner for update;
  if p_undo then
    if w.status = 'won' then return; end if;
    if (select count(*) from public.raffle_winners x where x.prize_id = w.prize_id and x.status = 'won')
       >= (select quantity from public.raffle_prizes where id = w.prize_id) then
      raise exception '這個獎項已經補抽給別人了，請先調高數量';
    end if;
    update public.raffle_winners set status = 'won' where id = w.id;
  else
    if w.claimed_at is not null then raise exception '% 已經領獎，請先取消領獎', w.name; end if;
    update public.raffle_winners set status = 'forfeited' where id = w.id;
  end if;
end $$;

create or replace function public.raffle_claim(p_winner uuid, p_undo boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception '只有夥伴可以登記領獎'; end if;
  update public.raffle_winners
     set claimed_at = case when p_undo then null else now() end,
         claimed_by = case when p_undo then null else auth.uid() end
   where id = p_winner and status = 'won' and (claimed_at is null) <> p_undo;
end $$;

-- 清空中獎紀錄（彩排後用）：只有管理員
create or replace function public.raffle_reset(p_project uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception '只有管理員可以清空中獎紀錄'; end if;
  perform pg_advisory_xact_lock(hashtextextended('raffle:' || p_project, 0));
  delete from public.raffle_winners where project_id = p_project;
end $$;

revoke all on function public.raffle_pool(uuid, uuid), public.raffle_draw(uuid, integer, uuid),
  public.raffle_forfeit(uuid, boolean), public.raffle_claim(uuid, boolean), public.raffle_reset(uuid) from public, anon;
grant execute on function public.raffle_pool(uuid, uuid), public.raffle_draw(uuid, integer, uuid),
  public.raffle_forfeit(uuid, boolean), public.raffle_claim(uuid, boolean), public.raffle_reset(uuid) to authenticated;

-- ===== 編輯紀錄（0027）=====
do $$
declare x record;
begin
  for x in
    select * from (values
      ('raffle_prizes', 'skip', 'sort'),
      ('raffle_settings', 'only', 'project_id,ticket_ids,name_style'),
      ('raffle_guests', 'skip', ''),
      ('raffle_exclusions', 'skip', 'registration_id'),
      ('raffle_winners', 'only', 'project_id,prize_id,name,status,claimed_at')
    ) as v (tbl, mode, cols)
  loop
    execute format('drop trigger if exists zz_activity_%1$s on public.%1$I', x.tbl);
    execute format(
      'create trigger zz_activity_%1$s after insert or update or delete on public.%1$I for each row execute function public.write_activity_log(%2$L, %3$L, '''')',
      x.tbl, x.mode, x.cols);
  end loop;
end $$;

-- ===== 即時同步（手機遙控大螢幕）=====
do $$
declare t text;
begin
  foreach t in array array['raffle_prizes', 'raffle_settings', 'raffle_guests', 'raffle_exclusions', 'raffle_winners'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
