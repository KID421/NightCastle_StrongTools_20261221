-- 0081：活動邀請名單、活躍成員排行
-- 需先執行 0027、0035、0036、0038、0057。可以重複執行
-- 邀請名單執行完就能用；Discord 的發言次數要再重新部署 Edge Function「discord-sync」才會開始統計
--
-- 發言統計只存「誰、哪一天、幾則」，不存訊息內容、不存在哪個頻道說的，超過 30 天自動刪除。排行只有管理員看得到。

-- ===== 邀請名單（夥伴都能管理） =====
create table if not exists public.project_invites (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,        -- 加入順序
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 64),
  discord_id text check (discord_id ~ '^\d{5,25}$'),
  avatar_url text,
  status text not null default 'todo' check (status in ('todo', 'sent', 'joined', 'declined')),
  sent_at timestamptz,
  sent_by uuid references public.profiles (id) on delete set null,
  todo_id uuid references public.todos (id) on delete set null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
-- 同一場活動，同一個人只會有一筆
create unique index if not exists project_invites_discord_key on public.project_invites (project_id, discord_id) where discord_id is not null;
create unique index if not exists project_invites_name_key on public.project_invites (project_id, lower(btrim(name))) where discord_id is null;
create index if not exists project_invites_todo_idx on public.project_invites (todo_id) where todo_id is not null;

alter table public.project_invites enable row level security;
revoke all on public.project_invites from anon, authenticated;
grant select, delete on public.project_invites to authenticated;
grant update (status) on public.project_invites to authenticated; -- 新增走 add_invites()，其他欄位由資料庫填
drop policy if exists "members read invites" on public.project_invites;
drop policy if exists "members update invites" on public.project_invites;
drop policy if exists "members delete invites" on public.project_invites;
create policy "members read invites" on public.project_invites for select using (public.is_member());
create policy "members update invites" on public.project_invites for update using (public.is_member()) with check (public.is_member());
create policy "members delete invites" on public.project_invites for delete using (public.is_member());

-- 每場活動自己的邀請訊息；空白＝用預設文字
alter table public.projects add column if not exists invite_message text check (char_length(invite_message) <= 2000);

-- 這個人有沒有報名這場活動：joined 已報名、paying 待付款或待確認收款、waitlist 候補、cancelled 取消或退款
create or replace function public.invite_reg_status(p_project uuid, p_discord text, p_name text)
returns text language sql stable security definer set search_path = public as $$
  select x.st from (
    select case when r.status in ('paid', 'free') then 'joined'
                when public.reg_holding(r) then 'paying'
                when r.status = 'waitlist' then 'waitlist'
                when r.status in ('cancelled', 'refunded') then 'cancelled' end as st
    from public.registrations r left join public.profiles p on p.id = r.user_id
    where r.project_id = p_project
      and (p.discord_id = p_discord
           -- 其中一邊沒有 Discord 帳號時才比對名稱
           or ((p_discord is null or p.discord_id is null)
               and lower(btrim(p_name)) in (lower(btrim(r.name)), lower(btrim(r.discord)))))
  ) x where x.st is not null
  order by array_position(array['joined', 'paying', 'waitlist', 'cancelled'], x.st) limit 1
$$;
revoke all on function public.invite_reg_status(uuid, text, text) from public, anon, authenticated;

-- 發送的人與時間由資料庫記，網頁不能自己填
create or replace function public.stamp_invite()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'todo' then
    new.sent_at := null; new.sent_by := null;
  elsif new.status = 'sent' and old.status = 'todo' then
    new.sent_at := now(); new.sent_by := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists stamp_invite on public.project_invites;
create trigger stamp_invite before update of status on public.project_invites
  for each row when (new.status is distinct from old.status) execute function public.stamp_invite();

-- 待辦跟著名單走：開始發送＝進行中，全部發完＝已完成
create or replace function public.sync_invite_todo()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  left_over integer;
  total integer;
