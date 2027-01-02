-- 0101：沒有 Discord 的人也能報名
-- 需先執行 0075、0100。可以重複執行。不用重新部署 discord-bot
--
-- 1. 夥伴用名字產生報名連結，傳給沒有 Discord 的人（一個連結只能報名一次）
-- 2. 每場活動各自的「免登入報名」開關，預設關閉；沒打開的活動照樣要登入
-- public_event、register_event、reg_link_info 改以這份為底，跑完不可再跑 0073～0075、0099。

do $$ begin
  if to_regprocedure('public.staff_reg_link(uuid, text, text)') is null then
    raise exception '請先執行 0100_staff_reg_link，再執行這份。沒有修改任何資料';
  end if;
end $$;

alter table public.projects add column if not exists reg_open boolean not null default false;
-- 沒有 Discord 帳號的報名是怎麼來的：guest＝夥伴給的連結、open＝免登入報名；其他是空的
alter table public.registrations add column if not exists reg_via text check (reg_via in ('guest', 'open'));

-- 沒有 Discord 的人，連結上只有名字；每次都是新的一個
do $$ begin
  if exists (select 1 from pg_constraint where conrelid = 'public.bot_reg_links'::regclass and contype = 'p' and array_length(conkey, 1) = 2) then
    alter table public.bot_reg_links drop constraint bot_reg_links_pkey;
    alter table public.bot_reg_links add primary key (token);
  end if;
end $$;
create unique index if not exists bot_reg_links_person on public.bot_reg_links (discord_id, project_id);
alter table public.bot_reg_links alter column discord_id drop not null;

-- 免登入報名的次數，只存一小時，IP 先轉成代碼
create table if not exists public.reg_open_hits (
  project_id uuid not null references public.projects (id) on delete cascade,
  ip_hash text not null,
  at timestamptz not null default now()
);
create index if not exists reg_open_hits_idx on public.reg_open_hits (project_id, ip_hash);
alter table public.reg_open_hits enable row level security;
revoke all on public.reg_open_hits from anon, authenticated;

-- 比對手機：只留數字，+886 換成 0
create or replace function public.reg_phone(p text)
returns text language sql immutable as $$
  select regexp_replace(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '^8860?', '0')
$$;

