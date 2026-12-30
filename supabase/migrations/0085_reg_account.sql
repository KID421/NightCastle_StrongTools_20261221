-- 0085：核對報名時選擇收入帳戶，已收款的報名也能改帳戶
-- 需先執行 0082；可以重複執行。執行後不要再跑 0022、0057、0080，會蓋掉這裡的函式。

-- 確認收款：可以指定存進哪個帳戶，沒指定就用活動設定的「收入存入」
drop function if exists public.confirm_transfer(uuid);
create or replace function public.confirm_transfer(p_id uuid, p_account uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  p public.projects;
  txn uuid;
begin
  if not public.is_member() then raise exception '只有夥伴可以確認收款'; end if;
  select * into r from public.registrations where id = p_id for update;
  if r.id is null or r.status <> 'pending' or r.pay_via <> 'transfer' then raise exception '這筆報名不是待確認的匯款'; end if;
  if p_account is not null and not exists (select 1 from public.accounts where id = p_account and not archived) then
    raise exception '找不到這個帳戶，可能已經封存，請重新整理';
  end if;
  select * into p from public.projects where id = r.project_id;
  if r.amount > 0 then
    insert into public.transactions (kind, amount, category, project_id, note, account_id, payment_method, created_by, occurred_on)
    values ('income', r.amount, '報名費', p.id,
            r.name || ' 報名（' || r.ticket_name || coalesce('，末五碼 ' || r.transfer_last5, '') || '）',
            coalesce(p_account, p.reg_account_id, (select id from public.accounts where not archived order by sort, created_at limit 1)),
            '轉帳', auth.uid(), (now() at time zone 'Asia/Taipei')::date)
    returning id into txn;
    update public.registrations set status = 'paid', paid_at = now(), txn_id = txn where id = r.id;
  else
    update public.registrations set status = 'free' where id = r.id;
  end if;
  perform public.discord_send('registration', '🎟️ 新報名：' || p.name,
    r.name || ' 報名了「' || r.ticket_name || '」，'
      || case when r.amount > 0 then '已確認收到匯款 NT$ ' || to_char(r.amount, 'FM999,999,999') else '不收費，報名完成' end,
    'projects/' || p.id || '?tab=reg', 3051487);
end $$;
revoke all on function public.confirm_transfer(uuid, uuid) from public, anon;
grant execute on function public.confirm_transfer(uuid, uuid) to authenticated;

-- 已收款的報名改收入帳戶：只改記帳裡這筆報名費的帳戶
create or replace function public.set_registration_account(p_id uuid, p_account uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
begin
  if not public.is_member() then raise exception '只有夥伴可以修改收入帳戶'; end if;
  select * into r from public.registrations where id = p_id for update;
  if r.id is null then raise exception '找不到這筆報名'; end if;
  if not exists (select 1 from public.accounts where id = p_account and not archived) then
    raise exception '找不到這個帳戶，可能已經封存，請重新整理';
  end if;
  update public.transactions set account_id = p_account where id = r.txn_id and kind = 'income';
  if not found then raise exception '這筆報名在記帳裡沒有收入紀錄，不能選帳戶'; end if;
end $$;
revoke all on function public.set_registration_account(uuid, uuid) from public, anon;
grant execute on function public.set_registration_account(uuid, uuid) to authenticated;

-- 退費沒指定帳戶時，從這筆報名費所在的帳戶支出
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
  acc := coalesce(p_account, (select t.account_id from public.transactions t where t.id = r.txn_id),
    p.reg_account_id, (select id from public.accounts where not archived order by sort, created_at limit 1));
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
  acc := coalesce(p_account, (select t.account_id from public.transactions t where t.id = r.txn_id),
    p.reg_account_id, (select id from public.accounts where not archived order by sort, created_at limit 1));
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

notify pgrst, 'reload schema';

-- 執行後應該看到 2
select count(*) as 新增的函式數 from pg_proc
where pronamespace = 'public'::regnamespace
  and ((proname = 'confirm_transfer' and pronargs = 2) or proname = 'set_registration_account');
