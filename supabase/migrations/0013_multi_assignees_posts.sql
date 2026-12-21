-- 0013：待辦與活動專案可以有多位負責人、活動日誌（照片＋文章）
-- 原本的 assignee_id／lead_id 保留為「第一位負責人」，由觸發器自動同步，舊功能不受影響。

-- ===== 多位負責人 =====
alter table public.todos add column if not exists assignee_ids uuid[] not null default '{}';
alter table public.projects add column if not exists lead_ids uuid[] not null default '{}';

update public.todos set assignee_ids = array[assignee_id] where assignee_id is not null and assignee_ids = '{}';
update public.projects set lead_ids = array[lead_id] where lead_id is not null and lead_ids = '{}';

create index if not exists todos_assignee_ids_idx on public.todos using gin (assignee_ids);
create index if not exists projects_lead_ids_idx on public.projects using gin (lead_ids);

-- 去掉重複與空值，保留原本順序
create or replace function public.clean_uuid_array(p uuid[])
returns uuid[] language sql immutable as $$
  select coalesce(array_agg(x order by o), '{}')
  from (select x, min(o) as o from unnest(p) with ordinality u(x, o) where x is not null group by x) s
$$;

-- 陣列和單一欄位互相同步：
--   改了陣列 → 第一位成為單一欄位
--   只改了單一欄位（舊版畫面、或成員被刪除時的 set null）→ 換掉陣列中的第一位
create or replace function public.sync_multi_owner()
returns trigger language plpgsql as $$
declare
  ids uuid[];
  one uuid;
  old_ids uuid[];
  old_one uuid;
begin
  if tg_table_name = 'todos' then
    ids := new.assignee_ids; one := new.assignee_id;
    if tg_op = 'UPDATE' then old_ids := old.assignee_ids; old_one := old.assignee_id; end if;
  else
    ids := new.lead_ids; one := new.lead_id;
    if tg_op = 'UPDATE' then old_ids := old.lead_ids; old_one := old.lead_id; end if;
  end if;

  if tg_op = 'INSERT' then
    if coalesce(cardinality(ids), 0) = 0 and one is not null then ids := array[one]; end if;
  elsif ids is distinct from old_ids then
    null; -- 以陣列為準
  elsif one is distinct from old_one then
    ids := array_remove(coalesce(ids, '{}'), old_one);
    if one is not null then ids := array[one] || ids; end if;
  end if;

  ids := public.clean_uuid_array(coalesce(ids, '{}'));
  if tg_table_name = 'todos' then
    new.assignee_ids := ids; new.assignee_id := ids[1];
  else
    new.lead_ids := ids; new.lead_id := ids[1];
  end if;
  return new;
end $$;

drop trigger if exists sync_todo_assignees on public.todos;
create trigger sync_todo_assignees before insert or update on public.todos
  for each row execute function public.sync_multi_owner();
drop trigger if exists sync_project_leads on public.projects;
create trigger sync_project_leads before insert or update on public.projects
  for each row execute function public.sync_multi_owner();

-- 成員被刪除時，從所有陣列中移除
create or replace function public.remove_profile_from_owners()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.todos set assignee_ids = array_remove(assignee_ids, old.id) where old.id = any (assignee_ids);
  update public.projects set lead_ids = array_remove(lead_ids, old.id) where old.id = any (lead_ids);
  return old;
end $$;

drop trigger if exists remove_profile_from_owners on public.profiles;
create trigger remove_profile_from_owners before delete on public.profiles
  for each row execute function public.remove_profile_from_owners();

-- ===== Discord 通知改成提及所有負責人 =====
create or replace function public.discord_mentions(p_ids uuid[])
returns text language sql stable security definer set search_path = public as $$
  select string_agg(public.discord_mention(x), ' ' order by o) from unnest(p_ids) with ordinality u(x, o)
$$;
revoke all on function public.discord_mentions(uuid[]) from public, anon, authenticated;

-- 待辦被指派：只通知「這次新加入」的人，自己加自己不通知
create or replace function public.notify_todo_assigned()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  proj text;
  added uuid[];
