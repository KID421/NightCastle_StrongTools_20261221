-- Discord 通知：待辦指派、新行程、新活動、代墊、還款即時通知，加上每日提醒
-- 在 0009 之後，於 Supabase SQL Editor 執行（可重複執行）
-- 使用 Supabase 內建的 pg_net（從資料庫發 HTTP）與 pg_cron（排程）

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- 通知設定（只有一列，只有管理員看得到 Webhook 網址）
create table if not exists public.notify_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  webhook_url text,
  events jsonb not null default '{
    "todo_assigned": true,
    "event_created": true,
    "project_created": true,
    "advance_created": true,
    "reimbursed": true,
    "daily_digest": true
  }'::jsonb,
  digest_hour integer not null default 9 check (digest_hour between 0 and 23), -- 台灣時間
  site_url text not null default 'https://kid421.github.io/NightCastle_StrongTools_20261221/',
  updated_at timestamptz not null default now()
);
insert into public.notify_settings (id) values (true) on conflict (id) do nothing;

alter table public.notify_settings enable row level security;
drop policy if exists "admins read notify settings" on public.notify_settings;
drop policy if exists "admins update notify settings" on public.notify_settings;
create policy "admins read notify settings" on public.notify_settings for select using (public.is_admin());
create policy "admins update notify settings" on public.notify_settings
  for update using (public.is_admin()) with check (public.is_admin());
grant select, update on public.notify_settings to authenticated;

-- 成員顯示名稱；有 Discord ID 時用 <@id> 標記（會通知到本人）
create or replace function public.discord_mention(p_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select case when discord_id is not null and discord_id ~ '^\d+$' then '<@' || discord_id || '>'
                 else coalesce(display_name, '某位夥伴') end
     from public.profiles where id = p_id),
    '某位夥伴')
$$;

create or replace function public.discord_name(p_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select display_name from public.profiles where id = p_id), '某位夥伴')
$$;

-- 送出一則 Discord 訊息。p_kind 對應 events 的開關；'test' 永遠送出。
-- 送出失敗只記警告，不會擋住原本的新增或修改。
create or replace function public.discord_send(p_kind text, p_title text, p_body text, p_path text default '', p_color integer default 9141247)
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare
  s public.notify_settings;
  req bigint;
begin
  select * into s from public.notify_settings where id;
  if s is null or s.webhook_url is null or s.webhook_url = '' then return null; end if;
  if p_kind <> 'test' and (not s.enabled or coalesce((s.events ->> p_kind)::boolean, false) = false) then
    return null;
  end if;
  begin
    select net.http_post(
      url := s.webhook_url,
      body := jsonb_build_object(
        'username', '夜城工具人',
        'allowed_mentions', jsonb_build_object('parse', jsonb_build_array('users')),
        'embeds', jsonb_build_array(jsonb_build_object(
          'title', left(p_title, 250),
          'description', left(coalesce(p_body, ''), 3900),
          'url', rtrim(s.site_url, '/') || '/#/' || ltrim(coalesce(p_path, ''), '/'),
          'color', p_color
        )),
        -- embed 裡的標記不會通知人，所以把 <@id> 另外放在 content
        'content', coalesce((
          select string_agg(distinct m.arr[1], ' ')
          from regexp_matches(coalesce(p_body, ''), '(<@\d+>)', 'g') as m(arr)
        ), '')
      ),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 5000
    ) into req;
  exception when others then
    raise warning 'discord_send failed: %', sqlerrm;
    return null;
  end;
  return req;
end $$;

revoke all on function public.discord_send(text, text, text, text, integer) from public, anon, authenticated;

-- 待辦被指派（自己指派給自己不通知）
create or replace function public.notify_todo_assigned()
returns trigger language plpgsql security definer set search_path = public as $$
declare proj text;
begin
  if new.assignee_id is null or new.status = 'done' then return new; end if;
  if tg_op = 'UPDATE' and old.assignee_id is not distinct from new.assignee_id then return new; end if;
  if new.assignee_id = auth.uid() then return new; end if;
  select name into proj from public.projects where id = new.project_id;
  perform public.discord_send(
    'todo_assigned',
    '📋 新的待辦指派',
    public.discord_mention(new.assignee_id) || ' 被 ' || public.discord_name(auth.uid()) || ' 指派了「' || new.title || '」'
      || case when new.due_date is not null then E'\n截止日：' || to_char(new.due_date, 'MM/DD') else '' end
      || case when proj is not null then E'\n活動：' || proj else '' end,
    'todos',
    15381563
  );
  return new;
