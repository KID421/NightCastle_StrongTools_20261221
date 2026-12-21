-- 0017：報名強化——早鳥販售期間、折扣碼、候補名單、自訂報名問題、退費紀錄
-- 在 0016 之後，於 Supabase SQL Editor 執行（可重複執行）
-- 執行後請重新部署 ecpay Edge Function（候補遞補後的付款期限改看 hold_until）

-- ===== 欄位 =====
alter table public.ticket_types add column if not exists sale_starts_at timestamptz;
alter table public.ticket_types add column if not exists sale_ends_at timestamptz;

alter table public.projects add column if not exists reg_waitlist boolean not null default false;
alter table public.projects add column if not exists reg_questions jsonb not null default '[]'::jsonb;
alter table public.projects add column if not exists reg_refund_policy text;

alter table public.registrations add column if not exists answers jsonb not null default '{}'::jsonb;
alter table public.registrations add column if not exists discount_code_id uuid;
alter table public.registrations add column if not exists discount_code text;
alter table public.registrations add column if not exists discount_amount integer not null default 0;
alter table public.registrations add column if not exists hold_until timestamptz;
alter table public.registrations add column if not exists refund_amount integer;
alter table public.registrations add column if not exists refunded_at timestamptz;
alter table public.registrations add column if not exists refund_note text;
alter table public.registrations add column if not exists refund_txn_id uuid references public.transactions (id) on delete set null;

alter table public.registrations drop constraint if exists registrations_status_check;
alter table public.registrations add constraint registrations_status_check
  check (status in ('pending', 'paid', 'free', 'cancelled', 'refunded', 'waitlist'));

-- ===== 折扣碼 =====
create table if not exists public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9_-]{3,30}$'),
  kind text not null default 'amount' check (kind in ('amount', 'percent')),
  value integer not null check (value > 0),
  max_uses integer check (max_uses is null or max_uses > 0),
  ticket_ids uuid[] not null default '{}', -- 空的＝所有票種都能用
  expires_at timestamptz,
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  check (kind <> 'percent' or value <= 100),
  unique (project_id, code)
);
alter table public.registrations drop constraint if exists registrations_discount_code_id_fkey;
alter table public.registrations add constraint registrations_discount_code_id_fkey
  foreign key (discount_code_id) references public.discount_codes (id) on delete set null;

alter table public.discount_codes enable row level security;
drop policy if exists "members manage discount codes" on public.discount_codes;
create policy "members manage discount codes" on public.discount_codes
  for all using (public.is_member()) with check (public.is_member());
grant select, insert, update, delete on public.discount_codes to authenticated;

-- ===== 名額計算 =====
-- 付款保留時間：一般 30 分鐘；從候補遞補的人看 hold_until
create or replace function public.reg_holding(r public.registrations)
returns boolean language sql stable as $$
  select r.status = 'pending' and coalesce(r.hold_until, r.created_at + interval '30 minutes') > now()
$$;

