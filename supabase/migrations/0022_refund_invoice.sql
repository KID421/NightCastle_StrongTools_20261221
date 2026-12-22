-- 0022：ATM／超商付款、退費流程（信用卡刷退或人工匯回）、綠界電子發票
-- 可以重複執行

-- ===== 活動設定 =====
-- 開放 ATM 轉帳與超商代碼：名額會保留到繳費期限（天）
alter table public.projects add column if not exists reg_offline_pay boolean not null default false;
alter table public.projects add column if not exists reg_offline_days integer not null default 2;
alter table public.projects drop constraint if exists projects_reg_offline_days_check;
alter table public.projects add constraint projects_reg_offline_days_check check (reg_offline_days between 1 and 7);

-- 全站設定：付款成功自動開立電子發票
alter table public.app_settings add column if not exists invoice_enabled boolean not null default true;

-- ===== 報名資料 =====
-- 發票資訊（報名者填寫）：
--   {"type":"member"}                         綠界會員載具（寄到 Email）
--   {"type":"mobile","carrier":"/ABC1234"}    手機條碼
--   {"type":"cdc","carrier":"AB12345678901234"} 自然人憑證
--   {"type":"donate","love_code":"168001"}    捐贈
--   {"type":"company","tax_id":"12345678","title":"公司抬頭","address":"地址"}  公司統編
alter table public.registrations add column if not exists invoice jsonb;
-- ATM 虛擬帳號／超商代碼（綠界取號通知）
alter table public.registrations add column if not exists pay_info jsonb;
-- 退費流程
alter table public.registrations add column if not exists refund_method text;
alter table public.registrations add column if not exists refund_status text;
alter table public.registrations add column if not exists refund_by uuid references public.profiles (id) on delete set null;
alter table public.registrations add column if not exists refund_bank text;
alter table public.registrations add column if not exists refund_done_at timestamptz;
alter table public.registrations drop constraint if exists registrations_refund_method_check;
alter table public.registrations add constraint registrations_refund_method_check
  check (refund_method is null or refund_method in ('card', 'transfer', 'cash', 'other'));
alter table public.registrations drop constraint if exists registrations_refund_status_check;
alter table public.registrations add constraint registrations_refund_status_check
  check (refund_status is null or refund_status in ('pending', 'done'));
-- 0017 以前的退費都已完成
update public.registrations set refund_status = 'done', refund_done_at = refunded_at, refund_method = coalesce(refund_method, 'other')
 where status = 'refunded' and refunded_at is not null and refund_status is null;

-- ===== 電子發票 =====
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid references public.registrations (id) on delete set null,
  project_id uuid references public.projects (id) on delete set null,
  relate_number text not null unique,
  amount integer not null check (amount > 0),
  buyer jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'issued', 'failed', 'void')),
  invoice_no text,
  invoice_date timestamptz,
  random_number text,
  allowance_total integer not null default 0,
  allowances jsonb not null default '[]'::jsonb,
  void_reason text,
  voided_at timestamptz,
  error text,
  stage boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists invoices_registration_idx on public.invoices (registration_id, created_at desc);
create index if not exists invoices_project_idx on public.invoices (project_id, created_at desc);

alter table public.invoices enable row level security;
drop policy if exists "members read invoices" on public.invoices;
create policy "members read invoices" on public.invoices for select using (public.is_member());
-- 開立、作廢、折讓都由 ecpay Edge Function（service_role）處理，網站只能讀
revoke all on public.invoices from anon, authenticated;
grant select on public.invoices to authenticated;
do $$ begin
  grant select, insert, update on public.invoices to service_role;
  grant select on public.app_settings to service_role;
  grant select on public.profiles to service_role;
exception when undefined_object then null; end $$;

