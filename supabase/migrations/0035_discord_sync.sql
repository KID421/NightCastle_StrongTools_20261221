-- 0035：從夜城 Discord 同步活動、公告、人數
-- 請先執行 0034。可以重複執行
-- 執行後還要部署 Edge Function「discord-sync」並設定 DISCORD_BOT_TOKEN，步驟見網站「通知設定」或 README
--
-- 機器人每 5 分鐘讀一次：排定的活動、指定公告頻道的貼文、伺服器總人數與在線人數
-- 不讀其他頻道，也不存成員名單

-- ===== 設定（管理員可改） =====
create table if not exists public.discord_sync (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  channel_ids text[] not null default '{}',       -- 要同步的公告頻道
  events_public boolean not null default true,    -- 官網顯示 Discord 活動
  posts_public boolean not null default true,     -- 新匯入的公告直接公開到官網
  counts_public boolean not null default true,    -- 官網顯示人數
  updated_at timestamptz not null default now()
);
insert into public.discord_sync (id) values (true) on conflict do nothing;
alter table public.discord_sync enable row level security;
drop policy if exists "admins read discord sync" on public.discord_sync;
drop policy if exists "admins update discord sync" on public.discord_sync;
create policy "admins read discord sync" on public.discord_sync for select using (public.is_admin());
create policy "admins update discord sync" on public.discord_sync
  for update using (public.is_admin()) with check (public.is_admin());
grant select, update on public.discord_sync to authenticated;
grant select on public.discord_sync, public.notify_settings, public.app_settings, public.profiles to service_role;

-- ===== 同步狀態（由機器人寫入） =====
create table if not exists public.discord_state (
  id boolean primary key default true check (id),
  -- 排程呼叫 Edge Function 用的通行碼，網站讀不到
  sync_key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  function_url text,
  app_id text,
  bot_name text,
  guild_id text,
  guild_name text,
  can_read_messages boolean not null default false,
  channels jsonb not null default '[]'::jsonb,    -- 機器人看得到的文字與公告頻道
  since jsonb not null default '{}'::jsonb,       -- 每個頻道從哪一則開始匯入
  members integer,
  online integer,
  last_run_at timestamptz,
  last_ok_at timestamptz,
  error text,
  warnings jsonb not null default '[]'::jsonb
);
insert into public.discord_state (id) values (true) on conflict do nothing;
alter table public.discord_state enable row level security;
drop policy if exists "admins read discord state" on public.discord_state;
create policy "admins read discord state" on public.discord_state for select using (public.is_admin());
revoke all on public.discord_state from anon, authenticated;
grant select (id, app_id, bot_name, guild_id, guild_name, can_read_messages, channels, members, online,
  last_run_at, last_ok_at, error, warnings) on public.discord_state to authenticated;
grant select, update on public.discord_state to service_role;

-- ===== 活動 =====
create table if not exists public.discord_events (
  id text primary key,
  name text not null,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  status text not null default 'scheduled' check (status in ('scheduled', 'active', 'completed')),
  kind text not null default 'external' check (kind in ('stage', 'voice', 'external')),
  location text,
  cover text,
  url text not null,
  interested integer not null default 0,
  recurring boolean not null default false,
  private boolean not null default false,         -- 辦在非公開頻道：官網不顯示
  hidden boolean not null default false,          -- 管理員設定不要顯示在官網
  synced_at timestamptz not null default now()
);
create index if not exists discord_events_starts_idx on public.discord_events (starts_at);
alter table public.discord_events enable row level security;
drop policy if exists "members read discord events" on public.discord_events;
drop policy if exists "admins hide discord events" on public.discord_events;
create policy "members read discord events" on public.discord_events for select using (public.is_member());
create policy "admins hide discord events" on public.discord_events
  for update using (public.is_admin()) with check (public.is_admin());
revoke all on public.discord_events from anon, authenticated;
grant select on public.discord_events to authenticated;
grant update (hidden) on public.discord_events to authenticated;

-- ===== 人數（每小時一筆） =====
create table if not exists public.discord_stats (
  at timestamptz primary key,
  members integer not null,
  online integer not null
);
alter table public.discord_stats enable row level security;
revoke all on public.discord_stats from anon, authenticated;

-- ===== 公告：存成「最新消息」 =====
alter table public.project_posts add column if not exists source text check (source in ('discord'));
alter table public.project_posts add column if not exists source_url text;
alter table public.project_posts add column if not exists source_author text;

-- Discord 訊息 ↔ 文章。文章在平台被刪掉時 post_id 變空值，之後不會再匯入同一則
create table if not exists public.discord_posts (
  message_id text primary key,
  channel_id text not null,
  post_id uuid references public.project_posts (id) on delete set null,
  edited_at timestamptz,
  files text[] not null default '{}'
);
create index if not exists discord_posts_post_idx on public.discord_posts (post_id);
alter table public.discord_posts enable row level security;
revoke all on public.discord_posts from anon, authenticated;
grant select on public.discord_posts to service_role;