begin
  if old.todo_id is null then return null; end if;
  select count(*), count(*) filter (where i.status = 'todo'
      and coalesce(public.invite_reg_status(i.project_id, i.discord_id, i.name), 'cancelled') = 'cancelled')
    into total, left_over
  from public.project_invites i where i.todo_id = old.todo_id;
  if total = 0 then return null; end if;
  if left_over = 0 then
    update public.todos set status = 'done' where id = old.todo_id and status <> 'done';
  elsif tg_op = 'UPDATE' and new.status = 'todo' then
    update public.todos set status = 'doing' where id = old.todo_id and status = 'done';
  elsif tg_op = 'UPDATE' then
    update public.todos set status = 'doing' where id = old.todo_id and status = 'todo';
  end if;
  return null;
end $$;
drop trigger if exists sync_invite_todo on public.project_invites;
create trigger sync_invite_todo after update of status or delete on public.project_invites
  for each row execute function public.sync_invite_todo();
revoke all on function public.stamp_invite(), public.sync_invite_todo() from public, anon, authenticated;

-- 加入名單。p_people＝[{name, discord_id?}]；已經在名單上的略過，不會重複
create or replace function public.add_invites(p_project uuid, p_people jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  x record;
  v_name text;
  v_id text;
  v_avatar text;
  added integer := 0;
  skipped integer := 0;
begin
  if not coalesce(public.is_member(), false) then raise exception '只有夥伴可以管理邀請名單' using errcode = '42501'; end if;
  if not exists (select 1 from public.projects where id = p_project) then raise exception '找不到這個活動'; end if;
  if jsonb_typeof(p_people) is distinct from 'array' or jsonb_array_length(p_people) > 300 then
    raise exception '一次最多加入 300 位';
  end if;
  -- 兩個人同時加名單時排隊，才比對得到對方剛加的
  perform pg_advisory_xact_lock(hashtext('invites:' || p_project::text));
  for x in select e.value ->> 'name' as name, nullif(e.value ->> 'discord_id', '') as discord_id
           from jsonb_array_elements(p_people) with ordinality e(value, n) order by e.n loop
    v_name := left(btrim(coalesce(x.name, '')), 64);
    v_id := x.discord_id;
    if v_name = '' then continue; end if;
    -- 手動輸入的名字剛好是平台上唯一的一位成員，就對上他的 Discord
    if v_id is null then
      select min(p.discord_id) into v_id from public.profiles p
      where lower(btrim(p.display_name)) = lower(v_name) and p.discord_id is not null having count(*) = 1;
    end if;
    if exists (select 1 from public.project_invites i where i.project_id = p_project
               and (i.discord_id = v_id or (v_id is null and lower(btrim(i.name)) = lower(v_name)))) then
      skipped := skipped + 1;
      continue;
    end if;
    select coalesce((select d.avatar_url from public.discord_people d where d.discord_id = v_id),
                    (select p.avatar_url from public.profiles p where p.discord_id = v_id limit 1)) into v_avatar;
    if v_id is not null then
      -- 之前只用名字加過的同一個人：補上 Discord，保留原本的發送紀錄
      update public.project_invites set discord_id = v_id, avatar_url = v_avatar
      where project_id = p_project and discord_id is null and lower(btrim(name)) = lower(v_name);
      if found then skipped := skipped + 1; continue; end if;
    end if;
    insert into public.project_invites (project_id, name, discord_id, avatar_url) values (p_project, v_name, v_id, v_avatar);
    added := added + 1;
  end loop;
  return jsonb_build_object('added', added, 'skipped', skipped);
end $$;

-- 名單與報名狀態；p_todo 有值時只列那張待辦的人
create or replace function public.invite_list(p_project uuid default null, p_todo uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.is_member(), false) then raise exception '只有夥伴可以看邀請名單' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', i.id, 'project_id', i.project_id, 'name', i.name, 'discord_id', i.discord_id,
      'avatar_url', i.avatar_url, 'status', i.status, 'sent_at', i.sent_at, 'sent_by', i.sent_by,
      'todo_id', i.todo_id, 'reg', public.invite_reg_status(i.project_id, i.discord_id, i.name)) order by i.seq)
    from public.project_invites i
    where (p_project is not null or p_todo is not null)
      and (p_project is null or i.project_id = p_project) and (p_todo is null or i.todo_id = p_todo)
  ), '[]'::jsonb);