-- ===== 名額保留 =====
-- 取得 ATM／超商繳費資訊後，名額保留到繳費期限
create or replace function public.record_pay_info(p_trade_no text, p_info jsonb, p_expire timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.registrations;
begin
  update public.registrations
     set pay_info = p_info,
         hold_until = greatest(coalesce(hold_until, created_at + interval '30 minutes'), p_expire)
   where trade_no = p_trade_no and status = 'pending'
  returning * into r;
  return jsonb_build_object('token', r.ticket_token, 'found', r.id is not null);
end $$;
revoke all on function public.record_pay_info(text, jsonb, timestamptz) from public, anon, authenticated;
do $$ begin
  grant execute on function public.record_pay_info(text, jsonb, timestamptz) to service_role;
exception when undefined_object then null; end $$;

-- ===== 發票資訊（報名者在報名頁或票券頁填寫）=====
create or replace function public.valid_tax_id(p text)
returns boolean language plpgsql immutable as $$
declare
  w int[] := array[1, 2, 1, 2, 1, 2, 4, 1];
  s int := 0;
  x int;
  i int;
begin
  if p !~ '^\d{8}$' then return false; end if;
  for i in 1..8 loop
    x := substr(p, i, 1)::int * w[i];
    s := s + x / 10 + x % 10;
  end loop;
  -- 財政部新制：可被 5 整除；第 7 碼是 7 時，加 1 後可被 5 整除也算
  return s % 5 = 0 or (substr(p, 7, 1) = '7' and (s + 1) % 5 = 0);
end $$;

create or replace function public.clean_invoice_info(p jsonb)
returns jsonb language plpgsql immutable as $$
declare
  t text := coalesce(p ->> 'type', 'member');
  v text;
begin
  if t = 'member' then return jsonb_build_object('type', 'member'); end if;
  if t = 'mobile' then
    v := upper(btrim(coalesce(p ->> 'carrier', '')));
    if v !~ '^/[0-9A-Z.+-]{7}$' then raise exception '手機條碼格式是「/」加 7 碼英數字'; end if;
    return jsonb_build_object('type', 'mobile', 'carrier', v);
  end if;
  if t = 'cdc' then
    v := upper(btrim(coalesce(p ->> 'carrier', '')));
    if v !~ '^[A-Z]{2}\d{14}$' then raise exception '自然人憑證條碼是 2 個英文字母加 14 個數字'; end if;
    return jsonb_build_object('type', 'cdc', 'carrier', v);
  end if;
  if t = 'donate' then
    v := btrim(coalesce(p ->> 'love_code', ''));
    if v !~ '^\d{3,7}$' then raise exception '愛心碼是 3 到 7 位數字'; end if;
    return jsonb_build_object('type', 'donate', 'love_code', v);
  end if;
  if t = 'company' then
    v := btrim(coalesce(p ->> 'tax_id', ''));
    if not public.valid_tax_id(v) then raise exception '統一編號不正確'; end if;
    if coalesce(btrim(p ->> 'title'), '') = '' then raise exception '請填寫公司抬頭'; end if;
    if coalesce(btrim(p ->> 'address'), '') = '' then raise exception '請填寫發票寄送地址'; end if;
    return jsonb_build_object('type', 'company', 'tax_id', v,
      'title', left(btrim(p ->> 'title'), 60), 'address', left(btrim(p ->> 'address'), 100));
  end if;
  raise exception '發票類型不正確';
end $$;

create or replace function public.set_registration_invoice(p_token uuid, p_invoice jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  v jsonb := public.clean_invoice_info(p_invoice);
begin
  select * into r from public.registrations where ticket_token = p_token for update;
  if r.id is null then raise exception '找不到這筆報名'; end if;
  if r.status not in ('pending', 'waitlist') then raise exception '已付款的報名不能再修改發票資訊'; end if;
  update public.registrations set invoice = v where id = r.id;
  return v;
end $$;
revoke all on function public.set_registration_invoice(uuid, jsonb) from public;
grant execute on function public.set_registration_invoice(uuid, jsonb) to anon, authenticated;

-- ===== 退費 =====
-- 內部共用：標記退費；完成時在記帳記一筆「報名退費」支出
create or replace function public.apply_refund(
  p_id uuid, p_amount integer, p_note text, p_account uuid, p_method text, p_done boolean, p_by uuid, p_bank text default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  p public.projects;
  acc uuid;
  txn uuid;
begin
  select * into r from public.registrations where id = p_id for update;
  if r.id is null or r.status <> 'paid' then raise exception '只有已付款的報名可以退費'; end if;
  if p_amount is null or p_amount < 0 or p_amount > r.amount then raise exception '退費金額要在 0 到 % 之間', r.amount; end if;
  if p_method not in ('card', 'transfer', 'cash', 'other') then raise exception '退費方式不正確'; end if;
  select * into p from public.projects where id = r.project_id;
  acc := coalesce(p_account, p.reg_account_id, (select id from public.accounts where not archived order by sort, created_at limit 1));
  if p_done and p_amount > 0 then
    insert into public.transactions (kind, amount, category, project_id, note, account_id, payment_method, created_by, occurred_on)
    values ('expense', p_amount, '報名退費', p.id,
            r.name || ' 退費（' || r.ticket_name || coalesce('，' || nullif(trim(p_note), ''), '') || '）',
            acc, case p_method when 'card' then '綠界刷退' when 'transfer' then '轉帳' when 'cash' then '現金' else '其他' end,
            coalesce(p_by, p.created_by), (now() at time zone 'Asia/Taipei')::date)
    returning id into txn;
  end if;
  update public.registrations
     set status = 'refunded', refunded_at = now(), refund_amount = p_amount,
         refund_note = nullif(trim(p_note), ''), refund_txn_id = txn, refund_method = p_method,
         refund_status = case when p_done then 'done' else 'pending' end,
         refund_done_at = case when p_done then now() end,
         refund_by = p_by, refund_bank = nullif(left(trim(coalesce(p_bank, '')), 120), '')
   where id = r.id;
  return jsonb_build_object('txn_id', txn, 'status', case when p_done then 'done' else 'pending' end);
end $$;
revoke all on function public.apply_refund(uuid, integer, text, uuid, text, boolean, uuid, text) from public, anon, authenticated;
do $$ begin
  grant execute on function public.apply_refund(uuid, integer, text, uuid, text, boolean, uuid, text) to service_role;
exception when undefined_object then null; end $$;

-- 管理員手動退費（ATM／超商／現金）：可先記「待匯回」，匯款後再按完成
drop function if exists public.refund_registration(uuid, integer, text, uuid);
create or replace function public.refund_registration(
  p_id uuid, p_amount integer, p_note text default null, p_account uuid default null,
  p_method text default 'transfer', p_done boolean default true, p_bank text default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception '只有管理員可以退費'; end if;
  if p_method = 'card' then raise exception '信用卡刷退請用「綠界刷退」'; end if;
  return public.apply_refund(p_id, p_amount, p_note, p_account, p_method, p_done, auth.uid(), p_bank);
end $$;
revoke all on function public.refund_registration(uuid, integer, text, uuid, text, boolean, text) from public, anon;
grant execute on function public.refund_registration(uuid, integer, text, uuid, text, boolean, text) to authenticated;

-- 待匯回 → 已匯回
create or replace function public.complete_refund(p_id uuid, p_account uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  p public.projects;
  acc uuid;
  txn uuid;
begin
  if not public.is_admin() then raise exception '只有管理員可以退費'; end if;
  select * into r from public.registrations where id = p_id for update;
  if r.id is null or r.refund_status is distinct from 'pending' then raise exception '這筆沒有待處理的退費'; end if;
  select * into p from public.projects where id = r.project_id;
  acc := coalesce(p_account, p.reg_account_id, (select id from public.accounts where not archived order by sort, created_at limit 1));
  if coalesce(r.refund_amount, 0) > 0 then
    insert into public.transactions (kind, amount, category, project_id, note, account_id, payment_method, created_by, occurred_on)
    values ('expense', r.refund_amount, '報名退費', p.id,
            r.name || ' 退費（' || r.ticket_name || coalesce('，' || r.refund_note, '') || '）',
            acc, case r.refund_method when 'transfer' then '轉帳' when 'cash' then '現金' else '其他' end,
            auth.uid(), (now() at time zone 'Asia/Taipei')::date)
    returning id into txn;
  end if;
  update public.registrations
     set refund_status = 'done', refund_done_at = now(), refund_txn_id = txn, refund_by = auth.uid()
   where id = r.id;
  return jsonb_build_object('txn_id', txn);
end $$;
revoke all on function public.complete_refund(uuid, uuid) from public, anon;
grant execute on function public.complete_refund(uuid, uuid) to authenticated;

-- ===== 公開報名頁與票券頁 =====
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
    'waitlist', p.reg_waitlist,
    'questions', p.reg_questions,
    'refund_policy', p.reg_refund_policy,
    'offline_pay', p.reg_offline_pay,
    'invoice', coalesce((select invoice_enabled from public.app_settings limit 1), true),
    'has_codes', exists (select 1 from public.discount_codes d where d.project_id = p.id and d.active),
    'tickets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'name', t.name,
        'price', t.price,
        'description', t.description,
        'sale_starts_at', t.sale_starts_at,
        'sale_ends_at', t.sale_ends_at,
        'on_sale', (t.sale_starts_at is null or t.sale_starts_at <= now()) and (t.sale_ends_at is null or t.sale_ends_at > now()),
        'remaining', case when t.capacity is null then null
                          else greatest(t.capacity - public.ticket_taken(t.id), 0) end
      ) order by t.sort, t.price)
      from public.ticket_types t where t.project_id = p.id and t.active
    ), '[]'::jsonb)
  )
  from public.projects p
  where p.reg_slug = lower(p_slug) and p.reg_enabled