create or replace function public.ticket_taken(p_ticket uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.registrations r
  where r.ticket_type_id = p_ticket and (r.status in ('paid', 'free') or public.reg_holding(r))
$$;

create or replace function public.code_used(p_code uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.registrations r
  where r.discount_code_id = p_code and (r.status in ('paid', 'free', 'waitlist') or public.reg_holding(r))
$$;
revoke all on function public.code_used(uuid) from public, anon;
grant execute on function public.code_used(uuid) to authenticated;

-- 套用折扣碼，回傳折抵金額；不能用時丟出原因
create or replace function public.apply_discount(p_project uuid, p_ticket uuid, p_price integer, p_code text, out code_id uuid, out discount integer)
language plpgsql stable security definer set search_path = public as $$
declare d public.discount_codes;
begin
  code_id := null; discount := 0;
  if coalesce(trim(p_code), '') = '' then return; end if;
  select * into d from public.discount_codes where project_id = p_project and code = upper(trim(p_code));
  if d.id is null or not d.active then raise exception '折扣碼無效'; end if;
  if d.expires_at is not null and d.expires_at <= now() then raise exception '折扣碼已過期'; end if;
  if cardinality(d.ticket_ids) > 0 and not (p_ticket = any (d.ticket_ids)) then raise exception '這個折扣碼不適用此票種'; end if;
  if d.max_uses is not null and public.code_used(d.id) >= d.max_uses then raise exception '折扣碼已達使用上限'; end if;
  code_id := d.id;
  discount := least(p_price, case when d.kind = 'percent' then round(p_price * d.value / 100.0)::integer else d.value end);
end $$;
revoke all on function public.apply_discount(uuid, uuid, integer, text) from public, anon, authenticated;

-- ===== 公開報名頁 =====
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

-- 報名頁「套用折扣碼」預覽
create or replace function public.check_discount(p_slug text, p_ticket uuid, p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  p public.projects;
  t public.ticket_types;
  d record;
begin
  select * into p from public.projects where reg_slug = lower(p_slug) and reg_enabled;
  select * into t from public.ticket_types where id = p_ticket and project_id = p.id and active;
  if t.id is null then raise exception '請先選擇票種'; end if;
  select * into d from public.apply_discount(p.id, t.id, t.price, p_code);
  return jsonb_build_object('discount', d.discount, 'amount', t.price - d.discount);
end $$;

-- 送出報名：舊版函式移除，換成支援折扣碼、自訂問題、候補的版本
drop function if exists public.register_event(text, uuid, text, text, text, text, text);
create or replace function public.register_event(
  p_slug text, p_ticket uuid, p_name text, p_email text,
  p_phone text default null, p_discord text default null, p_note text default null,
  p_code text default null, p_answers jsonb default '{}'::jsonb, p_waitlist boolean default false
)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  p public.projects;
  t public.ticket_types;
  r public.registrations;
  q jsonb;
  v_email text := lower(trim(p_email));
  v_answers jsonb := '{}'::jsonb;
  ans text;
  disc record;
  v_full boolean;
  st text;
begin
  select * into p from public.projects where reg_slug = lower(p_slug) and reg_enabled;
  if p.id is null then raise exception '找不到這個活動，或報名尚未開放'; end if;
  if p.reg_deadline is not null and p.reg_deadline <= now() then raise exception '報名已截止'; end if;

  -- 鎖住票種，避免同時報名超賣
  select * into t from public.ticket_types where id = p_ticket and project_id = p.id and active for update;
  if t.id is null then raise exception '請選擇票種'; end if;
  if t.sale_starts_at is not null and t.sale_starts_at > now() then raise exception '「%」還沒開賣', t.name; end if;
  if t.sale_ends_at is not null and t.sale_ends_at <= now() then raise exception '「%」已經停止販售', t.name; end if;

  if coalesce(trim(p_name), '') = '' then raise exception '請填寫姓名'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email 格式不正確'; end if;
  if length(p_name) > 50 or length(v_email) > 120 or length(coalesce(p_phone, '')) > 30
     or length(coalesce(p_discord, '')) > 60 or length(coalesce(p_note, '')) > 500 then
    raise exception '欄位內容太長';
  end if;

  -- 自訂問題：只收設定裡有的題目，檢查必填與選項
  for q in select * from jsonb_array_elements(coalesce(p.reg_questions, '[]'::jsonb)) loop
    ans := case when jsonb_typeof(p_answers -> (q ->> 'id')) = 'array'
                then (select string_agg(x, '、') from jsonb_array_elements_text(p_answers -> (q ->> 'id')) x)
                else btrim(coalesce(p_answers ->> (q ->> 'id'), '')) end;
    ans := coalesce(ans, '');
    if ans = '' and coalesce((q ->> 'required')::boolean, false) then
      raise exception '請回答「%」', q ->> 'label';
    end if;
    if length(ans) > 500 then raise exception '「%」的回答太長', q ->> 'label'; end if;
    if ans <> '' and q ->> 'type' = 'select'
       and not exists (select 1 from jsonb_array_elements_text(q -> 'options') o where o = ans) then
      raise exception '「%」請從選項中選擇', q ->> 'label';
    end if;
    if ans <> '' then v_answers := v_answers || jsonb_build_object(q ->> 'id', ans); end if;
  end loop;

  if exists (select 1 from public.registrations where project_id = p.id and lower(registrations.email) = v_email
             and status in ('paid', 'free', 'waitlist')) then
    raise exception '這個 Email 已經報名（或在候補名單）了';
  end if;
  if (select count(*) from public.registrations x where x.project_id = p.id and lower(x.email) = v_email
      and public.reg_holding(x)) >= 3 then
    raise exception '付款中的報名太多筆，請稍後再試';
  end if;

  select * into disc from public.apply_discount(p.id, t.id, t.price, p_code);

  v_full := t.capacity is not null and public.ticket_taken(t.id) >= t.capacity;
  if v_full then
    if not p.reg_waitlist then raise exception '「%」已經額滿', t.name; end if;
    if not p_waitlist then raise exception '「%」已經額滿，可以加入候補', t.name; end if;
    st := 'waitlist';
  else
    st := case when t.price - disc.discount = 0 then 'free' else 'pending' end;
  end if;

  insert into public.registrations (project_id, ticket_type_id, ticket_name, name, email, phone, discord, note,
                                    amount, status, trade_no, answers, discount_code_id, discount_code, discount_amount)
  values (p.id, t.id, t.name, trim(p_name), v_email, nullif(trim(p_phone), ''), nullif(trim(p_discord), ''), nullif(trim(p_note), ''),
          t.price - disc.discount, st,
          'NC' || to_char(now() at time zone 'Asia/Taipei', 'YYMMDDHH24MISS') || upper(substr(md5(random()::text), 1, 6)),
          v_answers, disc.code_id, case when disc.code_id is not null then upper(trim(p_code)) end, disc.discount)
  returning * into r;

  if r.status in ('free', 'waitlist') then
    perform public.discord_send('registration',
      case when r.status = 'free' then '🎟️ 新報名：' else '⏳ 新候補：' end || p.name,
      r.name || case when r.status = 'free' then ' 報名了「' || r.ticket_name || '」（免費）'
                     else ' 加入「' || r.ticket_name || '」的候補名單' end,
      'projects/' || p.id || '?tab=reg', 3051487);
  end if;

  return jsonb_build_object('token', r.ticket_token, 'status', r.status, 'amount', r.amount);
end $$;

-- 票券頁
create or replace function public.registration_ticket(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', r.name,
    'ticket', r.ticket_name,
    'amount', r.amount,
    'discount', r.discount_amount,
    'status', case when r.status = 'pending' and not public.reg_holding(r) then 'expired' else r.status end,
    'pay_before', case when r.status = 'pending' then coalesce(r.hold_until, r.created_at + interval '30 minutes') end,
    'promoted', r.hold_until is not null,
    'waitlist_position', case when r.status = 'waitlist' then (
      select count(*) from public.registrations w
      where w.project_id = r.project_id and w.ticket_type_id is not distinct from r.ticket_type_id
        and w.status = 'waitlist' and w.created_at <= r.created_at) end,
    'paid_at', r.paid_at,
    'refunded_at', r.refunded_at,
    'refund_amount', r.refund_amount,
    'checked_in_at', r.checked_in_at,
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

-- 候補遞補（夥伴操作）：免費票直接完成；付費票保留名額 48 小時讓對方付款
create or replace function public.promote_waitlist(p_id uuid, p_hours integer default 48)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  t public.ticket_types;
begin
  if not public.is_member() then raise exception '只有夥伴可以遞補'; end if;
  select * into r from public.registrations where id = p_id for update;
  if r.id is null or r.status <> 'waitlist' then raise exception '這筆不在候補名單'; end if;
  select * into t from public.ticket_types where id = r.ticket_type_id for update;
  if t.capacity is not null and public.ticket_taken(t.id) >= t.capacity then
    raise exception '「%」目前沒有空位，請先調高名額或等有人取消', t.name;
  end if;
  update public.registrations
     set status = case when amount = 0 then 'free' else 'pending' end,
         hold_until = case when amount = 0 then null else now() + make_interval(hours => greatest(1, least(p_hours, 168))) end
   where id = r.id
  returning * into r;
  return jsonb_build_object('token', r.ticket_token, 'status', r.status, 'hold_until', r.hold_until);
end $$;
revoke all on function public.promote_waitlist(uuid, integer) from public, anon;
grant execute on function public.promote_waitlist(uuid, integer) to authenticated;

-- 退費（管理員）：標記已退款，並在記帳自動記一筆「報名退費」支出
create or replace function public.refund_registration(p_id uuid, p_amount integer, p_note text default null, p_account uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  p public.projects;
  acc uuid;
  txn uuid;
begin
  if not public.is_admin() then raise exception '只有管理員可以退費'; end if;
  select * into r from public.registrations where id = p_id for update;
  if r.id is null or r.status <> 'paid' then raise exception '只有已付款的報名可以退費'; end if;
  if p_amount is null or p_amount < 0 or p_amount > r.amount then raise exception '退費金額要在 0 到 % 之間', r.amount; end if;
  select * into p from public.projects where id = r.project_id;
  acc := coalesce(p_account, p.reg_account_id, (select id from public.accounts where not archived order by sort, created_at limit 1));
  if p_amount > 0 then
    insert into public.transactions (kind, amount, category, project_id, note, account_id, payment_method, created_by, occurred_on)
    values ('expense', p_amount, '報名退費', p.id,
            r.name || ' 退費（' || r.ticket_name || coalesce('，' || nullif(trim(p_note), ''), '') || '）',
            acc, '綠界', auth.uid(), (now() at time zone 'Asia/Taipei')::date)
    returning id into txn;
  end if;
  update public.registrations
     set status = 'refunded', refunded_at = now(), refund_amount = p_amount,
         refund_note = nullif(trim(p_note), ''), refund_txn_id = txn
   where id = r.id;
  return jsonb_build_object('txn_id', txn);
end $$;
revoke all on function public.refund_registration(uuid, integer, text, uuid) from public, anon;
grant execute on function public.refund_registration(uuid, integer, text, uuid) to authenticated;

-- 函式權限
revoke all on function public.check_discount(text, uuid, text) from public;
revoke all on function public.register_event(text, uuid, text, text, text, text, text, text, jsonb, boolean) from public;
grant execute on function public.public_event(text) to anon, authenticated;
grant execute on function public.check_discount(text, uuid, text) to anon, authenticated;
grant execute on function public.register_event(text, uuid, text, text, text, text, text, text, jsonb, boolean) to anon, authenticated;
grant execute on function public.registration_ticket(uuid) to anon, authenticated;
do $$ begin
  grant select on public.registrations to service_role;
exception when undefined_object then null; end $$;

-- ===== 站內通知：新報名、新候補 → 活動負責人（沒有負責人時通知管理員）=====
create or replace function public.inbox_registration()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  p public.projects;
  who uuid[];
begin
  if not (
    (tg_op = 'INSERT' and new.status in ('free', 'waitlist'))
    or (tg_op = 'UPDATE' and new.status = 'paid' and old.status <> 'paid')
  ) then return new; end if;
  select * into p from public.projects where id = new.project_id;
  who := case when cardinality(p.lead_ids) > 0 then p.lead_ids
              else (select array_agg(id) from public.profiles where role = 'admin') end;
  perform public.notify_inbox(who, 'registration',
    case new.status when 'waitlist' then '⏳ 新候補：' else '🎟️ 新報名：' end || p.name,
    new.name || '・' || new.ticket_name
      || case when new.status = 'paid' then '・已付款 NT$ ' || to_char(new.amount, 'FM999,999,999') else '' end,
    'projects/' || p.id || '?tab=reg', null);
  return new;
end $$;
drop trigger if exists inbox_registration on public.registrations;
create trigger inbox_registration after insert or update of status on public.registrations
  for each row execute function public.inbox_registration();

-- 即時同步
do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'discount_codes') then
    alter publication supabase_realtime add table public.discount_codes;
  end if;
end $$;
