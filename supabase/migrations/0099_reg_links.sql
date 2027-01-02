-- 0099：機器人給專用連結，手機不用登入 Discord 網頁也能報名、點餐
-- 需先執行 0073、0081、0097。可以重複執行。執行後要重新部署 Edge Function「discord-bot」
--
-- 成員在夜城按「報名與點餐」，Discord 會告訴機器人是誰按的，機器人用只有本人看得到的訊息回覆：
--   ・已經報名：自己的票券連結（和入場 QR Code 同一個網址），打開就能看票、匯款、點餐
--   ・還沒報名：專用報名連結，只能用那個人的名義報名那一場，24 小時內有效，報名成功就失效
-- 兩種連結都不能登入帳號。
-- register_event、my_registrations 改以這份為底，跑完不可再跑 0038、0071、0072、0073。

do $$ begin
  if to_regclass('public.bot_settings') is null then
    raise exception '請先執行 0097_discord_desk，再執行這份。沒有修改任何資料';
  end if;
end $$;

-- 報名的人的 Discord ID：沒登入過平台的人也認得出來，之後登入會自動出現在「我的報名」
alter table public.registrations add column if not exists discord_id text;
create index if not exists registrations_discord_idx on public.registrations (discord_id) where discord_id is not null;

alter table public.bot_settings add column if not exists reg_panel jsonb;
-- 按鈕裡可以報名的活動，由管理員勾選
do $$ begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'bot_settings' and column_name = 'reg_projects') then
    alter table public.bot_settings add column reg_projects uuid[] not null default '{}';
    update public.bot_settings set reg_projects = array(select id from public.projects where reg_slug = 'yearend-2027');
  end if;
end $$;
grant update (reg_projects) on public.bot_settings to authenticated; -- 只有管理員能改（0097 的規則）

create table if not exists public.bot_reg_links (
  discord_id text not null,
  project_id uuid not null references public.projects (id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  name text not null,
  expires_at timestamptz not null,
  primary key (discord_id, project_id)
);
alter table public.bot_reg_links enable row level security;
revoke all on public.bot_reg_links from anon, authenticated;

create or replace function public.verified_emails(p_user uuid)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(lower(i.identity_data ->> 'email')), '{}')
  from auth.identities i
  where i.user_id = p_user and i.provider = 'discord'
    and i.identity_data ->> 'email' <> ''
    and i.identity_data ->> 'email_verified' = 'true'
$$;
revoke all on function public.verified_emails(uuid) from public, anon, authenticated;

-- ===================== discord-bot 用的函式 =====================

