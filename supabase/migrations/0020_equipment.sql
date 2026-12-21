-- 0020：器材借用——器材清單、預約與借出、歸還、逾期提醒
-- 在 0019 之後，於 Supabase SQL Editor 執行（可重複執行）

create table if not exists public.equipment (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  category text not null default '其他',
  code text, -- 財產編號或貼紙編號
  location text, -- 平常放哪裡
  keeper_id uuid references public.profiles (id) on delete set null, -- 保管人
  notes text,
  photo text,
  status text not null default 'available' check (status in ('available', 'maintenance', 'retired')),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists equipment_code_key on public.equipment (lower(code)) where code is not null;

create table if not exists public.equipment_loans (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null references public.equipment (id) on delete cascade,
  borrower_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  purpose text check (length(purpose) <= 300),
  starts_on date not null default (now() at time zone 'Asia/Taipei')::date,
  due_on date not null,
  status text not null default 'reserved' check (status in ('reserved', 'out', 'returned', 'cancelled')),
  out_at timestamptz,
  returned_at timestamptz,
  return_note text check (length(return_note) <= 300),
  handled_by uuid references public.profiles (id) on delete set null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (due_on >= starts_on)
);
create index if not exists equipment_loans_equipment_idx on public.equipment_loans (equipment_id, starts_on);
create index if not exists equipment_loans_active_idx on public.equipment_loans (due_on) where status in ('reserved', 'out');

-- 同一件器材的預約／借出日期不能重疊；送修或報廢的器材不能借
create or replace function public.check_equipment_loan()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  e public.equipment;
  clash public.equipment_loans;
begin
  if new.status = 'out' and (tg_op = 'INSERT' or old.status <> 'out') then
    new.out_at := coalesce(new.out_at, now());
    new.handled_by := coalesce(new.handled_by, auth.uid());
  end if;
  if new.status = 'returned' and (tg_op = 'INSERT' or old.status <> 'returned') then
    new.returned_at := coalesce(new.returned_at, now());
    new.handled_by := coalesce(auth.uid(), new.handled_by);
  end if;
  if new.status not in ('reserved', 'out') then return new; end if;
  select * into e from public.equipment where id = new.equipment_id for update;
  if e.status <> 'available' and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    raise exception '「%」目前%，不能借用', e.name, case e.status when 'maintenance' then '送修中' else '已報廢' end;
  end if;
  select * into clash from public.equipment_loans l
  where l.equipment_id = new.equipment_id and l.id <> new.id and l.status in ('reserved', 'out')
    and daterange(l.starts_on, l.due_on, '[]') && daterange(new.starts_on, new.due_on, '[]')
  limit 1;
  if clash.id is not null then
    raise exception '「%」在 % – % 已經被 % %了', e.name, to_char(clash.starts_on, 'MM/DD'), to_char(clash.due_on, 'MM/DD'),
      public.discord_name(clash.borrower_id), case clash.status when 'out' then '借走' else '預約' end;
  end if;
  return new;
end $$;
drop trigger if exists check_equipment_loan on public.equipment_loans;
create trigger check_equipment_loan before insert or update on public.equipment_loans
  for each row execute function public.check_equipment_loan();

-- 權限：夥伴都能管理器材與借用（內部互信），刪除器材限管理員
alter table public.equipment enable row level security;
alter table public.equipment_loans enable row level security;
drop policy if exists "members read equipment" on public.equipment;
drop policy if exists "members add equipment" on public.equipment;
drop policy if exists "members update equipment" on public.equipment;
drop policy if exists "admins delete equipment" on public.equipment;
create policy "members read equipment" on public.equipment for select using (public.is_member());
create policy "members add equipment" on public.equipment for insert with check (public.is_member());
create policy "members update equipment" on public.equipment for update using (public.is_member()) with check (public.is_member());
create policy "admins delete equipment" on public.equipment for delete using (public.is_admin());

drop policy if exists "members manage loans" on public.equipment_loans;
drop policy if exists "members read loans" on public.equipment_loans;
drop policy if exists "members add loans" on public.equipment_loans;
drop policy if exists "members update loans" on public.equipment_loans;
drop policy if exists "delete own or admin loans" on public.equipment_loans;
create policy "members read loans" on public.equipment_loans for select using (public.is_member());
create policy "members add loans" on public.equipment_loans for insert with check (public.is_member());
create policy "members update loans" on public.equipment_loans for update using (public.is_member()) with check (public.is_member());
create policy "delete own or admin loans" on public.equipment_loans for delete
  using (public.is_admin() or (created_by = auth.uid() and status in ('reserved', 'cancelled')));

grant select, insert, update, delete on public.equipment, public.equipment_loans to authenticated;

-- 站內通知：幫別人登記借用時通知借用人
create or replace function public.inbox_equipment_loan()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.borrower_id is distinct from auth.uid() and new.status in ('reserved', 'out') then
    perform public.notify_inbox(array[new.borrower_id], 'equipment',
      public.discord_name(auth.uid()) || ' 幫你' || case new.status when 'out' then '借出' else '預約' end || '了器材',
      (select name from public.equipment where id = new.equipment_id) || '（' || to_char(new.starts_on, 'MM/DD') || ' – '
        || to_char(new.due_on, 'MM/DD') || '）',
      'equipment?loan=' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists inbox_equipment_loan on public.equipment_loans;
create trigger inbox_equipment_loan after insert on public.equipment_loans
  for each row execute function public.inbox_equipment_loan();

-- 每天早上 9 點：提醒今天到期、已經逾期還沒歸還的人
create or replace function public.equipment_reminders()
returns integer language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Taipei')::date;
  l record;
  n integer := 0;
begin
  for l in
    select el.*, e.name from public.equipment_loans el join public.equipment e on e.id = el.equipment_id
    where el.status = 'out' and el.due_on <= today
  loop
    n := n + public.notify_inbox(array[l.borrower_id], 'equipment',
      case when l.due_on = today then '今天要歸還器材：' else '器材已逾期 ' || (today - l.due_on) || ' 天：' end || l.name,
      '借用期間 ' || to_char(l.starts_on, 'MM/DD') || ' – ' || to_char(l.due_on, 'MM/DD') || '，歸還後請在器材借用頁按「歸還」',
      'equipment?loan=' || l.id, null);
  end loop;
  return n;
end $$;
revoke all on function public.equipment_reminders() from public, anon, authenticated;

do $$ begin
  perform cron.schedule('nightcastle-equipment-reminders', '0 1 * * *', 'select public.equipment_reminders()');
exception when others then raise notice 'cron 排程略過：%', sqlerrm;
end $$;

-- 照片放在 project-photos 的 equipment/ 資料夾（沿用既有的夥伴權限）

-- 即時同步
do $$
declare t text;
begin
  foreach t in array array['equipment', 'equipment_loans'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