-- 從 Discord 來的公告不要再發回 Discord；站內通知改由 discord_apply_post() 發
drop trigger if exists notify_post on public.project_posts;
drop trigger if exists notify_post_edit on public.project_posts;
create trigger notify_post after insert on public.project_posts
  for each row when (new.source is null) execute function public.notify_post();
create trigger notify_post_edit after update of mentions on public.project_posts
  for each row execute function public.notify_post();
drop trigger if exists inbox_post on public.project_posts;
drop trigger if exists inbox_post_edit on public.project_posts;
create trigger inbox_post after insert on public.project_posts
  for each row when (new.source is null) execute function public.inbox_post();
create trigger inbox_post_edit after update of mentions on public.project_posts
  for each row execute function public.inbox_post();

-- ===== 以下函式只有 Edge Function（service_role）能呼叫 =====

-- 活動整批更新：Discord 只給還沒結束的活動，不在清單裡的就是結束或取消
create or replace function public.discord_apply_events(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.discord_events as d
    (id, name, description, starts_at, ends_at, status, kind, location, cover, url, interested, recurring, private, synced_at)
  select e.id, left(e.name, 200), e.description, e.starts_at, e.ends_at, e.status, e.kind, e.location, e.cover, e.url,
         coalesce(e.interested, 0), coalesce(e.recurring, false), coalesce(e.private, false), now()
  from jsonb_to_recordset(p) as e(id text, name text, description text, starts_at timestamptz, ends_at timestamptz,
    status text, kind text, location text, cover text, url text, interested integer, recurring boolean, private boolean)
  on conflict (id) do update set
    name = excluded.name, description = excluded.description, starts_at = excluded.starts_at, ends_at = excluded.ends_at,
    status = excluded.status, kind = excluded.kind, location = excluded.location, cover = excluded.cover,
    url = excluded.url, interested = excluded.interested, recurring = excluded.recurring, private = excluded.private,
    synced_at = now();

  -- 還沒開始就消失＝取消，直接移除；已經開始過的留在行事曆當紀錄
  delete from public.discord_events d
  where d.status <> 'completed' and d.starts_at > now()
    and not exists (select 1 from jsonb_array_elements(p) e where e ->> 'id' = d.id);
  update public.discord_events d set status = 'completed', ends_at = coalesce(d.ends_at, now())
  where d.status <> 'completed'
    and not exists (select 1 from jsonb_array_elements(p) e where e ->> 'id' = d.id);
end $$;

create or replace function public.discord_apply_counts(p_members integer, p_online integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.discord_stats (at, members, online)
  values (date_trunc('hour', now()), p_members, p_online)
  on conflict (at) do update set members = excluded.members, online = greatest(discord_stats.online, excluded.online);
  update public.discord_state set members = p_members, online = p_online where id;
end $$;

-- 新增或更新一則公告。回傳不再使用、可以刪掉的圖片
create or replace function public.discord_apply_post(p jsonb)
returns text[] language plpgsql security definer set search_path = public as $$
declare
  v_msg text := p ->> 'message_id';
  v_post uuid := (p ->> 'post_id')::uuid;
  v_at timestamptz := (p ->> 'created_at')::timestamptz;
  v_edited timestamptz := (p ->> 'edited_at')::timestamptz;
  v_files text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'files') x), '{}');
  v_author uuid := (select id from public.profiles where discord_id = p ->> 'author_id' and role::text in ('member', 'admin') limit 1);
  known public.discord_posts;
begin
  select * into known from public.discord_posts where message_id = v_msg for update;
  if found then
    if known.post_id is null then return v_files; end if; -- 平台上已刪除，不再匯入
    update public.project_posts
       set title = p ->> 'title', body = p ->> 'body', cover = v_files[1], photos = v_files[2:]
     where id = known.post_id;
    update public.discord_posts set edited_at = v_edited, files = v_files where message_id = v_msg;
    return coalesce((select array_agg(x) from unnest(known.files) x where x <> all (v_files)), '{}');
  end if;

  insert into public.discord_posts (message_id, channel_id, edited_at, files)
  values (v_msg, p ->> 'channel_id', v_edited, v_files) on conflict do nothing;
  if not found then return v_files; end if; -- 兩次同步撞在一起，另一次已經處理

  insert into public.project_posts
    (id, project_id, title, body, cover, photos, happened_on, author_id, created_at, is_public, source, source_url, source_author)
  values (v_post, null, p ->> 'title', p ->> 'body', v_files[1], v_files[2:], (v_at at time zone 'Asia/Taipei')::date,
    v_author, v_at,
    (select posts_public from public.discord_sync where id) and not coalesce((p ->> 'private')::boolean, true),
    'discord', p ->> 'url', p ->> 'author_name');
  update public.discord_posts set post_id = v_post where message_id = v_msg;

  -- 只有剛發的公告才通知，第一次匯入的舊公告不通知
  if v_at > now() - interval '1 hour' then
    perform public.notify_inbox((select array_agg(id) from public.profiles where role::text <> 'pending'),
      'news', '📢 ' || (p ->> 'title'), 'Discord #' || (p ->> 'channel_name') || ' 有新公告', 'news?post=' || v_post, v_author);
  end if;
  return '{}';