create or replace function public.staff_guest_link(p_project uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  p public.projects;
  l public.bot_reg_links;
begin
  if not coalesce(public.is_member(), false) then raise exception '只有夥伴可以操作' using errcode = '42501'; end if;
  if btrim(coalesce(p_name, '')) = '' then raise exception '請填寫對方的名字'; end if;
  select * into p from public.projects where id = p_project;
  if p.id is null then raise exception '找不到這個活動'; end if;
  if not p.reg_enabled or p.reg_slug is null then raise exception '報名頁還沒開放，請先在報名設定打開'; end if;
  if p.reg_deadline is not null and p.reg_deadline <= now() then raise exception '報名已經截止，要先延後截止時間'; end if;
  insert into public.bot_reg_links (discord_id, project_id, name, expires_at)
  values (null, p.id, left(btrim(p_name), 50), now() + interval '24 hours') returning * into l;
  return jsonb_build_object('registered', false, 'token', l.token, 'slug', p.reg_slug, 'expires_at', l.expires_at,
    'waitlist', p.reg_waitlist,
    'full', not exists (select 1 from public.ticket_types t where t.project_id = p.id and t.active
                        and (t.capacity is null or public.ticket_taken(t.id) < t.capacity)));
end $$;
revoke all on function public.staff_guest_link(uuid, text) from public, anon;
grant execute on function public.staff_guest_link(uuid, text) to authenticated;

-- 以 0099 為底：多回傳是不是沒有 Discord 的人
create or replace function public.reg_link_info(p_link uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('slug', p.reg_slug, 'name', l.name, 'guest', l.discord_id is null,
    'transfer_info', case when p.reg_pay_method = 'transfer' then p.reg_transfer_info end)
  from public.bot_reg_links l join public.projects p on p.id = l.project_id
  where l.token = p_link and l.expires_at > now() and p.reg_enabled
$$;
revoke all on function public.reg_link_info(uuid) from public;
grant execute on function public.reg_link_info(uuid) to anon, authenticated;

-- 以 0075 為底：免登入的活動，沒登入也讀得到匯款帳戶
create or replace function public.public_event(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', p.name,
    'starts_on', p.starts_on,
    'ends_on', p.ends_on,
    'location', p.location,
    'location_url', p.location_url,
    'intro', p.reg_intro,
    'photos', p.photos,
    'color', p.color,
    'deadline', p.reg_deadline,
    'open', p.reg_enabled and (p.reg_deadline is null or p.reg_deadline > now()),
    'waitlist', p.reg_waitlist,
    'open_reg', p.reg_open,
    'questions', p.reg_questions,
    'refund_policy', p.reg_refund_policy,
    'offline_pay', p.reg_offline_pay,
    'pay_method', p.reg_pay_method,
    'pay_days', p.reg_offline_days,
    'transfer_info', case when p.reg_pay_method = 'transfer' and (auth.uid() is not null or p.reg_open) then p.reg_transfer_info end,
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
revoke all on function public.public_event(text) from public;
grant execute on function public.public_event(text) to anon, authenticated;

-- 以 0099 為底：加上免登入報名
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
  v_open boolean; -- 沒登入、也沒有專用連結
  v_phone text := public.reg_phone(p_phone);
  v_ip text;
  link public.bot_reg_links;
begin
  -- 沒登入時，憑機器人給的專用連結確認是誰；連結用完就刪掉，同時送出兩次也只有一次會成功
  if v_uid is null and p_link is not null then
    select * into link from public.bot_reg_links where token = p_link and expires_at > now() for update;
    if link.token is null then raise exception '這個專用連結已經用過或過期了，請回 Discord 再按一次「報名與點餐」，或請夥伴重新給你一個'; end if;
    v_did := link.discord_id;
    select i.user_id into v_uid from auth.identities i join public.profiles x on x.id = i.user_id
     where i.provider = 'discord' and i.provider_id = v_did;
  elsif v_uid is not null then
    select i.provider_id into v_did from auth.identities i where i.user_id = v_uid and i.provider = 'discord' limit 1;
  end if;
  select * into p from public.projects where reg_slug = lower(p_slug) and reg_enabled;
  if p.id is null then raise exception '找不到這個活動，或報名尚未開放'; end if;
  v_open := v_uid is null and link.token is null;
  if v_open and not p.reg_open then raise exception '請先登入再報名。如果沒看到登入按鈕，請重新整理頁面'; end if;
  if link.token is not null and link.project_id <> p.id then raise exception '這個專用連結不是這場活動的，請回 Discord 再按一次「報名與點餐」，或請夥伴重新給你一個'; end if;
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

  -- 免登入沒有 Discord 帳號可以辨認，改用手機擋重複，並限制同一個網路一小時內的報名數
  if v_open then
    if v_phone !~ '^\d{8,15}$' then raise exception '免登入報名要填手機號碼，主辦單位才聯絡得到你'; end if;
    if exists (select 1 from public.registrations x where x.project_id = p.id and public.reg_phone(x.phone) = v_phone
               and (x.status in ('paid', 'free', 'waitlist') or public.reg_holding(x))) then
      raise exception '這個手機號碼已經報名這場活動了';
    end if;
    if exists (select 1 from public.registrations x where x.project_id = p.id and lower(x.email) = v_email and public.reg_holding(x)) then
      raise exception '這個 Email 已經報名這場活動了';
    end if;
    v_ip := coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'cf-connecting-ip',
                     split_part(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for', ',', 1));
    if v_ip <> '' then
      v_ip := encode(digest(v_ip || p.id::text, 'sha256'), 'hex');
      delete from public.reg_open_hits where at < now() - interval '1 hour';
      if (select count(*) from public.reg_open_hits h where h.project_id = p.id and h.ip_hash = v_ip) >= 10 then
        raise exception '這個網路短時間內報名太多次，請一小時後再試，或聯絡主辦單位';
      end if;
      insert into public.reg_open_hits (project_id, ip_hash) values (p.id, v_ip);
    end if;
  end if;

  -- 沒有 Discord 的人，Discord 名稱留空
  v_discord := case when v_open or (link.token is not null and link.discord_id is null) then null
                    when link.token is not null then link.name
                    else public.my_discord_name(p_in_guild) end;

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
  perform pg_advisory_xact_lock(hashtextextended(p.id::text || coalesce(v_did, v_uid::text, v_email), 0));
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
                                    transfer_last5, transfer_reported_at, user_id, discord_id, reg_via)
  values (p.id, t.id, t.name, trim(p_name), v_email, nullif(trim(p_phone), ''), v_discord, nullif(trim(p_note), ''),
          t.price - disc.discount, st,
          'NC' || to_char(now() at time zone 'Asia/Taipei', 'YYMMDDHH24MISS') || upper(substr(md5(random()::text), 1, 6)),
          v_answers, disc.code_id, case when disc.code_id is not null then upper(trim(p_code)) end, disc.discount,
          v_last5, case when v_last5 is not null then now() end,
          (select id from public.profiles where id = v_uid), v_did,
          case when v_open then 'open' when link.token is not null and link.discord_id is null then 'guest' end)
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

-- 以 0099 為底：加上免登入報名次數
create or replace function public.bot_desk_cleanup()
returns void language sql security definer set search_path = public as $$
  delete from public.bot_suggestions where status in ('done', 'declined') and updated_at < now() - interval '1 year';
  delete from public.bot_applications where status <> 'open' and updated_at < now() - interval '1 year';
  delete from public.bot_reg_links where expires_at < now();
  delete from public.reg_open_hits where at < now() - interval '1 hour';
$$;
revoke all on function public.bot_desk_cleanup() from public, anon, authenticated;
grant execute on function public.bot_desk_cleanup() to service_role;

notify pgrst, 'reload schema';

-- 執行後應該是 0：還沒有活動打開免登入報名
select count(*) as 開放免登入的活動 from public.projects where reg_open;