end $$;

drop trigger if exists notify_todo_assigned on public.todos;
create trigger notify_todo_assigned after insert or update of assignee_id on public.todos
  for each row execute function public.notify_todo_assigned();

-- 新增行程
create or replace function public.notify_event_created()
returns trigger language plpgsql security definer set search_path = public as $$
declare proj text;
begin
  select name into proj from public.projects where id = new.project_id;
  perform public.discord_send(
    'event_created',
    '📅 新行程：' || new.title,
    case when new.all_day
      then to_char(new.starts_at at time zone 'Asia/Taipei', 'MM/DD')
        || case when (new.ends_at at time zone 'Asia/Taipei')::date > (new.starts_at at time zone 'Asia/Taipei')::date
             then ' – ' || to_char(new.ends_at at time zone 'Asia/Taipei', 'MM/DD') else '' end || '（全天）'
      else to_char(new.starts_at at time zone 'Asia/Taipei', 'MM/DD HH24:MI')
    end
      || case when new.location is not null then E'\n地點：' || new.location else '' end
      || case when proj is not null then E'\n活動：' || proj else '' end
      || E'\n由 ' || public.discord_name(auth.uid()) || ' 新增',
    'calendar',
    3051487
  );
  return new;
end $$;

drop trigger if exists notify_event_created on public.calendar_events;
create trigger notify_event_created after insert on public.calendar_events
  for each row execute function public.notify_event_created();

-- 新活動專案
create or replace function public.notify_project_created()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.discord_send(
    'project_created',
    '🎉 新活動專案：' || new.name,
    coalesce(
      case when new.starts_on is not null then '日期：' || to_char(new.starts_on, 'MM/DD')
        || case when new.ends_on is not null and new.ends_on <> new.starts_on then ' – ' || to_char(new.ends_on, 'MM/DD') else '' end
      end, '日期未定')
      || case when new.location is not null then E'\n地點：' || new.location else '' end
      || case when new.lead_id is not null then E'\n負責人：' || public.discord_mention(new.lead_id) else '' end,
    'projects/' || new.id,
    9141247
  );
  return new;
end $$;

drop trigger if exists notify_project_created on public.projects;
create trigger notify_project_created after insert on public.projects
  for each row execute function public.notify_project_created();

-- 成員登記代墊
create or replace function public.notify_advance_created()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.paid_by is null then return new; end if;
  perform public.discord_send(
    'advance_created',
    '💸 代墊 NT$ ' || to_char(new.amount, 'FM999,999,999'),
    public.discord_name(new.paid_by) || ' 代墊了「' || new.category || '」'
      || case when new.project is not null then '（' || new.project || '）' else '' end
      || case when new.note is not null then E'\n備註：' || new.note else '' end
      || E'\n等夜城轉帳還款',
    'ledger?tab=advances',
    15904315
  );
  return new;
end $$;

drop trigger if exists notify_advance_created on public.transactions;
create trigger notify_advance_created after insert on public.transactions
  for each row execute function public.notify_advance_created();

-- 夜城還款給成員
create or replace function public.notify_reimbursed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.discord_send(
    'reimbursed',
    '✅ 已還款 NT$ ' || to_char(new.amount, 'FM999,999,999'),
    '夜城已從「' || coalesce((select name from public.accounts where id = new.account_id), '帳戶') || '」轉帳給 '
      || public.discord_mention(new.member_id)
      || case when new.note is not null then E'\n備註：' || new.note else '' end,
    'ledger?tab=advances',
    4113534
  );
  return new;
end $$;

