-- 活動報名與金流：票種、報名名單、公開報名頁、綠界付款、報到
-- 在 0010 之後，於 Supabase SQL Editor 執行（可重複執行）

create extension if not exists pgcrypto with schema extensions;

-- 活動的報名設定
alter table public.projects
  add column if not exists reg_enabled boolean not null default false,
  add column if not exists reg_slug text,
  add column if not exists reg_intro text,
  add column if not exists reg_deadline timestamptz,
  add column if not exists reg_account_id uuid references public.accounts (id) on delete set null;

alter table public.projects drop constraint if exists projects_reg_slug_format;
alter table public.projects add constraint projects_reg_slug_format
  check (reg_slug is null or reg_slug ~ '^[a-z0-9][a-z0-9-]{1,48}$');
create unique index if not exists projects_reg_slug_key on public.projects (reg_slug) where reg_slug is not null;

-- 票種（例：早鳥票 1,800、一般票 2,200、免費參加）
create table if not exists public.ticket_types (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null,
  price integer not null default 0 check (price >= 0),
  capacity integer check (capacity is null or capacity > 0),
  description text,
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ticket_types_project_idx on public.ticket_types (project_id);

-- 報名紀錄
create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  ticket_type_id uuid references public.ticket_types (id) on delete set null,
  ticket_name text not null,
  name text not null,
  email text not null,
  phone text,
  discord text,
  note text,
  amount integer not null default 0,
  status text not null default 'pending' check (status in ('pending', 'paid', 'free', 'cancelled', 'refunded')),
  trade_no text unique,
  paid_at timestamptz,
  payment jsonb,
  txn_id uuid references public.transactions (id) on delete set null,
  ticket_token uuid not null unique default gen_random_uuid(),
  checked_in_at timestamptz,
  checked_in_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists registrations_project_idx on public.registrations (project_id, created_at desc);

-- 權限：夥伴可看與管理；公開報名只能透過下面的函式
alter table public.ticket_types enable row level security;
alter table public.registrations enable row level security;

drop policy if exists "members manage tickets" on public.ticket_types;
drop policy if exists "members read registrations" on public.registrations;
drop policy if exists "members update registrations" on public.registrations;
drop policy if exists "admins delete registrations" on public.registrations;

create policy "members manage tickets" on public.ticket_types
  for all using (public.is_member()) with check (public.is_member());
create policy "members read registrations" on public.registrations for select using (public.is_member());
create policy "members update registrations" on public.registrations
  for update using (public.is_member()) with check (public.is_member());
create policy "admins delete registrations" on public.registrations for delete using (public.is_admin());

grant select, insert, update, delete on public.ticket_types to authenticated;
grant select, update, delete on public.registrations to authenticated;

-- 名額計算：已付款／免費，加上 30 分鐘內建立、還在付款中的
create or replace function public.ticket_taken(p_ticket uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.registrations
  where ticket_type_id = p_ticket
    and (status in ('paid', 'free') or (status = 'pending' and created_at > now() - interval '30 minutes'))
$$;
revoke all on function public.ticket_taken(uuid) from public, anon;
grant execute on function public.ticket_taken(uuid) to authenticated;

-- 公開活動頁資料（未登入也能看）
create or replace function public.public_event(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', p.name,
    'starts_on', p.starts_on,
    'ends_on', p.ends_on,
    'location', p.location,
    'intro', p.reg_intro,
    'color', p.color,
    'deadline', p.reg_deadline,
    'open', p.reg_enabled and (p.reg_deadline is null or p.reg_deadline > now()),
    'tickets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'name', t.name,
        'price', t.price,
        'description', t.description,
        'remaining', case when t.capacity is null then null
                          else greatest(t.capacity - public.ticket_taken(t.id), 0) end
      ) order by t.sort, t.price)
      from public.ticket_types t where t.project_id = p.id and t.active
    ), '[]'::jsonb)
  )
  from public.projects p
  where p.reg_slug = lower(p_slug) and p.reg_enabled
$$;

