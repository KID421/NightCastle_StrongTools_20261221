-- 0083：活動座位安排——餐廳桌椅平面圖、座位、桌長
-- 在 0027、0057 之後，於 Supabase SQL Editor 執行（可重複執行）。不會更動現有的報名資料

-- 桌子；shape = mark 是場地標示（入口、吧台），沒有椅子
create table if not exists public.seat_tables (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 20),
  shape text not null default 'rect' check (shape in ('rect', 'tall', 'round', 'mark')),
  seats integer not null default 6 check (seats between 0 and 30),
  x integer not null default 0 check (x between 0 and 6000),
  y integer not null default 0 check (y between 0 and 6000),
  sort integer not null default 0,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((shape = 'mark') = (seats = 0))
);
create index if not exists seat_tables_project_idx on public.seat_tables (project_id, sort);

-- 要入座的人：報名者（registration_id），或手動加入的名字（name，例如攜伴、店家）
create table if not exists public.seat_people (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  registration_id uuid unique references public.registrations (id) on delete cascade,
  name text check (char_length(btrim(name)) between 1 and 30),
  table_id uuid references public.seat_tables (id) on delete cascade, -- 刪桌子前觸發器會先讓大家離開座位，不會刪到人
  seat_no integer check (seat_no between 1 and 30),
  is_leader boolean not null default false, -- 桌長一定坐在自己那桌
  created_at timestamptz not null default now(),
  check ((registration_id is null) <> (name is null)),
  check ((table_id is null) = (seat_no is null)),
  check (table_id is not null or not is_leader),
  -- 一張椅子只坐一個人；整句執行完才檢查，兩個人才能直接交換
  constraint seat_people_seat_key unique (table_id, seat_no) deferrable initially immediate
);
create index if not exists seat_people_project_idx on public.seat_people (project_id);
create unique index if not exists seat_people_leader_key on public.seat_people (table_id) where is_leader;

alter table public.seat_tables enable row level security;
alter table public.seat_people enable row level security;
revoke all on public.seat_tables, public.seat_people from anon, authenticated;
grant select, insert, update, delete on public.seat_tables to authenticated;
-- 誰坐哪裡只能透過下面的函式改；網頁只能直接增刪手動加入的名字
grant select, delete on public.seat_people to authenticated;
grant insert (project_id, name) on public.seat_people to authenticated;
drop policy if exists "members manage seat tables" on public.seat_tables;
drop policy if exists "members read seat people" on public.seat_people;
drop policy if exists "members add seat guests" on public.seat_people;
drop policy if exists "members delete seat guests" on public.seat_people;
create policy "members manage seat tables" on public.seat_tables for all using (public.is_member()) with check (public.is_member());
create policy "members read seat people" on public.seat_people for select using (public.is_member());
create policy "members add seat guests" on public.seat_people for insert with check (public.is_member() and registration_id is null);
create policy "members delete seat guests" on public.seat_people for delete using (public.is_member() and registration_id is null);

-- 減少椅子或刪除桌子時，坐在那裡的人回到「還沒排」
create or replace function public.seat_tables_release()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    -- 刪除整個活動時，座位會跟著一起刪除，不用處理
    if not exists (select 1 from public.projects where id = old.project_id) then return old; end if;
    update public.seat_people set table_id = null, seat_no = null, is_leader = false where table_id = old.id;
    return old;
  end if;
  update public.seat_people set table_id = null, seat_no = null, is_leader = false
  where table_id = new.id and seat_no > new.seats;
  return new;
end $$;
drop trigger if exists seat_tables_release_del on public.seat_tables;
create trigger seat_tables_release_del before delete on public.seat_tables
  for each row execute function public.seat_tables_release();
drop trigger if exists seat_tables_release_upd on public.seat_tables;
create trigger seat_tables_release_upd after update of seats on public.seat_tables
  for each row when (new.seats < old.seats) execute function public.seat_tables_release();

-- 取消或退款的人自動讓出座位
create or replace function public.seat_release_registration()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.seat_people set table_id = null, seat_no = null, is_leader = false
  where registration_id = new.id and table_id is not null;
  return null;
end $$;
drop trigger if exists seat_release_registration on public.registrations;
create trigger seat_release_registration after update of status on public.registrations
  for each row when (new.status not in ('paid', 'free', 'pending')) execute function public.seat_release_registration();
revoke all on function public.seat_tables_release(), public.seat_release_registration() from public, anon, authenticated;

