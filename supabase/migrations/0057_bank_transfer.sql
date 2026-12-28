-- 0057：報名費用銀行轉帳收款——報名後自行匯款、回報末五碼，夥伴確認收到錢才算報名成功
-- 在 0056 之後，於 Supabase SQL Editor 執行（可重複執行）。不需要重新部署 ecpay

-- ===== 活動設定 =====
-- 收款方式：ecpay＝綠界線上付款，transfer＝銀行轉帳人工確認。匯款期限沿用 reg_offline_days
alter table public.projects add column if not exists reg_pay_method text not null default 'ecpay';
alter table public.projects drop constraint if exists projects_reg_pay_method_check;
alter table public.projects add constraint projects_reg_pay_method_check check (reg_pay_method in ('ecpay', 'transfer'));
alter table public.projects add column if not exists reg_transfer_info text;

-- ===== 報名資料 =====
alter table public.registrations add column if not exists pay_via text not null default 'ecpay';
alter table public.registrations drop constraint if exists registrations_pay_via_check;
alter table public.registrations add constraint registrations_pay_via_check check (pay_via in ('ecpay', 'transfer'));
alter table public.registrations add column if not exists transfer_last5 text;
alter table public.registrations add column if not exists transfer_reported_at timestamptz;

-- 名額保留：已回報匯款的一直保留到夥伴確認或取消
create or replace function public.reg_holding(r public.registrations)
returns boolean language sql stable as $$
  select r.status = 'pending'
    and (r.transfer_reported_at is not null
         or coalesce(r.hold_until, r.created_at + interval '30 minutes') > now())
$$;

-- 新報名：活動用銀行轉帳時，記下付款方式並把名額保留到匯款期限
create or replace function public.set_registration_transfer()
returns trigger language plpgsql security definer set search_path = public as $$
declare p public.projects;
begin
  if new.amount = 0 or new.status not in ('pending', 'waitlist') then return new; end if;
  select * into p from public.projects where id = new.project_id;
  if p.reg_pay_method <> 'transfer' then return new; end if;
  if exists (select 1 from public.registrations x where x.project_id = new.project_id
             and lower(x.email) = lower(new.email) and public.reg_holding(x)) then
    raise exception '這個 Email 已經報名，正在等待匯款或確認。請到「我的報名」或用原本的票券連結查看';
  end if;
  new.pay_via := 'transfer';
  if new.status = 'pending' then new.hold_until := now() + make_interval(days => p.reg_offline_days); end if;
  return new;
end $$;
revoke all on function public.set_registration_transfer() from public, anon, authenticated;
drop trigger if exists registrations_set_transfer on public.registrations;
create trigger registrations_set_transfer before insert on public.registrations
  for each row execute function public.set_registration_transfer();

-- ===== 報名者回報匯款 =====
create or replace function public.report_transfer(p_token uuid, p_last5 text)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  p public.projects;
  t public.ticket_types;
  v text := btrim(coalesce(p_last5, ''));
begin
  if v !~ '^[0-9]{5}$' then raise exception '請填寫匯款帳號的末 5 碼數字'; end if;
  select * into r from public.registrations where ticket_token = p_token for update;
  if r.id is null then raise exception '找不到這筆報名'; end if;
  if r.status <> 'pending' or r.pay_via <> 'transfer' then raise exception '這筆報名目前不需要回報匯款'; end if;
  -- 超過期限才回報：還有名額就接受，額滿則請對方聯絡主辦
  if not public.reg_holding(r) then
    select * into t from public.ticket_types where id = r.ticket_type_id for update;
    if t.capacity is not null and public.ticket_taken(t.id) >= t.capacity then
      raise exception '匯款期限已過，而且名額已滿。如果你已經匯款，請聯絡主辦單位';
    end if;
  end if;
  update public.registrations set transfer_last5 = v, transfer_reported_at = coalesce(transfer_reported_at, now())
   where id = r.id;
  -- 只在第一次回報時通知，之後修改末五碼不重複通知
  if r.transfer_reported_at is null then
    select * into p from public.projects where id = r.project_id;
    perform public.notify_inbox(
      case when cardinality(p.lead_ids) > 0 then p.lead_ids
           else (select array_agg(id) from public.profiles where role = 'admin') end,
      'registration', '💸 待確認匯款：' || p.name,
      r.name || '・NT$ ' || to_char(r.amount, 'FM999,999,999') || '・末五碼 ' || v,
      'projects/' || p.id || '?tab=reg&reg=' || r.id, null);
  end if;
end $$;
revoke all on function public.report_transfer(uuid, text) from public;
grant execute on function public.report_transfer(uuid, text) to anon, authenticated;

-- ===== 夥伴確認收款：標記已付款，並自動記一筆報名費收入 =====
create or replace function public.confirm_transfer(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  p public.projects;
  txn uuid;
begin
  if not public.is_member() then raise exception '只有夥伴可以確認收款'; end if;
  select * into r from public.registrations where id = p_id for update;
  if r.id is null or r.status <> 'pending' or r.pay_via <> 'transfer' then raise exception '這筆報名不是待確認的匯款'; end if;
  select * into p from public.projects where id = r.project_id;
  insert into public.transactions (kind, amount, category, project_id, note, account_id, payment_method, created_by, occurred_on)
  values ('income', r.amount, '報名費', p.id,
          r.name || ' 報名（' || r.ticket_name || coalesce('，末五碼 ' || r.transfer_last5, '') || '）',
          coalesce(p.reg_account_id, (select id from public.accounts where not archived order by sort, created_at limit 1)),
          '轉帳', auth.uid(), (now() at time zone 'Asia/Taipei')::date)
  returning id into txn;
  update public.registrations set status = 'paid', paid_at = now(), txn_id = txn where id = r.id;
  perform public.discord_send('registration', '🎟️ 新報名：' || p.name,
    r.name || ' 報名了「' || r.ticket_name || '」，已確認收到匯款 NT$ ' || to_char(r.amount, 'FM999,999,999'),
    'projects/' || p.id || '?tab=reg', 3051487);
end $$;
revoke all on function public.confirm_transfer(uuid) from public, anon;
grant execute on function public.confirm_transfer(uuid) to authenticated;

-- ===== 公開報名頁與票券頁（以 0022 為底，加上付款方式與匯款資訊）=====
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
    'pay_method', p.reg_pay_method,
    'pay_days', p.reg_offline_days,
    'invoice', p.reg_pay_method <> 'transfer' and coalesce((select invoice_enabled from public.app_settings limit 1), true),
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
    'promoted', r.hold_until is not null and r.pay_info is null and r.pay_via <> 'transfer',
    'pay_info', case when r.status = 'pending' then r.pay_info end,
    -- 匯款帳戶只給拿到票券連結的報名者看，不放在公開報名頁
    'transfer', case when r.pay_via = 'transfer' and r.status = 'pending' then jsonb_build_object(
      'info', p.reg_transfer_info, 'last5', r.transfer_last5, 'reported_at', r.transfer_reported_at) end,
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
    'invoice_enabled', r.pay_via <> 'transfer' and coalesce((select invoice_enabled from public.app_settings limit 1), true),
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