end $$;

-- Discord 上刪掉的公告，平台也刪掉。回傳要一起刪除的圖片
create or replace function public.discord_remove_post(p_message text)
returns text[] language plpgsql security definer set search_path = public as $$
declare known public.discord_posts;
begin
  delete from public.discord_posts where message_id = p_message returning * into known;
  if not found then return '{}'; end if;
  delete from public.project_posts where id = known.post_id;
  return known.files;
end $$;

revoke all on function public.discord_apply_events(jsonb), public.discord_apply_counts(integer, integer),
  public.discord_apply_post(jsonb), public.discord_remove_post(text) from public, anon, authenticated;
grant execute on function public.discord_apply_events(jsonb), public.discord_apply_counts(integer, integer),
  public.discord_apply_post(jsonb), public.discord_remove_post(text) to service_role;

-- ===== 官網 =====
create or replace function public.public_discord()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    -- 超過一天沒更新的人數不顯示
    'members', case when s.counts_public and st.last_ok_at > now() - interval '1 day' then st.members end,
    'online', case when s.counts_public and st.last_ok_at > now() - interval '1 day' then st.online end,
    'events', case when s.events_public then coalesce((
      select jsonb_agg(x.j order by x.starts_at) from (
        select jsonb_build_object('id', e.id, 'name', e.name, 'description', left(e.description, 300), 'starts_at', e.starts_at,
          'ends_at', e.ends_at, 'active', e.status = 'active', 'kind', e.kind, 'location', e.location, 'cover', e.cover,
          'url', e.url, 'interested', e.interested, 'recurring', e.recurring) j, e.starts_at
        from public.discord_events e
        where e.status <> 'completed' and not e.private and not e.hidden
          and coalesce(e.ends_at, e.starts_at + interval '12 hours') > now()
          -- 已經有同名的公開活動頁就不重複列
          and not exists (select 1 from public.projects p where p.is_public and p.status in ('planning', 'active')
                          and lower(btrim(p.name)) = lower(btrim(e.name)))
        order by e.starts_at limit 12
      ) x), '[]'::jsonb) else '[]'::jsonb end)
  from public.discord_sync s, public.discord_state st where s.id and st.id and s.enabled
$$;
revoke all on function public.public_discord() from public;
grant execute on function public.public_discord() to anon, authenticated;

-- ===== 數據洞察：每天的人數 =====
create or replace function public.discord_stats_report(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception '只有管理員可以看' using errcode = '42501'; end if;
  if p_to < p_from or p_to - p_from > 366 then raise exception '日期範圍不正確'; end if;
  return jsonb_build_object(
    'since', (select min(at) from public.discord_stats),
    'days', (
      select jsonb_agg(jsonb_build_object('day', d::date, 'members', s.members, 'online', s.online) order by d)
      from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
      left join lateral (
        select (array_agg(members order by at desc))[1] as members, max(online) as online
        from public.discord_stats
        where at >= d at time zone 'Asia/Taipei' and at < (d + interval '1 day') at time zone 'Asia/Taipei'
      ) s on true));
end $$;
revoke all on function public.discord_stats_report(date, date) from public, anon;
grant execute on function public.discord_stats_report(date, date) to authenticated;

-- ===== 編輯紀錄：誰改了同步設定 =====
drop trigger if exists zz_activity_discord_sync on public.discord_sync;
create trigger zz_activity_discord_sync after update on public.discord_sync
  for each row execute function public.write_activity_log('skip', '', '');

-- ===== 排程：每 5 分鐘 =====
create or replace function public.discord_sync_tick()
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare st public.discord_state; req bigint;
begin
  if not (select enabled from public.discord_sync where id) then return null; end if;
  select * into st from public.discord_state where id;
  if st.function_url is null then return null; end if;
  select net.http_post(url := st.function_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', st.sync_key),
    timeout_milliseconds := 120000) into req;
  return req;
end $$;
revoke all on function public.discord_sync_tick() from public, anon, authenticated;

do $$ begin
  perform cron.schedule('nightcastle-discord-sync', '*/5 * * * *', 'select public.discord_sync_tick()');
exception when others then raise notice 'cron 排程略過：%', sqlerrm;
end $$;
