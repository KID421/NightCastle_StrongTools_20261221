-- 0016：@ 標記與 # 標籤延伸到待辦、行程、活動專案的說明；站內通知鈴鐺
-- 在 0015 之後，於 Supabase SQL Editor 執行（可重複執行）

-- ===== 說明欄位裡的 @ 與 # =====
-- 說明存成純文字：@[名字](member:成員ID) 代表標記夥伴，#標籤 代表標籤
alter table public.todos add column if not exists tags text[] not null default '{}';
alter table public.todos add column if not exists mentions uuid[] not null default '{}';
alter table public.calendar_events add column if not exists tags text[] not null default '{}';
alter table public.calendar_events add column if not exists mentions uuid[] not null default '{}';
alter table public.projects add column if not exists tags text[] not null default '{}';
alter table public.projects add column if not exists mentions uuid[] not null default '{}';

create index if not exists todos_tags_idx on public.todos using gin (tags);
create index if not exists calendar_events_tags_idx on public.calendar_events using gin (tags);
create index if not exists projects_tags_idx on public.projects using gin (tags);

-- 從文字取出標記的成員
create or replace function public.text_mentions(p text)
returns uuid[] language sql immutable as $$
  select coalesce(array_agg(distinct m[1]::uuid), '{}')
  from regexp_matches(coalesce(p, ''),
    '@\[[^]\n]{1,64}\]\(member:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)', 'g') m
$$;

-- 從文字取出標籤：「#」要在開頭、空白或括號後面，網址裡的 # 不算；標籤不含空白與標點
create or replace function public.text_tags(p text)
returns text[] language sql immutable as $$
  select coalesce(array_agg(t order by o), '{}')
  from (
    select m[1] as t, min(o) as o
    from regexp_matches(coalesce(p, ''),
      '(?:^|[[:space:](（])#([^][:space:][#@.,!?;:(){}<>"''`，。！？、；：（）「」『』《》【】]{1,40})', 'g')
      with ordinality r(m, o)
    group by m[1]
  ) s
$$;

create or replace function public.refresh_text_refs()
returns trigger language plpgsql set search_path = public as $$
begin
  new.tags := public.text_tags(new.description);
  new.mentions := coalesce((
    select array_agg(x) from unnest(public.text_mentions(new.description)) x
    where exists (select 1 from public.profiles where id = x)
  ), '{}');
  return new;
end $$;

drop trigger if exists refresh_todo_refs on public.todos;
create trigger refresh_todo_refs before insert or update of description on public.todos
  for each row execute function public.refresh_text_refs();
drop trigger if exists refresh_event_refs on public.calendar_events;
create trigger refresh_event_refs before insert or update of description on public.calendar_events
  for each row execute function public.refresh_text_refs();
drop trigger if exists refresh_project_refs on public.projects;
create trigger refresh_project_refs before insert or update of description on public.projects
  for each row execute function public.refresh_text_refs();

-- 既有資料補上（只更新標籤欄位，不會觸發通知）
update public.todos set tags = public.text_tags(description) where description like '%#%';
update public.calendar_events set tags = public.text_tags(description) where description like '%#%';
update public.projects set tags = public.text_tags(description) where description like '%#%';

-- 成員被刪除時，也從標記中移除
create or replace function public.remove_profile_from_owners()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.todos set assignee_ids = array_remove(assignee_ids, old.id) where old.id = any (assignee_ids);
  update public.projects set lead_ids = array_remove(lead_ids, old.id) where old.id = any (lead_ids);
  update public.todos set mentions = array_remove(mentions, old.id) where old.id = any (mentions);
  update public.calendar_events set mentions = array_remove(mentions, old.id) where old.id = any (mentions);
  update public.projects set mentions = array_remove(mentions, old.id) where old.id = any (mentions);
  return old;
end $$;

