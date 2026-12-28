-- 0071：登入後才能報名（所有活動），沒登入直接呼叫也會被擋下
-- 在 0062 之後，於 Supabase SQL Editor 執行（可重複執行）。已經報名的票券不受影響

-- 送出報名（以 0062 為底，只加上登入檢查）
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
  if auth.uid() is null then raise exception '請先登入再報名。如果沒看到登入按鈕，請重新整理頁面'; end if;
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
