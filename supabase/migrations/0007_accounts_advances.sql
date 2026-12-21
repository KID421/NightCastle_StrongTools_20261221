-- 夜城資產帳戶、成員代墊、還款轉帳、帳戶間轉帳

-- 資產帳戶（銀行、現金、電子支付…）
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'bank' check (kind in ('bank', 'cash', 'ewallet', 'other')),
  opening_balance integer not null default 0, -- 開帳餘額（元）
  archived boolean not null default false,
  sort integer not null default 0,
  created_by uuid default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);

-- 還款：夜城帳戶轉給代墊的成員
create table if not exists public.reimbursements (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles (id),
  account_id uuid not null references public.accounts (id),
  amount integer not null check (amount > 0),
  paid_on date not null default current_date,
  note text,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);

-- 帳戶間轉帳（例：現金存進銀行）
create table if not exists public.account_transfers (
  id uuid primary key default gen_random_uuid(),
  from_account uuid not null references public.accounts (id),
  to_account uuid not null references public.accounts (id),
  amount integer not null check (amount > 0),
  moved_on date not null default current_date,
  note text,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  check (from_account <> to_account)
);

-- 收支紀錄：從哪個帳戶收付，或由哪位成員代墊
alter table public.transactions
  add column if not exists account_id uuid references public.accounts (id),
  add column if not exists paid_by uuid references public.profiles (id),
  add column if not exists reimbursement_id uuid references public.reimbursements (id) on delete set null;

-- 代墊只會是支出，且代墊時不從夜城帳戶扣款
alter table public.transactions drop constraint if exists txn_paid_by_expense;
alter table public.transactions add constraint txn_paid_by_expense
  check (paid_by is null or (kind = 'expense' and account_id is null));

create index if not exists transactions_paid_by_idx on public.transactions (paid_by) where paid_by is not null;
create index if not exists transactions_account_idx on public.transactions (account_id);

-- 建立預設帳戶，並把既有收支歸到這個帳戶
do $$
declare acc uuid;
begin
  if not exists (select 1 from public.accounts) then
    insert into public.accounts (name, kind, created_by)
    values ('夜城主帳戶', 'bank', (select id from public.profiles where role = 'admin' order by created_at limit 1))
    returning id into acc;
    update public.transactions set account_id = acc where account_id is null and paid_by is null;
  end if;
end $$;

-- 權限：夥伴可看；帳戶、還款、帳戶轉帳只有管理員能新增修改
alter table public.accounts enable row level security;
alter table public.reimbursements enable row level security;
alter table public.account_transfers enable row level security;

drop policy if exists "members read accounts" on public.accounts;
create policy "members read accounts" on public.accounts for select using (public.is_member());
drop policy if exists "admins manage accounts" on public.accounts;
create policy "admins manage accounts" on public.accounts for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "members read reimbursements" on public.reimbursements;
create policy "members read reimbursements" on public.reimbursements for select using (public.is_member());
drop policy if exists "admins manage reimbursements" on public.reimbursements;
create policy "admins manage reimbursements" on public.reimbursements for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "members read transfers" on public.account_transfers;
create policy "members read transfers" on public.account_transfers for select using (public.is_member());
drop policy if exists "admins manage transfers" on public.account_transfers;
create policy "admins manage transfers" on public.account_transfers for all using (public.is_admin()) with check (public.is_admin());

-- 還款：一次建立還款並把選取的代墊標記為已還（同一個交易內完成）
create or replace function public.reimburse(
  p_member uuid, p_account uuid, p_paid_on date, p_note text, p_txn_ids uuid[]
) returns public.reimbursements
language plpgsql
security definer
set search_path = public
as $$
declare
  total integer;
  r public.reimbursements;
begin
  if not public.is_admin() then
    raise exception '只有管理員可以登記還款';
  end if;
  select coalesce(sum(amount), 0) into total
  from public.transactions
  where id = any (p_txn_ids) and paid_by = p_member and reimbursement_id is null;
  if total = 0 then
    raise exception '沒有可還款的代墊項目';
  end if;
  insert into public.reimbursements (member_id, account_id, amount, paid_on, note)
  values (p_member, p_account, total, p_paid_on, p_note)
  returning * into r;
  update public.transactions set reimbursement_id = r.id
  where id = any (p_txn_ids) and paid_by = p_member and reimbursement_id is null;
  return r;
end;
$$;

-- 只有管理員（或 reimburse 函式）能改「已還款」標記
create or replace function public.guard_reimbursement_id()
returns trigger
language plpgsql
as $$
begin
  if public.is_admin() then
    return new;
  end if;
  if (tg_op = 'INSERT' and new.reimbursement_id is not null)
     or (tg_op = 'UPDATE' and new.reimbursement_id is distinct from old.reimbursement_id) then
    raise exception '只有管理員可以變更還款狀態';
  end if;
  return new;
end;
$$;

drop trigger if exists transactions_guard_reimbursement on public.transactions;
create trigger transactions_guard_reimbursement
  before insert or update of reimbursement_id on public.transactions
  for each row execute function public.guard_reimbursement_id();

grant select, insert, update, delete on public.accounts, public.reimbursements, public.account_transfers to authenticated;
grant execute on function public.reimburse(uuid, uuid, date, text, uuid[]) to authenticated;

-- 即時同步
do $$
declare t text;
begin
  foreach t in array array['accounts', 'reimbursements', 'account_transfers'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