drop trigger if exists notify_reimbursed on public.reimbursements;
create trigger notify_reimbursed after insert on public.reimbursements
  for each row execute function public.notify_reimbursed();

-- 每日提醒：逾期、今天、明天到期的待辦，以及今明兩天的行程
-- 排程每小時跑一次，只有在設定的「台灣時間整點」才真的送出；p_force 用來手動測試
create or replace function public.discord_daily_digest(p_force boolean default false)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  s public.notify_settings;
  today date := (now() at time zone 'Asia/Taipei')::date;
  body text := '';
  part text;
begin
  select * into s from public.notify_settings where id;
  if s is null then return null; end if;
  if not p_force and extract(hour from now() at time zone 'Asia/Taipei') <> s.digest_hour then return null; end if;

  select string_agg('• ' || t.title || coalesce(' — ' || public.discord_mention(t.assignee_id), '')
           || '（' || to_char(t.due_date, 'MM/DD') || '）', E'\n' order by t.due_date, t.priority desc)
    into part from public.todos t where t.status <> 'done' and t.due_date < today;
  if part is not null then body := body || E'**⚠️ 已逾期**\n' || part || E'\n\n'; end if;

  select string_agg('• ' || t.title || coalesce(' — ' || public.discord_mention(t.assignee_id), ''), E'\n' order by t.priority desc)
    into part from public.todos t where t.status <> 'done' and t.due_date = today;
  if part is not null then body := body || E'**今天到期**\n' || part || E'\n\n'; end if;

  select string_agg('• ' || t.title || coalesce(' — ' || public.discord_mention(t.assignee_id), ''), E'\n' order by t.priority desc)
    into part from public.todos t where t.status <> 'done' and t.due_date = today + 1;
  if part is not null then body := body || E'**明天到期**\n' || part || E'\n\n'; end if;

  select string_agg('• ' || case when (e.starts_at at time zone 'Asia/Taipei')::date = today then '今天' else '明天' end
           || case when e.all_day then '' else ' ' || to_char(e.starts_at at time zone 'Asia/Taipei', 'HH24:MI') end
           || ' ' || e.title || coalesce('（' || e.location || '）', ''), E'\n' order by e.starts_at)
    into part from public.calendar_events e
    where (e.starts_at at time zone 'Asia/Taipei')::date between today and today + 1
       or (e.all_day and (e.starts_at at time zone 'Asia/Taipei')::date < today
           and (coalesce(e.ends_at, e.starts_at) at time zone 'Asia/Taipei')::date >= today);
  if part is not null then body := body || E'**📅 行程**\n' || part; end if;

  if body = '' then return null; end if;
  return public.discord_send('daily_digest', '☀️ 夜城每日提醒 ' || to_char(today, 'MM/DD'), rtrim(body, E'\n'), '', 16761095);
end $$;

-- 管理員在設定頁按「傳送測試訊息」
create or replace function public.discord_test()
returns bigint language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception '只有管理員可以傳送測試訊息'; end if;
  return public.discord_send('test', '🔔 夜城工具人通知測試', '如果你在 Discord 看到這則訊息，代表通知設定成功了！'
    || E'\n由 ' || public.discord_name(auth.uid()) || ' 傳送', '', 9141247);
end $$;

create or replace function public.discord_digest_now()
returns bigint language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception '只有管理員可以傳送'; end if;
  return public.discord_daily_digest(true);
end $$;

-- 最近幾次送出的結果（給設定頁顯示是否成功）
create or replace function public.discord_recent_results()
returns table (id bigint, status_code integer, error_msg text, created timestamptz)
language plpgsql security definer set search_path = public, net as $$
begin
  if not public.is_admin() then raise exception '只有管理員可以查看'; end if;
  return query select r.id, r.status_code, r.error_msg, r.created from net._http_response r order by r.created desc limit 5;
end $$;

grant execute on function public.discord_test(), public.discord_digest_now(), public.discord_recent_results() to authenticated;

-- 排程：每小時整點檢查一次（pg_cron 用 UTC，函式內部換算台灣時間）
select cron.schedule('nightcastle-daily-digest', '0 * * * *', 'select public.discord_daily_digest()');
