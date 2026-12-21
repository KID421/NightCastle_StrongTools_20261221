-- 夜城工具人平台：待辦、行事曆、記帳
-- 在 0001 之後，於 Supabase SQL Editor 執行

-- 待辦 ------------------------------------------------------------
create type public.todo_status as enum ('todo', 'doing', 'done');

create table public.todos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  status public.todo_status not null default 'todo',
  assignee_id uuid references public.profiles (id) on delete set null,
  due_date date,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);

-- 行事曆 ----------------------------------------------------------
create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  location text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);

-- 記帳 ------------------------------------------------------------
create type public.txn_kind as enum ('income', 'expense');

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  occurred_on date not null default current_date,
  kind public.txn_kind not null,
  amount integer not null check (amount > 0), -- 新台幣，元
  category text not null,
  project text,          -- 例：宜蘭 Game Jam
  note text,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);

create index on public.todos (status);
create index on public.calendar_events (starts_at);
create index on public.transactions (occurred_on);
create index on public.transactions (project);

-- 權限：開通的夥伴都能讀寫（內部工具），待審核者看不到任何資料
alter table public.todos enable row level security;
alter table public.calendar_events enable row level security;
alter table public.transactions enable row level security;

create policy "members manage todos" on public.todos
  for all using (public.is_member()) with check (public.is_member());

create policy "members manage events" on public.calendar_events
  for all using (public.is_member()) with check (public.is_member());

-- 記帳：夥伴可看、可新增；只能改刪自己建立的，管理員可改刪全部
create policy "members read txns" on public.transactions
  for select using (public.is_member());
create policy "members insert txns" on public.transactions
  for insert with check (public.is_member() and created_by = auth.uid());
create policy "owner or admin update txns" on public.transactions
  for update using (public.is_admin() or (public.is_member() and created_by = auth.uid()))
  with check (public.is_admin() or (public.is_member() and created_by = auth.uid()));
create policy "owner or admin delete txns" on public.transactions
  for delete using (public.is_admin() or (public.is_member() and created_by = auth.uid()));