-- 送出報名（未登入也能呼叫）。免費票直接完成，付費票建立待付款紀錄
create or replace function public.register_event(
  p_slug text, p_ticket uuid, p_name text, p_email text,
  p_phone text default null, p_discord text default null, p_note text default null
)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  p public.projects;
  t public.ticket_types;
  r public.registrations;
  v_email text := lower(trim(p_email));
begin
  select * into p from public.projects where reg_slug = lower(p_slug) and reg_enabled;
  if p.id is null then raise exception '找不到這個活動，或報名尚未開放'; end if;
  if p.reg_deadline is not null and p.reg_deadline <= now() then raise exception '報名已截止'; end if;

  -- 鎖住票種，避免同時報名超賣
  select * into t from public.ticket_types where id = p_ticket and project_id = p.id and active for update;
  if t.id is null then raise exception '請選擇票種'; end if;

  if coalesce(trim(p_name), '') = '' then raise exception '請填寫姓名'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email 格式不正確'; end if;
  if length(p_name) > 50 or length(v_email) > 120 or length(coalesce(p_phone, '')) > 30
     or length(coalesce(p_discord, '')) > 60 or length(coalesce(p_note, '')) > 500 then
    raise exception '欄位內容太長';
  end if;
  if exists (select 1 from public.registrations where project_id = p.id and lower(registrations.email) = v_email and status in ('paid', 'free')) then
    raise exception '這個 Email 已經報名過這場活動';
  end if;
  if (select count(*) from public.registrations where project_id = p.id and lower(registrations.email) = v_email
      and status = 'pending' and created_at > now() - interval '30 minutes') >= 3 then
    raise exception '付款中的報名太多筆，請稍後再試';
  end if;
  if t.capacity is not null and public.ticket_taken(t.id) >= t.capacity then
    raise exception '「%」已經額滿', t.name;
  end if;

  insert into public.registrations (project_id, ticket_type_id, ticket_name, name, email, phone, discord, note, amount, status, trade_no)
  values (p.id, t.id, t.name, trim(p_name), v_email, nullif(trim(p_phone), ''), nullif(trim(p_discord), ''), nullif(trim(p_note), ''),
          t.price, case when t.price = 0 then 'free' else 'pending' end,
          'NC' || to_char(now() at time zone 'Asia/Taipei', 'YYMMDDHH24MISS') || upper(substr(md5(random()::text), 1, 6)))
  returning * into r;

  if r.status = 'free' then
    perform public.discord_send('registration', '🎟️ 新報名：' || p.name,
      r.name || ' 報名了「' || r.ticket_name || '」（免費）', 'projects/' || p.id || '?tab=reg', 3051487);
  end if;

  return jsonb_build_object('token', r.ticket_token, 'status', r.status, 'amount', r.amount);
end $$;

-- 報名者查看自己的票券（憑連結裡的 token）
create or replace function public.registration_ticket(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', r.name,
    'ticket', r.ticket_name,
    'amount', r.amount,
    'status', case when r.status = 'pending' and r.created_at <= now() - interval '30 minutes' then 'expired' else r.status end,
    'paid_at', r.paid_at,
    'checked_in_at', r.checked_in_at,
    'event', p.name,
    'slug', p.reg_slug,
    'starts_on', p.starts_on,
    'ends_on', p.ends_on,
    'location', p.location,
    'color', p.color
  )
  from public.registrations r join public.projects p on p.id = r.project_id
  where r.ticket_token = p_token
$$;

