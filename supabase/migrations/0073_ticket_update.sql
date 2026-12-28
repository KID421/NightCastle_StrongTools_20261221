-- 0073：活動可以填開始與結束時間，顯示在「我的報名」與票券頁；尾牙的票券文字照 Kevin 的版本調整；
--       同一個 Discord 帳號不能重複報名同一場活動（已經重複的報名不會變動）
-- 在 0064、0072 之後，於 Supabase SQL Editor 執行（可重複執行）

do $$ begin
  if to_regprocedure('public.my_discord_name(boolean)') is null then
    raise exception '請先執行 0072_reg_nickname，再執行這份。沒有修改任何資料';
  end if;
end $$;

alter table public.projects
  add column if not exists starts_time time,
  add column if not exists ends_time time;

-- 尾牙：時間（已經填過就不改）
update public.projects set starts_time = '18:00', ends_time = '20:30'
 where reg_slug = 'yearend-2027' and starts_time is null and ends_time is null;

-- 尾牙：重要資訊的「用餐限時」獨立一行，最後一項改寫法。其他行不動
update public.projects set reg_notice = replace(replace(reg_notice,
    '，用餐限時 2.5 小時，請準時到場', E'\n用餐限時 2.5 小時，請準時到場'),
    '酒水費用另計', '超出報名費，費用另計')
 where reg_slug = 'yearend-2027'
   and (reg_notice like '%，用餐限時 2.5 小時，請準時到場%' or reg_notice like '%酒水費用另計%');

-- 尾牙：票種名稱「報名費（餐廳訂金）」改成「報名費」，已經報名的票券一起改
update public.registrations r set ticket_name = '報名費'
  from public.projects p
 where p.id = r.project_id and p.reg_slug = 'yearend-2027' and r.ticket_name = '報名費（餐廳訂金）';
update public.ticket_types t set name = '報名費'
  from public.projects p
 where p.id = t.project_id and p.reg_slug = 'yearend-2027' and t.name = '報名費（餐廳訂金）';

-- 票券頁與我的報名（以 0064 為底，加上時間）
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
    'starts_time', to_char(p.starts_time, 'HH24:MI'),
    'ends_time', to_char(p.ends_time, 'HH24:MI'),
    'location', p.location,
    'location_url', p.location_url,
    'notice', p.reg_notice,
    'event_page', p.reg_enabled and p.reg_slug is not null, -- 報名頁關閉時不給連結
    'answers', coalesce((
      select jsonb_agg(jsonb_build_object('label', q ->> 'label', 'value', r.answers ->> (q ->> 'id')) order by n)
      from jsonb_array_elements(p.reg_questions) with ordinality as x(q, n)
      where coalesce(r.answers ->> (q ->> 'id'), '') <> ''), '[]'::jsonb),
    'color', p.color,
    'refund_policy', p.reg_refund_policy
  )
  from public.registrations r join public.projects p on p.id = r.project_id
  where r.ticket_token = p_token
$$;

-- 送出報名（以 0072 為底，加上同帳號不能重複報名）
create or replace function public.register_event(
  p_slug text, p_ticket uuid, p_name text, p_email text,
  p_phone text default null, p_discord text default null, p_note text default null,
  p_code text default null, p_answers jsonb default '{}'::jsonb, p_waitlist boolean default false,
  p_last5 text default null, p_in_guild boolean default true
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
  v_discord text;
begin
  if auth.uid() is null then raise exception '請先登入再報名。如果沒看到登入按鈕，請重新整理頁面'; end if;
  select * into p from public.projects where reg_slug = lower(p_slug) and reg_enabled;
  if p.id is null then raise exception '找不到這個活動，或報名尚未開放'; end if;
  if p.reg_deadline is not null and p.reg_deadline <= now() then raise exception '報名已截止'; end if;

  -- 鎖住票種，避免同時報名超賣
  select * into t from public.ticket_types where id = p_ticket and project_id = p.id and active for update;
  if t.id is null then raise exception '請選擇票種'; end if;
  if t.sale_starts_at is not null and t.sale_starts_at > now() then raise exception '「%」還沒開賣', t.name; end if;
  if t.sale_ends_at is not null and t.sale_ends_at <= now() then raise exception '「%」已經停止販售', t.name; end if;

  if coalesce(trim(p_name), '') = '' then raise exception '請填寫暱稱'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email 格式不正確'; end if;
  if length(p_name) > 50 or length(v_email) > 120 or length(coalesce(p_phone, '')) > 30
     or length(coalesce(p_note, '')) > 500 then
    raise exception '欄位內容太長';
  end if;

  v_discord := public.my_discord_name(p_in_guild);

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

  -- 同一個 Discord 帳號在同一場活動只能有一筆有效報名（待付款、待確認匯款、候補也算；取消、退費、逾時的可以重報）
  perform pg_advisory_xact_lock(hashtextextended(p.id::text || auth.uid()::text, 0));
  if exists (select 1 from public.registrations x where x.project_id = p.id
             and (x.user_id = auth.uid() or lower(x.email) = any (public.my_verified_emails()))
             and (x.status in ('paid', 'free', 'waitlist') or (x.status = 'pending' and public.reg_holding(x)))) then
    raise exception '你的 Discord 帳號已經報名這場活動了，同一個帳號不能重複報名';
  end if;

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
  values (p.id, t.id, t.name, trim(p_name), v_email, nullif(trim(p_phone), ''), v_discord, nullif(trim(p_note), ''),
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
revoke all on function public.register_event(text, uuid, text, text, text, text, text, text, jsonb, boolean, text, boolean) from public;
grant execute on function public.register_event(text, uuid, text, text, text, text, text, text, jsonb, boolean, text, boolean) to anon, authenticated;

-- 執行後會列出尾牙目前的設定
select p.name as 活動, p.starts_time as 開始, p.ends_time as 結束, p.reg_notice as 重要資訊,
  (select string_agg(t.name, '、') from public.ticket_types t where t.project_id = p.id) as 票種
from public.projects p where p.reg_slug = 'yearend-2027';