-- ===== 站內通知 =====
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  path text,
  actor_id uuid references public.profiles (id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;
drop policy if exists "read own notifications" on public.notifications;
drop policy if exists "update own notifications" on public.notifications;
drop policy if exists "delete own notifications" on public.notifications;
create policy "read own notifications" on public.notifications for select using (user_id = auth.uid());
create policy "update own notifications" on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own notifications" on public.notifications for delete using (user_id = auth.uid());
-- 只能改「已讀」；新增只能由資料庫內的通知函式來做
revoke all on public.notifications from anon, authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- 送站內通知給一群人（排除做這件事的人自己、待審核的人）
create or replace function public.notify_inbox(
  p_users uuid[], p_kind text, p_title text, p_body text default null, p_path text default null,
  p_actor uuid default auth.uid()
)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into public.notifications (user_id, kind, title, body, path, actor_id)
  select distinct p.id, p_kind, left(p_title, 200), left(p_body, 1000), p_path, p_actor
  from public.profiles p
  where p.id = any (coalesce(p_users, '{}'))
    and p.role <> 'pending'
    and p.id is distinct from p_actor;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.notify_inbox(uuid[], text, text, text, text, uuid) from public, anon, authenticated;

-- 新加入陣列的成員（UPDATE 時排除原本就在的）
create or replace function public.added_ids(p_new uuid[], p_old uuid[])
returns uuid[] language sql immutable as $$
  select coalesce(array_agg(x), '{}') from unnest(coalesce(p_new, '{}')) x
  where not (x = any (coalesce(p_old, '{}')))
$$;

-- 註：只改說明時，mentions 是由 BEFORE 觸發器算出來的，所以 AFTER 觸發器也要監看 description
-- 待辦：被指派、被標記
create or replace function public.inbox_todo()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  who text := public.discord_name(auth.uid());
  assigned uuid[];
  mentioned uuid[];
begin
  if new.status = 'done' then return new; end if;
  assigned := public.added_ids(new.assignee_ids, case when tg_op = 'UPDATE' then old.assignee_ids end);
  mentioned := public.added_ids(new.mentions, case when tg_op = 'UPDATE' then old.mentions end);
  mentioned := public.added_ids(mentioned, assigned);
  if cardinality(assigned) > 0 then
    perform public.notify_inbox(assigned, 'todo_assigned', who || ' 指派待辦給你', new.title
      || case when new.due_date is not null then '（' || to_char(new.due_date, 'MM/DD') || ' 截止）' else '' end,
      'todos?open=' || new.id);
  end if;
  if cardinality(mentioned) > 0 then
    perform public.notify_inbox(mentioned, 'mention', who || ' 在待辦中提到你', new.title, 'todos?open=' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists inbox_todo on public.todos;
create trigger inbox_todo after insert or update of assignee_ids, description, mentions on public.todos
  for each row execute function public.inbox_todo();

-- 行程：被標記
create or replace function public.inbox_event()
returns trigger language plpgsql security definer set search_path = public as $$
declare mentioned uuid[];
begin
  mentioned := public.added_ids(new.mentions, case when tg_op = 'UPDATE' then old.mentions end);
  if cardinality(mentioned) > 0 then
    perform public.notify_inbox(mentioned, 'mention', public.discord_name(auth.uid()) || ' 在行程中提到你',
      new.title || '（' || to_char(new.starts_at at time zone 'Asia/Taipei', 'MM/DD') || '）',
      'calendar?open=' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists inbox_event on public.calendar_events;
create trigger inbox_event after insert or update of description, mentions on public.calendar_events
  for each row execute function public.inbox_event();

-- 活動專案：被設為負責人、被標記
create or replace function public.inbox_project()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  who text := public.discord_name(auth.uid());
  leads uuid[];
  mentioned uuid[];
begin
  leads := public.added_ids(new.lead_ids, case when tg_op = 'UPDATE' then old.lead_ids end);
  mentioned := public.added_ids(public.added_ids(new.mentions, case when tg_op = 'UPDATE' then old.mentions end), leads);
  if cardinality(leads) > 0 then
    perform public.notify_inbox(leads, 'project_lead', who || ' 把你設為活動負責人', new.name, 'projects/' || new.id);
  end if;
  if cardinality(mentioned) > 0 then
    perform public.notify_inbox(mentioned, 'mention', who || ' 在活動專案中提到你', new.name, 'projects/' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists inbox_project on public.projects;
create trigger inbox_project after insert or update of lead_ids, description, mentions on public.projects
  for each row execute function public.inbox_project();

-- 日誌與最新消息：發布消息通知所有夥伴；新標記到的人另外通知
create or replace function public.inbox_post()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  path text;
  mentioned uuid[];
  who text := public.discord_name(coalesce(auth.uid(), new.author_id));
begin
  path := case when new.project_id is null then 'news?post=' || new.id
               else 'projects/' || new.project_id || '?tab=posts&post=' || new.id end;
  mentioned := public.added_ids(new.mentions, case when tg_op = 'UPDATE' then old.mentions end);
  if tg_op = 'INSERT' and new.project_id is null then
    perform public.notify_inbox(
      (select array_agg(id) from public.profiles where role <> 'pending' and not (id = any (mentioned))),
      'news', '📢 ' || new.title, who || ' 發布了最新消息', path, new.author_id);
  end if;
  if cardinality(mentioned) > 0 then
    perform public.notify_inbox(mentioned, 'mention',
      who || case when new.project_id is null then ' 在最新消息中提到你' else ' 在活動日誌中提到你' end,
      new.title, path, coalesce(auth.uid(), new.author_id));
  end if;
  return new;
end $$;
drop trigger if exists inbox_post on public.project_posts;
create trigger inbox_post after insert or update of mentions on public.project_posts
  for each row execute function public.inbox_post();

-- 夜城還款給成員
create or replace function public.inbox_reimbursed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_inbox(array[new.member_id], 'reimbursed',
    '夜城已還款 NT$ ' || to_char(new.amount, 'FM999,999,999') || ' 給你',
    '從「' || coalesce((select name from public.accounts where id = new.account_id), '帳戶') || '」轉出'
      || coalesce('：' || new.note, ''),
    'ledger?tab=advances');
  return new;
end $$;
drop trigger if exists inbox_reimbursed on public.reimbursements;
create trigger inbox_reimbursed after insert on public.reimbursements
  for each row execute function public.inbox_reimbursed();

-- Discord：說明裡被標記也通知（可在通知設定關閉）
update public.notify_settings set events = events || '{"mention": true}'::jsonb where not (events ? 'mention');

create or replace function public.notify_text_mention()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  added uuid[];
  label text;
  title text;
  path text;
begin
  added := public.added_ids(new.mentions, case when tg_op = 'UPDATE' then old.mentions end);
  added := coalesce((select array_agg(x) from unnest(added) x where x is distinct from auth.uid()), '{}');
  if tg_table_name = 'todos' then
    added := public.added_ids(added, new.assignee_ids); -- 被指派的人已經另外通知
    label := '待辦'; title := new.title; path := 'todos?open=' || new.id;
  elsif tg_table_name = 'calendar_events' then
    label := '行程'; title := new.title; path := 'calendar?open=' || new.id;
  else
    added := public.added_ids(added, new.lead_ids);
    label := '活動專案'; title := new.name; path := 'projects/' || new.id;
  end if;
  if cardinality(added) = 0 then return new; end if;
  perform public.discord_send('mention', '💬 你在' || label || '中被提到了',
    public.discord_mentions(added) || ' 被 ' || public.discord_name(auth.uid()) || ' 在「' || title || '」中提到',
    path, 5793266);
  return new;
end $$;
drop trigger if exists notify_todo_mention on public.todos;
create trigger notify_todo_mention after insert or update of description, mentions on public.todos
  for each row execute function public.notify_text_mention();
drop trigger if exists notify_event_mention on public.calendar_events;
create trigger notify_event_mention after insert or update of description, mentions on public.calendar_events
  for each row execute function public.notify_text_mention();
drop trigger if exists notify_project_mention on public.projects;
create trigger notify_project_mention after insert or update of description, mentions on public.projects
  for each row execute function public.notify_text_mention();

-- 所有用過的標籤（給輸入 # 時的建議清單）
create or replace function public.all_tags()
returns table (tag text, uses bigint) language sql stable security invoker set search_path = public as $$
  select t, count(*) from (
    select unnest(tags) t from public.project_posts
    union all select unnest(tags) from public.todos
    union all select unnest(tags) from public.calendar_events
    union all select unnest(tags) from public.projects
  ) s group by t order by count(*) desc, t limit 300
$$;
revoke all on function public.all_tags() from public, anon;
grant execute on function public.all_tags() to authenticated;

-- 90 天前的已讀通知自動清掉
do $$ begin
  perform cron.schedule('nightcastle-clean-notifications', '30 19 * * *',
    $c$delete from public.notifications where read_at is not null and created_at < now() - interval '90 days'$c$);
exception when others then raise notice 'cron 排程略過：%', sqlerrm;
end $$;

-- 即時同步（鈴鐺即時跳數字）
do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