begin
  if new.status = 'done' then return new; end if;
  select coalesce(array_agg(x), '{}') into added
  from unnest(new.assignee_ids) x
  where x is distinct from auth.uid()
    and (tg_op = 'INSERT' or not (x = any (old.assignee_ids)));
  if cardinality(added) = 0 then return new; end if;
  select name into proj from public.projects where id = new.project_id;
  perform public.discord_send(
    'todo_assigned',
    '📋 新的待辦指派',
    public.discord_mentions(added) || ' 被 ' || public.discord_name(auth.uid()) || ' 指派了「' || new.title || '」'
      || case when cardinality(new.assignee_ids) > cardinality(added)
           then E'\n一起負責：' || public.discord_mentions(new.assignee_ids) else '' end
      || case when new.due_date is not null then E'\n截止日：' || to_char(new.due_date, 'MM/DD') else '' end
      || case when proj is not null then E'\n活動：' || proj else '' end,
    'todos',
    15381563
  );
  return new;
end $$;

drop trigger if exists notify_todo_assigned on public.todos;
create trigger notify_todo_assigned after insert or update of assignee_ids, assignee_id on public.todos
  for each row execute function public.notify_todo_assigned();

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
      || case when cardinality(new.lead_ids) > 0 then E'\n負責人：' || public.discord_mentions(new.lead_ids) else '' end,
    'projects/' || new.id,
    9141247
  );
  return new;
end $$;

-- 每日提醒：待辦列出所有負責人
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

  select string_agg('• ' || t.title || coalesce(' — ' || public.discord_mentions(t.assignee_ids), '')
           || '（' || to_char(t.due_date, 'MM/DD') || '）', E'\n' order by t.due_date, t.priority desc)
    into part from public.todos t where t.status <> 'done' and t.due_date < today;
  if part is not null then body := body || E'**⚠️ 已逾期**\n' || part || E'\n\n'; end if;

  select string_agg('• ' || t.title || coalesce(' — ' || public.discord_mentions(t.assignee_ids), ''), E'\n' order by t.priority desc)
    into part from public.todos t where t.status <> 'done' and t.due_date = today;
  if part is not null then body := body || E'**今天到期**\n' || part || E'\n\n'; end if;

  select string_agg('• ' || t.title || coalesce(' — ' || public.discord_mentions(t.assignee_ids), ''), E'\n' order by t.priority desc)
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

-- ===== 活動日誌（類似部落格：照片＋文章） =====
create table if not exists public.project_posts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  body text not null default '' check (length(body) <= 20000),
  photos text[] not null default '{}',
  happened_on date not null default ((now() at time zone 'Asia/Taipei')::date),
  author_id uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists project_posts_project_idx on public.project_posts (project_id, happened_on desc, created_at desc);

create or replace function public.touch_project_post()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.author_id := old.author_id; -- 作者不能被改掉
  return new;
end $$;

drop trigger if exists touch_project_post on public.project_posts;
create trigger touch_project_post before update on public.project_posts
  for each row execute function public.touch_project_post();

alter table public.project_posts enable row level security;

drop policy if exists "members read posts" on public.project_posts;
drop policy if exists "members write posts" on public.project_posts;
drop policy if exists "authors edit posts" on public.project_posts;
drop policy if exists "authors delete posts" on public.project_posts;

create policy "members read posts" on public.project_posts for select using (public.is_member());
create policy "members write posts" on public.project_posts for insert
  with check (public.is_member() and author_id = auth.uid());
create policy "authors edit posts" on public.project_posts for update
  using (public.is_member() and (author_id = auth.uid() or public.is_admin()))
  with check (public.is_member());
create policy "authors delete posts" on public.project_posts for delete
  using (public.is_member() and (author_id = auth.uid() or public.is_admin()));

grant select, insert, update, delete on public.project_posts to authenticated;

-- 照片空間：私人 bucket，單檔 8 MB（上傳前會自動壓縮）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-photos', 'project-photos', false, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "project photos read" on storage.objects;
create policy "project photos read" on storage.objects
  for select to authenticated
  using (bucket_id = 'project-photos' and public.is_member());

drop policy if exists "project photos upload" on storage.objects;
create policy "project photos upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'project-photos' and public.is_member());

drop policy if exists "project photos delete" on storage.objects;
create policy "project photos delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'project-photos' and (owner_id = auth.uid()::text or public.is_admin()));

-- 即時同步
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'project_posts'
  ) then
    alter publication supabase_realtime add table public.project_posts;
  end if;
end $$;
