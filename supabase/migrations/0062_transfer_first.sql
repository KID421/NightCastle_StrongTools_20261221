-- 0062：銀行轉帳改成「先匯款、填帳號末 5 碼，才能送出報名」，夥伴確認收款後才算報名成功
-- 在 0057 之後，於 Supabase SQL Editor 執行（可重複執行）
-- 匯款帳戶改為直接顯示在公開報名頁（報名者要先看到才能匯款）

-- 通知活動負責人（沒有負責人時通知管理員）有一筆匯款待確認
create or replace function public.notify_transfer(r public.registrations)
returns void language plpgsql security definer set search_path = public as $$
declare p public.projects;
begin
  select * into p from public.projects where id = r.project_id;
  perform public.notify_inbox(
    case when cardinality(p.lead_ids) > 0 then p.lead_ids
         else (select array_agg(id) from public.profiles where role = 'admin') end,
    'registration', '💸 待確認匯款：' || p.name,
    r.name || '・NT$ ' || to_char(r.amount, 'FM999,999,999') || '・末五碼 ' || r.transfer_last5,
    'projects/' || p.id || '?tab=reg&reg=' || r.id, null);
end $$;
revoke all on function public.notify_transfer(public.registrations) from public, anon, authenticated;

-- 送出報名（以 0017 為底，加上 p_last5）
drop function if exists public.register_event(text, uuid, text, text, text, text, text, text, jsonb, boolean);
create or replace function public.register_event(
  p_slug text, p_ticket uuid, p_name text, p_email text,
  p_phone text default null, p_discord text default null, p_note text default null,
  p_code text default null, p_answers jsonb default '{}'::jsonb, p_waitlist boolean default false,
  p_last5 text default null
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
  v_last5 text := btrim(coalesce(p_last5, ''));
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

  -- 銀行轉帳：先匯款，填帳號末 5 碼才能送出（候補不用先匯款）
  if p.reg_pay_method = 'transfer' and st = 'pending' then
    if v_last5 !~ '^[0-9]{5}$' then raise exception '請先匯款，再填寫你的帳號末 5 碼。如果沒看到匯款帳戶，請重新整理頁面'; end if;
  else
    v_last5 := null;
  end if;

  insert into public.registrations (project_id, ticket_type_id, ticket_name, name, email, phone, discord, note,
                                    amount, status, trade_no, answers, discount_code_id, discount_code, discount_amount,
                                    transfer_last5, transfer_reported_at)
  values (p.id, t.id, t.name, trim(p_name), v_email, nullif(trim(p_phone), ''), nullif(trim(p_discord), ''), nullif(trim(p_note), ''),
          t.price - disc.discount, st,
          'NC' || to_char(now() at time zone 'Asia/Taipei', 'YYMMDDHH24MISS') || upper(substr(md5(random()::text), 1, 6)),
          v_answers, disc.code_id, case when disc.code_id is not null then upper(trim(p_code)) end, disc.discount,
          v_last5, case when v_last5 is not null then now() end)
  returning * into r;

  if r.status in ('free', 'waitlist') then
    perform public.discord_send('registration',
      case when r.status = 'free' then '🎟️ 新報名：' else '⏳ 新候補：' end || p.name,
      r.name || case when r.status = 'free' then ' 報名了「' || r.ticket_name || '」（免費）'
                     else ' 加入「' || r.ticket_name || '」的候補名單' end,
      'projects/' || p.id || '?tab=reg', 3051487);
  end if;

  if r.transfer_reported_at is not null then perform public.notify_transfer(r); end if;

  return jsonb_build_object('token', r.ticket_token, 'status', r.status, 'amount', r.amount);
end $$;
revoke all on function public.register_event(text, uuid, text, text, text, text, text, text, jsonb, boolean, text) from public;
grant execute on function public.register_event(text, uuid, text, text, text, text, text, text, jsonb, boolean, text) to anon, authenticated;

-- 票券頁回報匯款：候補遞補的人使用，也用來修改末 5 碼（以 0057 為底，通知改用共用函式）
create or replace function public.report_transfer(p_token uuid, p_last5 text)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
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
    r.transfer_last5 := v;
    perform public.notify_transfer(r);
  end if;
end $$;

-- 公開報名頁（以 0057 為底，加上匯款帳戶）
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
    'transfer_info', case when p.reg_pay_method = 'transfer' then p.reg_transfer_info end,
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