-- 付款完成（只有綠界通知用的 Edge Function 能呼叫）：標記已付款，並自動記一筆報名費收入
create or replace function public.mark_registration_paid(p_trade_no text, p_amount integer, p_payment jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  p public.projects;
  acc uuid;
  who uuid;
  txn uuid;
begin
  select * into r from public.registrations where trade_no = p_trade_no for update;
  if r.id is null then raise exception 'unknown trade_no %', p_trade_no; end if;
  if r.status = 'paid' then return jsonb_build_object('token', r.ticket_token, 'already', true); end if;
  if p_amount <> r.amount then raise exception 'amount mismatch % <> %', p_amount, r.amount; end if;

  select * into p from public.projects where id = r.project_id;
  acc := coalesce(p.reg_account_id, (select id from public.accounts where not archived order by sort, created_at limit 1));
  who := coalesce(p.lead_id, p.created_by, (select id from public.profiles where role = 'admin' order by created_at limit 1));

  if who is not null then
    insert into public.transactions (kind, amount, category, project_id, note, account_id, payment_method, created_by, occurred_on)
    values ('income', r.amount, '報名費', p.id, r.name || ' 線上報名（' || r.ticket_name || '，綠界 ' || coalesce(p_payment ->> 'TradeNo', '') || '）',
            acc, '綠界', who, (now() at time zone 'Asia/Taipei')::date)
    returning id into txn;
  end if;

  update public.registrations
  set status = 'paid', paid_at = now(), payment = p_payment, txn_id = txn
  where id = r.id;

  perform public.discord_send('registration', '🎟️ 新報名：' || p.name,
    r.name || ' 報名了「' || r.ticket_name || '」，已付款 NT$ ' || to_char(r.amount, 'FM999,999,999'),
    'projects/' || p.id || '?tab=reg', 3051487);

  return jsonb_build_object('token', r.ticket_token, 'already', false);
end $$;

-- 報到（夥伴掃 QR Code 或手動）
create or replace function public.check_in(p_token uuid, p_undo boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.registrations;
begin
  if not public.is_member() then raise exception '只有夥伴可以辦理報到'; end if;
  select * into r from public.registrations where ticket_token = p_token for update;
  if r.id is null then raise exception '找不到這張票'; end if;
  if r.status not in ('paid', 'free') then raise exception '這張票尚未完成付款（%）', r.status; end if;
  if p_undo then
    update public.registrations set checked_in_at = null, checked_in_by = null where id = r.id;
    return jsonb_build_object('name', r.name, 'ticket', r.ticket_name, 'project_id', r.project_id, 'undone', true);
  end if;
  if r.checked_in_at is not null then
    return jsonb_build_object('name', r.name, 'ticket', r.ticket_name, 'project_id', r.project_id, 'already', true, 'at', r.checked_in_at);
  end if;
  update public.registrations set checked_in_at = now(), checked_in_by = auth.uid() where id = r.id;
  return jsonb_build_object('name', r.name, 'ticket', r.ticket_name, 'project_id', r.project_id, 'already', false);
end $$;

-- 函式權限
grant usage on schema public to anon;
revoke all on function public.public_event(text) from public;
revoke all on function public.register_event(text, uuid, text, text, text, text, text) from public;
revoke all on function public.registration_ticket(uuid) from public;
revoke all on function public.mark_registration_paid(text, integer, jsonb) from public, anon, authenticated;
revoke all on function public.check_in(uuid, boolean) from public, anon;
grant execute on function public.public_event(text) to anon, authenticated;
grant execute on function public.register_event(text, uuid, text, text, text, text, text) to anon, authenticated;
grant execute on function public.registration_ticket(uuid) to anon, authenticated;
grant execute on function public.check_in(uuid, boolean) to authenticated;
-- 綠界通知用的 Edge Function 以 service_role 身分讀寫報名資料
do $$ begin
  grant usage on schema public to service_role;
  grant select, update on public.registrations to service_role;
  grant select on public.projects to service_role;
  grant execute on function public.mark_registration_paid(text, integer, jsonb) to service_role;
exception when undefined_object then null; end $$;

-- Discord 通知加上「新報名」開關（預設開）
update public.notify_settings set events = events || '{"registration": true}'::jsonb where not (events ? 'registration');
alter table public.notify_settings alter column events set default '{
  "todo_assigned": true, "event_created": true, "project_created": true,
  "advance_created": true, "reimbursed": true, "daily_digest": true, "registration": true
}'::jsonb;

-- 即時同步
do $$
declare t text;
begin
  foreach t in array array['ticket_types', 'registrations'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
