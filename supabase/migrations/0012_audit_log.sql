-- 記帳操作紀錄：收支、帳戶、還款、帳戶轉帳的新增／修改／刪除都自動留下紀錄
-- 在 0011 之後，於 Supabase SQL Editor 執行（可重複執行）
-- 紀錄只能新增、不能修改或刪除（連管理員也不行），對帳時才有公信力

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id uuid,
  action text not null check (action in ('insert', 'update', 'delete')),
  actor uuid references public.profiles (id) on delete set null, -- null＝系統（例如綠界付款自動入帳）
  at timestamptz not null default now(),
  changed text[] not null default '{}',
  old_data jsonb,
  new_data jsonb
);
create index if not exists audit_log_at_idx on public.audit_log (at desc);
create index if not exists audit_log_record_idx on public.audit_log (table_name, record_id, at desc);

alter table public.audit_log enable row level security;
drop policy if exists "members read audit log" on public.audit_log;
create policy "members read audit log" on public.audit_log for select using (public.is_member());
-- 只開放讀取；寫入只能透過下面的觸發器
revoke insert, update, delete on public.audit_log from authenticated, anon;
grant select on public.audit_log to authenticated;

create or replace function public.write_audit_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  diff text[] := '{}';
  actor uuid := auth.uid();
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(k order by k), '{}') into diff
    from jsonb_object_keys(n) k
    where k not in ('created_at', 'updated_at') and (o -> k) is distinct from (n -> k);
    -- 沒有實際變動（例如重存同樣內容）就不記
    if cardinality(diff) = 0 then return new; end if;
  end if;
  if actor is not null and not exists (select 1 from public.profiles where id = actor) then actor := null; end if;
  insert into public.audit_log (table_name, record_id, action, actor, changed, old_data, new_data)
  values (tg_table_name, coalesce((n ->> 'id')::uuid, (o ->> 'id')::uuid), lower(tg_op), actor, diff, o, n);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['transactions', 'accounts', 'reimbursements', 'account_transfers'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$I', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on public.%1$I for each row execute function public.write_audit_log()',
      t);
  end loop;
end $$;

-- 即時同步
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'audit_log'
  ) then
    alter publication supabase_realtime add table public.audit_log;
  end if;
end $$;
