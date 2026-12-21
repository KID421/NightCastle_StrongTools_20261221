-- 活動專案：把一場活動的待辦、行事曆、收支與預算串在一起
-- 在 0008 之後，於 Supabase SQL Editor 執行（可重複執行）

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  status text not null default 'planning' check (status in ('planning', 'active', 'done', 'archived')),
  starts_on date,
  ends_on date,
  location text,
  description text,
  color text not null default 'violet',
  budget integer not null default 0 check (budget >= 0), -- 總預算（元）
  lead_id uuid references public.profiles (id) on delete set null,
  created_by uuid default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

-- 分類預算（例：住宿 60,000、餐飲 15,000）
create table if not exists public.project_budget_lines (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  category text not null,
  amount integer not null default 0 check (amount >= 0),
  sort integer not null default 0,
  unique (project_id, category)
);

alter table public.todos add column if not exists project_id uuid references public.projects (id) on delete set null;
alter table public.calendar_events add column if not exists project_id uuid references public.projects (id) on delete set null;
alter table public.transactions add column if not exists project_id uuid references public.projects (id) on delete set null;

create index if not exists todos_project_idx on public.todos (project_id);
create index if not exists calendar_events_project_idx on public.calendar_events (project_id);
create index if not exists transactions_project_idx on public.transactions (project_id);

-- 既有收支上手打的「活動／專案」名稱，自動建立成活動專案並連結
insert into public.projects (name, status, created_by)
select distinct trim(t.project), 'active', (select id from public.profiles where role = 'admin' order by created_at limit 1)
from public.transactions t
where t.project is not null and trim(t.project) <> ''
on conflict (name) do nothing;

update public.transactions t set project_id = p.id
from public.projects p
where t.project_id is null and p.name = trim(t.project);

-- 收支的 project 文字欄位跟著專案名稱同步（圖表與 CSV 仍可用）
create or replace function public.sync_txn_project_name()
returns trigger language plpgsql as $$
begin
  if new.project_id is not null then
    new.project := (select name from public.projects where id = new.project_id);
  elsif tg_op = 'UPDATE' and old.project_id is not null then
    new.project := null;
  end if;
  return new;
end $$;

drop trigger if exists sync_txn_project_name on public.transactions;
create trigger sync_txn_project_name
  before insert or update of project_id on public.transactions
  for each row execute function public.sync_txn_project_name();

-- 專案改名時，連結的收支一起改名（需略過收支的擁有者限制，所以用 security definer）
create or replace function public.rename_project_txns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.transactions set project = new.name where project_id = new.id;
  return new;
end $$;

drop trigger if exists rename_project_txns on public.projects;
create trigger rename_project_txns
  after update of name on public.projects
  for each row when (old.name is distinct from new.name)
  execute function public.rename_project_txns();

-- 權限：夥伴可看、可新增與編輯；只有管理員能刪除專案
alter table public.projects enable row level security;
alter table public.project_budget_lines enable row level security;

drop policy if exists "members read projects" on public.projects;
drop policy if exists "members insert projects" on public.projects;
drop policy if exists "members update projects" on public.projects;
drop policy if exists "admins delete projects" on public.projects;
drop policy if exists "members manage budget lines" on public.project_budget_lines;

create policy "members read projects" on public.projects for select using (public.is_member());
create policy "members insert projects" on public.projects for insert with check (public.is_member());
create policy "members update projects" on public.projects
  for update using (public.is_member()) with check (public.is_member());
create policy "admins delete projects" on public.projects for delete using (public.is_admin());
create policy "members manage budget lines" on public.project_budget_lines
  for all using (public.is_member()) with check (public.is_member());

grant select, insert, update, delete on public.projects, public.project_budget_lines to authenticated;

-- 即時同步
do $$
declare t text;
begin
  foreach t in array array['projects', 'project_budget_lines'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