end $$;

-- 放進待辦：有選負責人就平均分給每個人一張；已經在待辦裡、已發送、已報名的略過
create or replace function public.assign_invites(p_project uuid, p_ids uuid[], p_assignees uuid[] default '{}', p_due date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  ids uuid[];
  who uuid[];
  part uuid[];
  n integer;
  t uuid;
  made integer := 0;
  v_name text;
begin
  if not coalesce(public.is_member(), false) then raise exception '只有夥伴可以管理邀請名單' using errcode = '42501'; end if;
  select name into v_name from public.projects where id = p_project;
  if v_name is null then raise exception '找不到這個活動'; end if;
  perform pg_advisory_xact_lock(hashtext('invites:' || p_project::text));
  select coalesce(array_agg(i.id order by i.seq), '{}') into ids from public.project_invites i
  where i.project_id = p_project and i.id = any (p_ids) and i.todo_id is null and i.status = 'todo'
    and coalesce(public.invite_reg_status(i.project_id, i.discord_id, i.name), 'cancelled') = 'cancelled';
  select coalesce(array_agg(a.id order by a.o), '{}') into who
  from unnest(coalesce(p_assignees, '{}')) with ordinality a(id, o)
  join public.profiles p on p.id = a.id and p.role::text in ('member', 'admin');
  n := greatest(1, least(cardinality(who), cardinality(ids)));
  if cardinality(ids) > 0 then
    for k in 1..n loop
      select array_agg(u.id) into part from unnest(ids) with ordinality u(id, o) where (u.o - 1) % n = k - 1;
      insert into public.todos (title, description, status, position, project_id, due_date, assignee_ids)
      values (left('發送邀請：' || v_name, 200), '打開這張待辦可以看到要邀請的人，複製訊息後會自動標記已發送。全部發完，這張待辦會自動完成。',
        'todo', coalesce((select min(position) - 1 from public.todos where status = 'todo'), 0), p_project, p_due,
        case when cardinality(who) > 0 then array[who[k]] else '{}' end)
      returning id into t;
      update public.project_invites set todo_id = t where id = any (part);
      made := made + 1;
    end loop;
  end if;
  return jsonb_build_object('people', cardinality(ids), 'todos', made);
end $$;

revoke all on function public.add_invites(uuid, jsonb), public.invite_list(uuid, uuid),
  public.assign_invites(uuid, uuid[], uuid[], date) from public, anon;
grant execute on function public.add_invites(uuid, jsonb), public.invite_list(uuid, uuid),
  public.assign_invites(uuid, uuid[], uuid[], date) to authenticated;

drop trigger if exists zz_activity_project_invites on public.project_invites;
create trigger zz_activity_project_invites after insert or update or delete on public.project_invites
  for each row execute function public.write_activity_log('only', 'project_id,name,status', '');

do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'project_invites') then
    alter publication supabase_realtime add table public.project_invites;
  end if;
exception when undefined_object then null;
end $$;

-- ===== 發言次數（由機器人寫入，網頁讀不到這幾張表） =====
alter table public.discord_sync add column if not exists activity_enabled boolean not null default true;

