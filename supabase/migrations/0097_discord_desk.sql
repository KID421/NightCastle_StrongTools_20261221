-- 0097：Discord 服務台（建議箱、住客申請、定期提醒）
-- 需先執行 0016、0027、0035。可以重複執行。執行後要部署 Edge Function「discord-bot」
--
-- 成員在 Discord 按按鈕、填表單，Discord 直接把內容傳給 discord-bot；機器人不讀聊天內容，也不用 24 小時主機。
-- 預設的頻道與身分組 ID 取自夜城舊機器人的公開設定，可以在網站上改。

create table if not exists public.bot_settings (
  id boolean primary key default true check (id),
  -- 建議要另外貼到哪個討論串；空白＝只存在平台
  suggest_thread_id text default '1441340015299792988' check (suggest_thread_id ~ '^\d{5,25}$'),
  -- 有新的住客申請時，在討論串標記哪個身分組；空白＝不標記
  resident_role_id text default '1461551622135218208' check (resident_role_id ~ '^\d{5,25}$'),
  resident_rules text not null default
'1. 每位開發者皆可申請一層樓，並擁有該樓層的自主管理權（包含選擇是否公開頻道）。
2. 樓層包含一間文字頻道，可以另外申請一間語音頻道。
3. 團隊申請時，請提交需要管理權限的人員名單及負責人，負責人是樓層主要對接的窗口。
4. 樓層命名及聊天內容請勿有任何髒話、辱罵、色情、政治爭議或不雅字眼。
5. 18 禁的樓層，名稱前面要加上 🔞。
6. 18 禁內容嚴禁有任何未成年內容，所分享的圖像人物必須符合成熟特徵。
7. 分享內容不限，但請盡量以遊戲開發、技術交流、專案進度更新等為主。
8. 嚴禁無意義的洗版或純政治、純宗教、純推銷等討論，非 18 禁頻道也請勿出現任何色情內容。
9. 每三個月審查一次活躍度，文字與語音頻道分開評估：
- 文字頻道：樓主每月至少更新一次開發進度，或頻道內有實質互動。
- 語音頻道：每個月至少使用 20 小時，或單次同時使用人數達 5 人以上。
- 未達標準的頻道會視情況隱藏，請樓層負責人主動向管理員提出申訴。
10. 嚴禁違反[社群規範](https://discord.com/channels/859390147110633512/859390147656679457/1257649090821488703)與 [Discord 社群守則](https://discord.com/guidelines)。

以上規範，夜城擁有最終解釋權。' check (length(resident_rules) between 1 and 3800),
  -- 預設關閉：要先關掉舊機器人的提醒，才不會重複
  reminders_enabled boolean not null default false,
  remind_title text not null default '📝 開發進度分享' check (length(remind_title) between 1 and 200),
  remind_text text not null default
'冒險者辛苦了！有做什麼進度內容呢？
請到 <#1440593941073231932> 和大家分享！

進度分享教學：<#1457718704333914145>' check (length(remind_text) between 1 and 2000),
  remind_text_adult text not null default
'冒險者辛苦了！有做什麼進度內容呢？
請到 <#1442811186528911512> 和大家分享！

進度分享教學：<#1457720932570235012>' check (length(remind_text_adult) between 1 and 2000),
  -- 以下由 discord-bot 寫入
  suggest_panel jsonb,                           -- {channel_id, message_id}
  resident_panel jsonb,
  public_key text,                               -- Discord 用來簽章的公開金鑰（不是密碼）
  function_url text,
  connected_at timestamptz
);
insert into public.bot_settings (id) values (true) on conflict do nothing;

create table if not exists public.bot_suggestions (
  id uuid primary key default gen_random_uuid(),
  interaction_id text not null unique,
  discord_id text not null,
  name text not null,
  title text not null,
  content text not null,
  status text not null default 'new' check (status in ('new', 'doing', 'done', 'declined')),
  note text check (length(note) <= 1000),        -- 夥伴之間看的備註
  todo_id uuid references public.todos (id) on delete set null,
  post_error text,                               -- 沒貼到 Discord 討論串的原因
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bot_suggestions_recent on public.bot_suggestions (created_at desc);
create index if not exists bot_suggestions_person on public.bot_suggestions (discord_id, created_at desc);

create table if not exists public.bot_applications (
  id uuid primary key default gen_random_uuid(),
  interaction_id text not null unique,
  discord_id text not null,
  name text not null,
  floor text not null,
  channels text not null,
  purpose text not null,
  options text[] not null default '{}',
  managers jsonb not null default '[]',          -- [{id, name}]
  status text not null default 'open' check (status in ('open', 'approved', 'declined', 'closed')),
  note text check (length(note) <= 1000),        -- 會一起傳給申請人
  thread_id text,
  thread_closed boolean not null default false,
  reviewed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bot_applications_recent on public.bot_applications (created_at desc);
-- 一個人同時只能有一張等待審核的申請單
create unique index if not exists bot_applications_one_open on public.bot_applications (discord_id) where status = 'open';

create table if not exists public.bot_reminders (
  id uuid primary key default gen_random_uuid(),
  channel_id text not null check (channel_id ~ '^\d{5,25}$'),
  channel_name text check (length(channel_name) <= 100),
  mention_id text check (mention_id ~ '^\d{5,25}$'),
  mention_name text check (length(mention_name) <= 100),
  schedule text not null check (schedule in ('monday', 'monthly', 'half_monthly', 'second_sat')),
  adult boolean not null default false,
  active boolean not null default true,
  last_sent_on date,
  last_error text,
  created_at timestamptz not null default now(),
  unique (channel_id, schedule)
);
-- 沿用舊機器人的規則：同一個頻道「每週一」和「每月 15 號」只能選一個
create unique index if not exists bot_reminders_exclusive on public.bot_reminders (channel_id)
  where schedule in ('monday', 'half_monthly');

do $$ declare t text; begin
  foreach t in array array['bot_settings', 'bot_suggestions', 'bot_applications', 'bot_reminders'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- 建議與申請：夥伴可看，修改走函式；刪除只有管理員
drop policy if exists "staff read suggestions" on public.bot_suggestions;
create policy "staff read suggestions" on public.bot_suggestions for select using (public.is_member());
drop policy if exists "admins delete suggestions" on public.bot_suggestions;
create policy "admins delete suggestions" on public.bot_suggestions for delete using (public.is_admin());
drop policy if exists "staff read applications" on public.bot_applications;
create policy "staff read applications" on public.bot_applications for select using (public.is_member());
drop policy if exists "admins delete applications" on public.bot_applications;
create policy "admins delete applications" on public.bot_applications for delete using (public.is_admin());
grant select, delete on public.bot_suggestions, public.bot_applications to authenticated;

-- 設定與提醒：只有管理員
drop policy if exists "admins read bot settings" on public.bot_settings;
create policy "admins read bot settings" on public.bot_settings for select using (public.is_admin());
drop policy if exists "admins update bot settings" on public.bot_settings;
create policy "admins update bot settings" on public.bot_settings for update using (public.is_admin()) with check (public.is_admin());
grant select on public.bot_settings to authenticated;
grant update (suggest_thread_id, resident_role_id, resident_rules, reminders_enabled, remind_title, remind_text, remind_text_adult)
  on public.bot_settings to authenticated;
drop policy if exists "admins manage reminders" on public.bot_reminders;
create policy "admins manage reminders" on public.bot_reminders for all using (public.is_admin()) with check (public.is_admin());
grant select, delete on public.bot_reminders to authenticated;
grant insert (channel_id, channel_name, mention_id, mention_name, schedule, adult, active),
  update (channel_id, channel_name, mention_id, mention_name, schedule, adult, active) on public.bot_reminders to authenticated;

-- ===================== discord-bot 用的函式（service_role） =====================

create or replace function public.bot_staff()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from public.profiles where role::text in ('member', 'admin')
$$;

-- 收到建議。回傳 {id, thread}；不能收時回傳 {error}
create or replace function public.bot_suggestion_add(p_interaction text, p_guild text, p_discord text, p_name text, p_title text, p_content text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_guild is distinct from (select discord_guild_id::text from public.app_settings limit 1) then
    return jsonb_build_object('error', '這個建議箱只能在夜城使用。');
  end if;
  if length(trim(coalesce(p_title, ''))) = 0 or length(trim(coalesce(p_content, ''))) = 0 then
    return jsonb_build_object('error', '主題和內容都要填。');
  end if;
  perform pg_advisory_xact_lock(hashtext('bot_suggestion:' || p_discord));
  if (select count(*) from public.bot_suggestions where discord_id = p_discord and created_at > now() - interval '1 day') >= 5 then
    return jsonb_build_object('error', '一天最多送出 5 則建議，請明天再來。');
  end if;
  insert into public.bot_suggestions (interaction_id, discord_id, name, title, content)
  values (p_interaction, p_discord, left(p_name, 100), left(trim(p_title), 100), left(trim(p_content), 2000))
  on conflict (interaction_id) do nothing returning id into v_id;
  if v_id is null then return jsonb_build_object('duplicate', true); end if;
  perform public.notify_inbox(public.bot_staff(), 'suggestion', left(p_name, 60) || ' 送出建議', left(trim(p_title), 100), 'desk?tab=suggestions', null);
  return jsonb_build_object('id', v_id, 'thread', (select suggest_thread_id from public.bot_settings where id));
end $$;

-- 按「入住申請」時：已經有等待審核的申請單就帶他過去，否則給規範
create or replace function public.bot_resident_start(p_guild text, p_discord text)
returns jsonb language sql stable security definer set search_path = public as $$
  select case
    when p_guild is distinct from (select discord_guild_id::text from public.app_settings limit 1)
      then jsonb_build_object('error', '住客登記只能在夜城使用。')
    else jsonb_build_object('rules', s.resident_rules, 'open_thread',
      (select coalesce(a.thread_id, '') from public.bot_applications a where a.discord_id = p_discord and a.status = 'open'))
  end
  from public.bot_settings s where s.id
$$;

create or replace function public.bot_application_add(p_interaction text, p_guild text, p_discord text, p_name text,
  p_floor text, p_channels text, p_purpose text, p_options text[], p_managers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_guild is distinct from (select discord_guild_id::text from public.app_settings limit 1) then
    return jsonb_build_object('error', '住客登記只能在夜城使用。');
  end if;
  perform pg_advisory_xact_lock(hashtext('bot_application:' || p_discord));
  if (select count(*) from public.bot_applications where discord_id = p_discord and created_at > now() - interval '1 day') >= 3 then
    return jsonb_build_object('error', '一天最多送出 3 張申請單，請明天再來，或直接找管理員。');
  end if;
  insert into public.bot_applications (interaction_id, discord_id, name, floor, channels, purpose, options, managers)
  values (p_interaction, p_discord, left(p_name, 100), left(trim(p_floor), 100), left(trim(p_channels), 500),
    left(trim(p_purpose), 1500), coalesce(p_options, '{}'), coalesce(p_managers, '[]'))
  on conflict do nothing returning id into v_id;
  if v_id is null then return jsonb_build_object('error', '你已經有一張等待審核的申請單。'); end if;
  return (select jsonb_build_object('id', v_id, 'role', s.resident_role_id, 'channel', s.resident_panel ->> 'channel_id')
    from public.bot_settings s where s.id);
end $$;

-- 討論串開好之後才算送出，這時才通知夥伴
create or replace function public.bot_application_ready(p_id uuid, p_thread text)
returns void language plpgsql security definer set search_path = public as $$
declare a public.bot_applications;
begin
  update public.bot_applications set thread_id = p_thread where id = p_id returning * into a;
  if not found then return; end if;
  perform public.notify_inbox(public.bot_staff(), 'resident', a.name || ' 申請入住', a.floor, 'desk?tab=residents', null);
end $$;

-- 在 Discord 按「關閉申請單」
create or replace function public.bot_application_close(p_thread text)
returns void language sql security definer set search_path = public as $$
  update public.bot_applications set thread_closed = true, updated_at = now(),
    status = case when status = 'open' then 'closed' else status end
  where thread_id = p_thread
$$;

-- 審核。只有還在等待的申請單會更新，避免兩個人同時按
create or replace function public.bot_application_review(p_id uuid, p_status text, p_note text, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.bot_applications;
begin
  if p_status not in ('approved', 'declined') then raise exception '不支援的審核結果'; end if;
  update public.bot_applications set status = p_status, note = nullif(left(trim(coalesce(p_note, '')), 1000), ''),
    reviewed_by = p_actor, updated_at = now()
  where id = p_id and status = 'open' returning * into a;
  if not found then return jsonb_build_object('error', '這張申請單已經處理過了，請重新整理。'); end if;
  return to_jsonb(a);
end $$;

-- ===================== 定期提醒 =====================

-- 這一天要不要提醒（沿用舊機器人的規則：每週一遇到 1 號、15 號會跳過）
create or replace function public.bot_reminder_due(p_schedule text, p_day date)
returns boolean language sql immutable as $$
  select case p_schedule
    when 'monday' then extract(isodow from p_day) = 1 and extract(day from p_day) not in (1, 15)
    when 'monthly' then extract(day from p_day) = 1
    when 'half_monthly' then extract(day from p_day) = 15
    when 'second_sat' then extract(isodow from p_day) = 6 and extract(day from p_day) between 8 and 14
    else false end
$$;

-- 今天還沒送的提醒
create or replace function public.bot_reminders_due()
returns setof public.bot_reminders language sql stable security definer set search_path = public as $$
  select r.* from public.bot_reminders r, public.bot_settings s
  where s.id and s.reminders_enabled and r.active
    and public.bot_reminder_due(r.schedule, (now() at time zone 'Asia/Taipei')::date)
    and r.last_sent_on is distinct from (now() at time zone 'Asia/Taipei')::date
  order by r.created_at, r.id
$$;

-- 送出前先登記，兩次排程重疊時同一則只會送一次
create or replace function public.bot_reminder_claim(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Taipei')::date;
begin
  update public.bot_reminders set last_sent_on = today, last_error = null
  where id = p_id and active and last_sent_on is distinct from today;
  return found;
end $$;

create or replace function public.bot_reminders_failed(p_count integer)
returns void language sql security definer set search_path = public as $$
  select public.notify_inbox((select array_agg(id) from public.profiles where role::text = 'admin'), 'reminder',
    '有 ' || p_count || ' 則定期提醒沒送出去', '到 Discord 服務台看原因。', 'desk?tab=reminders', null)
$$;

create or replace function public.bot_reminders_tick()
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare req bigint; v_url text; v_key text;
begin
  select function_url into v_url from public.bot_settings where id;
  if v_url is null or not exists (select 1 from public.bot_reminders_due()) then return null; end if;
  select sync_key into v_key from public.discord_state where id;
  select net.http_post(url := v_url, body := '{"task":"remind"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    timeout_milliseconds := 120000) into req;
  return req;
end $$;

-- 處理完的建議與申請保留一年
create or replace function public.bot_desk_cleanup()
returns void language sql security definer set search_path = public as $$
  delete from public.bot_suggestions where status in ('done', 'declined') and updated_at < now() - interval '1 year';
  delete from public.bot_applications where status <> 'open' and updated_at < now() - interval '1 year';
$$;

do $$ declare f text; begin
  foreach f in array array[
    'bot_staff()', 'bot_suggestion_add(text, text, text, text, text, text)', 'bot_resident_start(text, text)',
    'bot_application_add(text, text, text, text, text, text, text, text[], jsonb)', 'bot_application_ready(uuid, text)',
    'bot_application_close(text)', 'bot_application_review(uuid, text, text, uuid)', 'bot_reminders_due()',
    'bot_reminder_claim(uuid)', 'bot_reminders_failed(integer)', 'bot_reminders_tick()', 'bot_desk_cleanup()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;

-- ===================== 網站用的函式（夥伴） =====================

create or replace function public.bot_suggestion_update(p_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception '只有夥伴可以操作' using errcode = '42501'; end if;
  update public.bot_suggestions set status = p_status, note = nullif(trim(coalesce(p_note, '')), ''), updated_at = now() where id = p_id;
  if not found then raise exception '這則建議已經不在了，請重新整理'; end if;
end $$;

-- 轉成待辦；已經轉過就回傳原本那張
create or replace function public.bot_suggestion_todo(p_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.bot_suggestions; v_todo uuid;
begin
  if not public.is_member() then raise exception '只有夥伴可以操作' using errcode = '42501'; end if;
  select * into s from public.bot_suggestions where id = p_id for update;
  if not found then raise exception '這則建議已經不在了，請重新整理'; end if;
  if s.todo_id is not null then return s.todo_id; end if;
  -- 建議是外面的人寫的，不能讓內容變成標記夥伴的語法
  insert into public.todos (title, description, created_by)
  values (s.title, '來自建議箱，' || s.name || ' 提出：' || E'\n\n' || replace(s.content, '](member:', '] (member:'), auth.uid())
  returning id into v_todo;
  update public.bot_suggestions set todo_id = v_todo, updated_at = now(),
    status = case when status = 'new' then 'doing' else status end where id = p_id;
  return v_todo;
end $$;
revoke all on function public.bot_suggestion_update(uuid, text, text), public.bot_suggestion_todo(uuid) from public, anon;
grant execute on function public.bot_suggestion_update(uuid, text, text), public.bot_suggestion_todo(uuid) to authenticated;

-- ===================== 編輯紀錄、排程 =====================

drop trigger if exists zz_activity_bot_settings on public.bot_settings;
create trigger zz_activity_bot_settings after insert or update or delete on public.bot_settings for each row
  execute function public.write_activity_log('only', 'suggest_thread_id,resident_role_id,resident_rules,reminders_enabled,remind_title,remind_text,remind_text_adult', '');
drop trigger if exists zz_activity_bot_reminders on public.bot_reminders;
create trigger zz_activity_bot_reminders after insert or update or delete on public.bot_reminders for each row
  execute function public.write_activity_log('only', 'channel_name,mention_name,schedule,adult,active', '');

-- 台灣時間 20:00 提醒；20:10、20:20 只補送還沒送的
do $$ begin
  perform cron.schedule('nightcastle-reminders', '0,10,20 12 * * *', 'select public.bot_reminders_tick()');
  perform cron.schedule('nightcastle-desk-cleanup', '40 18 * * *', 'select public.bot_desk_cleanup()');
exception when others then raise notice 'cron 排程略過：%', sqlerrm;
end $$;

-- 確認結果：應該顯示兩列
select jobname, schedule from cron.job where jobname in ('nightcastle-reminders', 'nightcastle-desk-cleanup');