-- 按「報名與點餐」。回傳 {tickets, events}；不能用時回傳 {error}
create or replace function public.bot_reg_menu(p_guild text, p_discord text, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid;
  v_emails text[];
  v_today date := (now() at time zone 'Asia/Taipei')::date;
  v_tickets jsonb;
  v_events jsonb;
begin
  if p_guild is distinct from (select discord_guild_id::text from public.app_settings limit 1) then
    return jsonb_build_object('error', '報名與點餐只能在夜城使用。');
  end if;
  select i.user_id into v_uid from auth.identities i where i.provider = 'discord' and i.provider_id = p_discord;
  v_emails := public.verified_emails(v_uid);

  select coalesce(jsonb_agg(jsonb_build_object('project', p.id, 'event', p.name, 'token', r.ticket_token, 'status', r.status,
      'meal', r.status in ('paid', 'free') and p.meal_open and (p.meal_deadline is null or p.meal_deadline > now()))
      order by p.starts_on nulls last, r.created_at), '[]')
    into v_tickets
    from public.registrations r join public.projects p on p.id = r.project_id
   where (r.discord_id = p_discord or r.user_id = v_uid or lower(r.email) = any (v_emails))
     and (r.status in ('paid', 'free', 'waitlist') or public.reg_holding(r))
     and (p.starts_on is null or coalesce(p.ends_on, p.starts_on) >= v_today);

  -- 還沒報名的活動：每人每場一個連結，再按一次會延長同一個
  with open_events as (
    select p.id, p.name, p.reg_slug, p.starts_on
    from public.projects p, public.bot_settings s
    where s.id and p.id = any (s.reg_projects) and p.reg_enabled and p.reg_slug is not null
      and (p.reg_deadline is null or p.reg_deadline > now())
      and not exists (select 1 from jsonb_array_elements(v_tickets) t where t ->> 'project' = p.id::text)
  ), links as (
    insert into public.bot_reg_links as l (discord_id, project_id, name, expires_at)
    select p_discord, id, left(p_name, 64), now() + interval '24 hours' from open_events
    on conflict (discord_id, project_id) do update set name = excluded.name, expires_at = excluded.expires_at,
      token = case when l.expires_at > now() then l.token else gen_random_uuid() end
    returning l.project_id, l.token
  )
  select coalesce(jsonb_agg(jsonb_build_object('event', o.name, 'slug', o.reg_slug, 'token', k.token) order by o.starts_on nulls last), '[]')
    into v_events from open_events o join links k on k.project_id = o.id;

  return jsonb_build_object('tickets', v_tickets, 'events', v_events);
end $$;
revoke all on function public.bot_reg_menu(text, text, text) from public, anon, authenticated;
grant execute on function public.bot_reg_menu(text, text, text) to service_role;

-- 0097 的清理加上過期的專用連結
create or replace function public.bot_desk_cleanup()
returns void language sql security definer set search_path = public as $$
  delete from public.bot_suggestions where status in ('done', 'declined') and updated_at < now() - interval '1 year';
  delete from public.bot_applications where status <> 'open' and updated_at < now() - interval '1 year';
  delete from public.bot_reg_links where expires_at < now();
$$;
revoke all on function public.bot_desk_cleanup() from public, anon, authenticated;
grant execute on function public.bot_desk_cleanup() to service_role;

-- ===================== 網站用的函式 =====================

-- 用專用連結打開報名頁：連結是誰的，以及匯款帳戶（平常登入後才讀得到）。無效時是空的
create or replace function public.reg_link_info(p_link uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('slug', p.reg_slug, 'name', l.name,
    'transfer_info', case when p.reg_pay_method = 'transfer' then p.reg_transfer_info end)
  from public.bot_reg_links l join public.projects p on p.id = l.project_id
  where l.token = p_link and l.expires_at > now() and p.reg_enabled
$$;
revoke all on function public.reg_link_info(uuid) from public;
grant execute on function public.reg_link_info(uuid) to anon, authenticated;

-- 「報名與點餐」按鈕在 Discord 的哪裡，給沒登入的人當入口
create or replace function public.reg_panel_url()
returns text language sql stable security definer set search_path = public as $$
  select 'https://discord.com/channels/' || a.discord_guild_id || '/' || (s.reg_panel ->> 'channel_id') || '/' || (s.reg_panel ->> 'message_id')
  from public.bot_settings s, public.app_settings a where s.id limit 1
$$;
revoke all on function public.reg_panel_url() from public;
grant execute on function public.reg_panel_url() to anon, authenticated;

-- 送出報名（以 0073 為底，加上專用連結 p_link、記下 Discord ID）
drop function if exists public.register_event(text, uuid, text, text, text, text, text, text, jsonb, boolean, text, boolean);
create or replace function public.register_event(
  p_slug text, p_ticket uuid, p_name text, p_email text,
  p_phone text default null, p_discord text default null, p_note text default null,
  p_code text default null, p_answers jsonb default '{}'::jsonb, p_waitlist boolean default false,
  p_last5 text default null, p_in_guild boolean default true, p_link uuid default null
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
  v_uid uuid := auth.uid();
  v_did text;
  link public.bot_reg_links;
begin
  -- 沒登入時，憑機器人給的專用連結確認是誰；連結用完就刪掉，同時送出兩次也只有一次會成功
  if v_uid is null and p_link is not null then
    select * into link from public.bot_reg_links where token = p_link and expires_at > now() for update;
    if link.token is null then raise exception '這個專用連結已經用過或過期了，請回 Discord 再按一次「報名與點餐」'; end if;
    v_did := link.discord_id;
    select i.user_id into v_uid from auth.identities i join public.profiles x on x.id = i.user_id
     where i.provider = 'discord' and i.provider_id = v_did;
  elsif v_uid is null then
    raise exception '請先登入再報名。如果沒看到登入按鈕，請重新整理頁面';
  else
    select i.provider_id into v_did from auth.identities i where i.user_id = v_uid and i.provider = 'discord' limit 1;
  end if;
  select * into p from public.projects where reg_slug = lower(p_slug) and reg_enabled;
  if p.id is null then raise exception '找不到這個活動，或報名尚未開放'; end if;
  if link.token is not null and link.project_id <> p.id then raise exception '這個專用連結不是這場活動的，請回 Discord 再按一次「報名與點餐」'; end if;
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

  v_discord := case when link.token is not null then link.name else public.my_discord_name(p_in_guild) end;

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
  perform pg_advisory_xact_lock(hashtextextended(p.id::text || coalesce(v_did, v_uid::text), 0));
  if exists (select 1 from public.registrations x where x.project_id = p.id
             and (x.user_id = v_uid or x.discord_id = v_did or lower(x.email) = any (public.verified_emails(v_uid)))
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
                                    transfer_last5, transfer_reported_at, user_id, discord_id)
  values (p.id, t.id, t.name, trim(p_name), v_email, nullif(trim(p_phone), ''), v_discord, nullif(trim(p_note), ''),
          t.price - disc.discount, st,
          'NC' || to_char(now() at time zone 'Asia/Taipei', 'YYMMDDHH24MISS') || upper(substr(md5(random()::text), 1, 6)),
          v_answers, disc.code_id, case when disc.code_id is not null then upper(trim(p_code)) end, disc.discount,
          v_last5, case when v_last5 is not null then now() end,
          (select id from public.profiles where id = v_uid), v_did)
  returning * into r;

  if r.status in ('free', 'waitlist') then
    perform public.discord_send('registration',
      case when r.status = 'free' then '🎟️ 新報名：' else '⏳ 新候補：' end || p.name,
      r.name || case when r.status = 'free' then ' 報名了「' || r.ticket_name || '」（免費）'
                     else ' 加入「' || r.ticket_name || '」的候補名單' end,
      'projects/' || p.id || '?tab=reg', 3051487);
  end if;

  if r.transfer_reported_at is not null then perform public.notify_transfer(r); end if;

  if link.token is not null then delete from public.bot_reg_links where token = link.token; end if;

  return jsonb_build_object('token', r.ticket_token, 'status', r.status, 'amount', r.amount);
end $$;
revoke all on function public.register_event(text, uuid, text, text, text, text, text, text, jsonb, boolean, text, boolean, uuid) from public;
grant execute on function public.register_event(text, uuid, text, text, text, text, text, text, jsonb, boolean, text, boolean, uuid) to anon, authenticated;

-- 我的報名（以 0038 為底，加上 Discord ID 相同的報名）
create or replace function public.my_registrations(p_tokens uuid[] default '{}')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_emails text[] := '{}';
  v_did text;
begin
  if cardinality(coalesce(p_tokens, '{}')) > 50 then raise exception '一次最多查 50 張票'; end if;
  if v_uid is not null then 
    v_emails := public.my_verified_emails();
    select i.provider_id into v_did from auth.identities i where i.user_id = v_uid and i.provider = 'discord' limit 1;
  end if;
  return coalesce((
    select jsonb_agg(
      public.registration_ticket(r.ticket_token) || jsonb_build_object(
        'token', r.ticket_token,
        'project_id', r.project_id,
        'created_at', r.created_at,
        'mine', coalesce(r.user_id = v_uid, false) or coalesce(r.discord_id = v_did, false) or lower(r.email) = any (v_emails)
      ) order by r.created_at desc)
    from (
      select * from public.registrations x
      where x.user_id = v_uid
         or x.discord_id = v_did
         or lower(x.email) = any (v_emails)
         or x.ticket_token = any (coalesce(p_tokens, '{}'))
      order by x.created_at desc limit 100
    ) r
  ), '[]'::jsonb);
end $$;
revoke all on function public.my_registrations(uuid[]) from public;
grant execute on function public.my_registrations(uuid[]) to anon, authenticated;

-- 邀請名單的報名狀態（以 0081 為底，用專用連結報名的人也用 Discord ID 比對）
create or replace function public.invite_reg_status(p_project uuid, p_discord text, p_name text)
returns text language sql stable security definer set search_path = public as $$
  select x.st from (
    select case when r.status in ('paid', 'free') then 'joined'
                when public.reg_holding(r) then 'paying'
                when r.status = 'waitlist' then 'waitlist'
                when r.status in ('cancelled', 'refunded') then 'cancelled' end as st
    from public.registrations r left join public.profiles p on p.id = r.user_id
    where r.project_id = p_project
      and (coalesce(p.discord_id, r.discord_id) = p_discord
           -- 其中一邊沒有 Discord 帳號時才比對名稱
           or ((p_discord is null or coalesce(p.discord_id, r.discord_id) is null)
               and lower(btrim(p_name)) in (lower(btrim(r.name)), lower(btrim(r.discord)))))
  ) x where x.st is not null
  order by array_position(array['joined', 'paying', 'waitlist', 'cancelled'], x.st) limit 1
$$;
revoke all on function public.invite_reg_status(uuid, text, text) from public, anon, authenticated;

notify pgrst, 'reload schema';

-- 執行後會列出按鈕裡可以報名的活動
select p.name as 按鈕裡可以報名的活動, p.reg_deadline as 報名截止
from public.projects p, public.bot_settings s where p.id = any (s.reg_projects);