$$;

create or replace function public.registration_ticket(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', r.name,
    'ticket', r.ticket_name,
    'amount', r.amount,
    'discount', r.discount_amount,
    'status', case when r.status = 'pending' and not public.reg_holding(r) then 'expired' else r.status end,
    'pay_before', case when r.status = 'pending' then coalesce(r.hold_until, r.created_at + interval '30 minutes') end,
    'promoted', r.hold_until is not null and r.pay_info is null,
    'pay_info', case when r.status = 'pending' then r.pay_info end,
    'waitlist_position', case when r.status = 'waitlist' then (
      select count(*) from public.registrations w
      where w.project_id = r.project_id and w.ticket_type_id is not distinct from r.ticket_type_id
        and w.status = 'waitlist' and w.created_at <= r.created_at) end,
    'paid_at', r.paid_at,
    'refunded_at', r.refunded_at,
    'refund_amount', r.refund_amount,
    'refund_status', r.refund_status,
    'refund_method', r.refund_method,
    'checked_in_at', r.checked_in_at,
    'invoice_info', r.invoice,
    'invoice', (select jsonb_build_object('no', i.invoice_no, 'date', i.invoice_date, 'status', i.status,
                                          'random', i.random_number, 'allowance', i.allowance_total)
                from public.invoices i where i.registration_id = r.id and i.status in ('issued', 'void')
                order by i.created_at desc limit 1),
    'invoice_enabled', coalesce((select invoice_enabled from public.app_settings limit 1), true),
    'event', p.name,
    'slug', p.reg_slug,
    'starts_on', p.starts_on,
    'ends_on', p.ends_on,
    'location', p.location,
    'color', p.color,
    'refund_policy', p.reg_refund_policy
  )
  from public.registrations r join public.projects p on p.id = r.project_id
  where r.ticket_token = p_token
$$;

-- 即時同步
do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'invoices') then
    alter publication supabase_realtime add table public.invoices;
  end if;
end $$;