create table if not exists public.discord_activity (
  discord_id text not null,
  day date not null,
  messages integer not null,
  primary key (discord_id, day)
);
create table if not exists public.discord_activity_channels ( -- 每個頻道數到哪一則；0＝只有統計進度
  channel_id text primary key,
  last_id text not null
);
create table if not exists public.discord_people ( -- 只有排行前面的人才會查名稱
  discord_id text primary key,
  name text,
  avatar_url text,
  left_guild boolean not null default false,
  excluded boolean not null default false,        -- 不統計這個人
  checked_at timestamptz
);
create table if not exists public.discord_activity_state (
  id boolean primary key default true check (id),
  run_at timestamptz,
  done boolean not null default false,
  channels integer not null default 0,            -- 有統計的公開頻道
  skipped integer not null default 0,             -- 沒統計的（非公開、限制級、機器人看不到）
  remaining integer not null default 0,           -- 還沒讀完的頻道
  error text
);
insert into public.discord_activity_state (id) values (true) on conflict do nothing;
do $$ declare t text; begin
  foreach t in array array['discord_activity', 'discord_activity_channels', 'discord_people', 'discord_activity_state'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
grant select on public.discord_activity_channels to service_role;
grant select, update on public.discord_activity_state to service_role;

-- 存一批次數並把進度往前推。p_from 對不上＝另一次統計已經數過，整批不算
create or replace function public.discord_activity_commit(p_channel text, p_from text, p_to text, p_counts jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare cur text;
begin
  -- 和「停用並刪除」排隊；停用後還在跑的統計不能再寫入
  perform 1 from public.discord_sync where id and activity_enabled for share;
  if not found then return false; end if;
  insert into public.discord_activity_channels values (p_channel, '0') on conflict do nothing;
  select last_id into cur from public.discord_activity_channels where channel_id = p_channel for update;
  if cur <> coalesce(p_from, '0') then return false; end if;
  update public.discord_activity_channels set last_id = p_to where channel_id = p_channel;
  insert into public.discord_activity as a (discord_id, day, messages)
  select c.id, c.day, sum(c.n) from jsonb_to_recordset(p_counts) as c(id text, day date, n integer)
  where not exists (select 1 from public.discord_people p where p.discord_id = c.id and p.excluded)
  group by c.id, c.day order by c.id, c.day
  on conflict (discord_id, day) do update set messages = a.messages + excluded.messages;
  return true;
end $$;

-- 互動分數的 Discord 部分：每天最多算 30 則，避免一天洗版就衝到前面
create or replace function public.discord_activity_totals()
returns table (discord_id text, messages bigint, active_days bigint, capped bigint, last_day date)
language sql stable security definer set search_path = public as $$
  select a.discord_id, sum(a.messages), count(*), sum(least(a.messages, 30)), max(a.day)
  from public.discord_activity a
  where a.day > (now() at time zone 'Asia/Taipei')::date - 30
  group by a.discord_id
$$;

-- 前 150 名裡一天內沒查過名稱的
create or replace function public.discord_activity_unnamed()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(t.discord_id order by t.capped desc), '{}') from (
    select * from public.discord_activity_totals() order by capped desc, discord_id limit 150) t
  left join public.discord_people p using (discord_id)
  where p.checked_at is null or p.checked_at < now() - interval '20 hours'
$$;

create or replace function public.discord_activity_name(p_id text, p_name text, p_avatar text, p_left boolean)
returns void language sql security definer set search_path = public as $$
  insert into public.discord_people as d (discord_id, name, avatar_url, left_guild, checked_at)
  values (p_id, left(p_name, 64), p_avatar, p_left, now())
  on conflict (discord_id) do update set name = coalesce(excluded.name, d.name), avatar_url = excluded.avatar_url,
    left_guild = excluded.left_guild, checked_at = now() where not d.excluded
$$;

revoke all on function public.discord_activity_commit(text, text, text, jsonb), public.discord_activity_totals(),
  public.discord_activity_unnamed(), public.discord_activity_name(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.discord_activity_commit(text, text, text, jsonb),
  public.discord_activity_unnamed(), public.discord_activity_name(text, text, text, boolean) to service_role;

-- ===== 活躍成員排行（只有管理員） =====
-- 分數＝30 天內每天的發言（一天最多 30）＋近 180 天每場報名 10 分、實際到場再加 10 分
create or replace function public.engagement_ranking(p_project uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception '只有管理員可以看' using errcode = '42501'; end if;
  return jsonb_build_object(
    'enabled', (select activity_enabled from public.discord_sync where id),
    'state', (select to_jsonb(s) - 'id' from public.discord_activity_state s where s.id),
    'excluded', coalesce((select jsonb_agg(jsonb_build_object('discord_id', discord_id, 'name', coalesce(name, discord_id)) order by name)
                          from public.discord_people where excluded), '[]'::jsonb),
    'people', coalesce((
      with regs as (
        select p.discord_id, count(distinct r.project_id) as events,
               count(distinct r.project_id) filter (where r.checked_in_at is not null) as checkins
        from public.registrations r join public.profiles p on p.id = r.user_id
        where r.status in ('paid', 'free') and r.created_at > now() - interval '180 days' and p.discord_id is not null
        group by p.discord_id
      ), ranked as (
        select discord_id, coalesce(d.name, m.display_name) as name, coalesce(d.avatar_url, m.avatar_url) as avatar_url, m.role,
          coalesce(t.messages, 0) as messages, coalesce(t.active_days, 0) as active_days, t.last_day,
          coalesce(g.events, 0) as events, coalesce(g.checkins, 0) as checkins,
          coalesce(t.capped, 0) + 10 * coalesce(g.events, 0) + 10 * coalesce(g.checkins, 0) as score
        from public.discord_activity_totals() t full join regs g using (discord_id)
        left join public.discord_people d using (discord_id)
        left join lateral (select x.display_name, x.avatar_url, x.role::text as role from public.profiles x
                           where x.discord_id = coalesce(t.discord_id, g.discord_id) limit 1) m on true
        where not coalesce(d.excluded or d.left_guild, false) and coalesce(d.name, m.display_name) is not null
        order by score desc, active_days desc, discord_id limit 200
      )
      select jsonb_agg(to_jsonb(k) || jsonb_build_object(
          'invite', (select i.status from public.project_invites i where i.project_id = p_project and i.discord_id = k.discord_id),
          'reg', case when p_project is not null then public.invite_reg_status(p_project, k.discord_id, k.name) end)
        order by k.score desc, k.active_days desc, k.discord_id)
      from ranked k), '[]'::jsonb));
end $$;

-- 不統計某個人：刪掉他的次數，之後也不再算；只留 ID 和名稱用來排除
create or replace function public.engagement_exclude(p_discord text, p_excluded boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception '只有管理員可以操作' using errcode = '42501'; end if;
  if p_discord !~ '^\d{5,25}$' then raise exception 'Discord ID 不正確'; end if;
  insert into public.discord_people as d (discord_id, name, excluded)
  values (p_discord, (select display_name from public.profiles where discord_id = p_discord limit 1), p_excluded)
  on conflict (discord_id) do update set excluded = p_excluded, avatar_url = null, checked_at = null;
  if p_excluded then delete from public.discord_activity where discord_id = p_discord; end if;
end $$;

-- 開關統計；關閉時刪掉所有次數與名稱（不統計的名單會留著）
create or replace function public.engagement_enable(p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception '只有管理員可以操作' using errcode = '42501'; end if;
  update public.discord_sync set activity_enabled = p_enabled where id;
  if not p_enabled then
    delete from public.discord_activity where true;
    delete from public.discord_activity_channels where true;
    delete from public.discord_people where not excluded;
    update public.discord_activity_state set run_at = null, done = false, channels = 0, skipped = 0, remaining = 0, error = null where id;
  end if;
end $$;

revoke all on function public.engagement_ranking(uuid), public.engagement_exclude(text, boolean),
  public.engagement_enable(boolean) from public, anon;
grant execute on function public.engagement_ranking(uuid), public.engagement_exclude(text, boolean),
  public.engagement_enable(boolean) to authenticated;

-- 每天刪掉超過 30 天的次數，以及已經沒有次數的人名（就算同步關閉也會刪）
create or replace function public.discord_activity_cleanup()
returns void language sql security definer set search_path = public as $$
  delete from public.discord_activity where day <= (now() at time zone 'Asia/Taipei')::date - 30;
  delete from public.discord_people p where not p.excluded
    and not exists (select 1 from public.discord_activity a where a.discord_id = p.discord_id);
$$;
revoke all on function public.discord_activity_cleanup() from public, anon, authenticated;
do $$ begin
  perform cron.schedule('nightcastle-activity-cleanup', '30 18 * * *', 'select public.discord_activity_cleanup()');
exception when others then raise notice 'cron 排程略過：%', sqlerrm;
end $$;
