-- 0080：夥伴可以修改報名者的暱稱與實收金額（可以是 0 元），記帳跟著更新
-- 需先執行 0057；可以重複執行。執行後不要再跑 0057，確認收款會變回舊版。
-- 金額與狀態一致：0 元是「已報名」（free）、大於 0 是「已付款」（paid）

create or replace function public.update_registration(p_id uuid, p_name text default null, p_amount integer default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  p public.projects;
  v_name text := btrim(coalesce(p_name, ''));
  txn uuid;
begin
  if not public.is_member() then raise exception '只有夥伴可以修改報名資料'; end if;
  select * into r from public.registrations where id = p_id for update;
  if r.id is null then raise exception '找不到這筆報名'; end if;

  if p_name is not null and v_name <> r.name then
    if char_length(v_name) not between 1 and 50 then raise exception '暱稱請填 1 到 50 個字'; end if;
    update public.registrations set name = v_name where id = r.id;
    -- 記帳的備註開頭是報名者的名稱，一起改；自己改寫過備註的不動
    update public.transactions
       set note = v_name || substr(note, char_length(r.name) + 1)
     where id = r.txn_id and starts_with(note, r.name || ' ');
    r.name := v_name;
  end if;

  if p_amount is not null and p_amount <> r.amount then
    if p_amount not between 0 and 1000000 then raise exception '實收金額要在 0 到 1,000,000 之間'; end if;
    if r.status not in ('pending', 'waitlist', 'paid', 'free') then
      raise exception '已取消或已退款的報名不能改金額';
    end if;
    if r.payment is not null or (r.status = 'pending' and r.pay_via <> 'transfer') then
      raise exception '線上付款的金額以綠界為準，不能修改；要退錢請用「退費」';
    end if;
    if exists (select 1 from public.invoices i where i.registration_id = r.id and i.status in ('pending', 'issued')) then
      raise exception '這筆已經開立發票，不能改金額；要退錢請用「退費」';
    end if;

    if r.status in ('paid', 'free') then
      txn := r.txn_id;
      if p_amount = 0 then
        delete from public.transactions where id = txn;
        txn := null;
      elsif txn is not null then
        update public.transactions set amount = p_amount where id = txn;
      else
        select * into p from public.projects where id = r.project_id;
        insert into public.transactions (kind, amount, category, project_id, note, account_id, payment_method, created_by, occurred_on)
        values ('income', p_amount, '報名費', p.id, r.name || ' 報名（' || r.ticket_name || '）',
                coalesce(p.reg_account_id, (select id from public.accounts where not archived order by sort, created_at limit 1)),
                case when r.pay_via = 'transfer' then '轉帳' else '其他' end,
                auth.uid(), (now() at time zone 'Asia/Taipei')::date)
        returning id into txn;
      end if;
      update public.registrations
         set amount = p_amount, txn_id = txn,
             status = case when p_amount = 0 then 'free' else 'paid' end,
             paid_at = case when p_amount = 0 then null else coalesce(paid_at, now()) end
       where id = r.id;
    else
      update public.registrations set amount = p_amount where id = r.id;
    end if;
  end if;

  select * into r from public.registrations where id = p_id;
  return jsonb_build_object('name', r.name, 'amount', r.amount, 'status', r.status);
end $$;
revoke all on function public.update_registration(uuid, text, integer) from public, anon;
grant execute on function public.update_registration(uuid, text, integer) to authenticated;

-- 確認收款：0 元的不記帳，直接完成報名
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
  if r.amount > 0 then
    insert into public.transactions (kind, amount, category, project_id, note, account_id, payment_method, created_by, occurred_on)
    values ('income', r.amount, '報名費', p.id,
            r.name || ' 報名（' || r.ticket_name || coalesce('，末五碼 ' || r.transfer_last5, '') || '）',
            coalesce(p.reg_account_id, (select id from public.accounts where not archived order by sort, created_at limit 1)),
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
revoke all on function public.confirm_transfer(uuid) from public, anon;
grant execute on function public.confirm_transfer(uuid) to authenticated;