-- 找出（或建立）這個人的座位資料；p_ref 是報名 ID 或手動名字的 ID。不能排位的回傳 null
create or replace function public.seat_person(p_project uuid, p_ref uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select s.id into v from public.seat_people s
  left join public.registrations r on r.id = s.registration_id
  where s.project_id = p_project and p_ref in (s.id, s.registration_id)
    and (r.id is null or r.status in ('paid', 'free', 'pending'));
  if v is null then
    insert into public.seat_people (project_id, registration_id)
    select r.project_id, r.id from public.registrations r
    where r.id = p_ref and r.project_id = p_project and r.status in ('paid', 'free', 'pending')
    on conflict (registration_id) do nothing returning id into v;
  end if;
  return v;
end $$;
revoke all on function public.seat_person(uuid, uuid) from public, anon, authenticated;

-- 坐到某張椅子；椅子上有人就交換（對方回到原本的位子，或回到「還沒排」）。p_table 空白＝離開座位
create or replace function public.seat_move(p_project uuid, p_ref uuid, p_table uuid default null, p_seat integer default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  me public.seat_people;
  v uuid;
  other uuid;
begin
  if not coalesce(public.is_member(), false) then raise exception '只有夥伴可以安排座位' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('seats:' || p_project::text));
  v := public.seat_person(p_project, p_ref); -- 要先執行：可能會新增一筆
  select * into me from public.seat_people where id = v;
  if me.id is null then raise exception '這位已經不在報名名單上，請重新整理'; end if;
  if p_table is null then
    update public.seat_people set table_id = null, seat_no = null, is_leader = false where id = me.id;
    return;
  end if;
  if not exists (select 1 from public.seat_tables t where t.id = p_table and t.project_id = p_project and p_seat between 1 and t.seats) then
    raise exception '這個座位已經不存在，請重新整理';
  end if;
  select id into other from public.seat_people where table_id = p_table and seat_no = p_seat and id <> me.id;
  -- 換到別桌就不再是桌長；同一桌換位子不影響
  update public.seat_people s set
    table_id = case when s.id = me.id then p_table else me.table_id end,
    seat_no = case when s.id = me.id then p_seat else me.seat_no end,
    is_leader = s.is_leader and me.table_id is not distinct from p_table
  where s.id in (me.id, other);
end $$;

-- 設定或取消桌長；一桌只有一位，設新的會換掉原本的
create or replace function public.seat_leader(p_project uuid, p_ref uuid, p_on boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare me public.seat_people;
begin
  if not coalesce(public.is_member(), false) then raise exception '只有夥伴可以安排座位' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('seats:' || p_project::text));
  select * into me from public.seat_people where project_id = p_project and p_ref in (id, registration_id);
  if me.table_id is null then raise exception '要先入座才能當桌長'; end if;
  update public.seat_people set is_leader = false where table_id = me.table_id and is_leader;
  if p_on then update public.seat_people set is_leader = true where id = me.id; end if;
end $$;

-- 一次套用整份座位（自動排位、復原用）。p_rows＝[{ref, table_id, seat, leader}]
-- p_reset：先清空所有座位；否則只填空位，不動已經坐好的人。椅子被別人先坐走的略過
create or replace function public.seat_apply(p_project uuid, p_rows jsonb, p_reset boolean default false)
returns integer language plpgsql security definer set search_path = public as $$
declare
  x record;
  v uuid;
  placed integer := 0;
begin
  if not coalesce(public.is_member(), false) then raise exception '只有夥伴可以安排座位' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 1000 then raise exception '一次最多排 1000 位'; end if;
  perform pg_advisory_xact_lock(hashtext('seats:' || p_project::text));
  if p_reset then
    update public.seat_people set table_id = null, seat_no = null, is_leader = false where project_id = p_project and table_id is not null;
  end if;
  for x in select * from jsonb_to_recordset(p_rows) as r(ref uuid, table_id uuid, seat integer, leader boolean) loop
    if not exists (select 1 from public.seat_tables t where t.id = x.table_id and t.project_id = p_project and x.seat between 1 and t.seats) then continue; end if;
    v := public.seat_person(p_project, x.ref);
    if v is null then continue; end if;
    update public.seat_people s set table_id = x.table_id, seat_no = x.seat
    where s.id = v and s.table_id is null
      and not exists (select 1 from public.seat_people o where o.table_id = x.table_id and o.seat_no = x.seat);
    if found then placed := placed + 1; end if;
    if x.leader then
      update public.seat_people s set is_leader = true
      where s.id = v and s.table_id = x.table_id
        and not exists (select 1 from public.seat_people o where o.table_id = x.table_id and o.is_leader);
    end if;
  end loop;
  return placed;
end $$;

revoke all on function public.seat_move(uuid, uuid, uuid, integer), public.seat_leader(uuid, uuid, boolean),
  public.seat_apply(uuid, jsonb, boolean) from public, anon;
grant execute on function public.seat_move(uuid, uuid, uuid, integer), public.seat_leader(uuid, uuid, boolean),
  public.seat_apply(uuid, jsonb, boolean) to authenticated;

-- 編輯紀錄只記桌子，不記每個人換位子
drop trigger if exists zz_activity_seat_tables on public.seat_tables;
create trigger zz_activity_seat_tables after insert or update or delete on public.seat_tables
  for each row execute function public.write_activity_log('only', 'project_id,name,seats', '');

do $$
declare t text;
begin
  foreach t in array array['seat_tables', 'seat_people'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
exception when undefined_object then null;
end $$;

-- 執行後應該是 true
select to_regclass('public.seat_people') is not null as 座位安排可以使用;
