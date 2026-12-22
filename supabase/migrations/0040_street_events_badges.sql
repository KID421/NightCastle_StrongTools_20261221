-- 0040：夜城街道限時活動（全街變裝、合力烤巨大香腸）與成就徽章
-- 需要先執行過 0025、0033。0018（Game Jam）與 0027（編輯紀錄）已執行過的話會一起串接。可以重複執行

-- ---------- 限時活動 ----------
create table if not exists public.street_events (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 20),
  costume text not null default 'none' check (costume in ('none', 'party', 'santa', 'sausage')),
  goal integer not null default 0 check (goal between 0 and 100000), -- 巨大香腸要翻幾下才烤好，0＝沒有烤香腸
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '7 days')
);
create index if not exists street_events_ends_idx on public.street_events (ends_at);

alter table public.street_events enable row level security;
grant select, insert, update, delete on public.street_events to authenticated;
drop policy if exists "community read street events" on public.street_events;
create policy "community read street events" on public.street_events for select to authenticated
  using ((select public.is_community()));
drop policy if exists "admins manage street events" on public.street_events;
create policy "admins manage street events" on public.street_events for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- 誰來過、翻了幾下。只能透過 street_event_sync() 寫入
create table if not exists public.street_event_people (
  event_id uuid not null references public.street_events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  turns integer not null default 0 check (turns >= 0),
  turned_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index if not exists street_event_people_user_idx on public.street_event_people (user_id);
alter table public.street_event_people enable row level security;
revoke all on public.street_event_people from anon, authenticated;
grant select on public.street_event_people to authenticated;
drop policy if exists "read own street event turns" on public.street_event_people;
create policy "read own street event turns" on public.street_event_people for select to authenticated
  using (user_id = (select auth.uid()));

-- 在街上時定期呼叫：記錄參加、回報翻了幾下，傳回進行中的活動與下一場
create or replace function public.street_event_sync(p_event uuid default null, p_turns integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  t timestamptz := clock_timestamp();
  e public.street_events;
  total bigint := 0;
  mine integer := 0;
  live jsonb;
begin
  if uid is null or not public.is_community() then
    raise exception '沒有權限' using errcode = '42501';
  end if;

  -- 同時有兩場時，以比較晚開始的為準
  select * into e from public.street_events s
  where s.starts_at <= t and s.ends_at > t
  order by s.starts_at desc, s.created_at desc limit 1;

  if e.id is not null then
    insert into public.street_event_people (event_id, user_id) values (e.id, uid) on conflict do nothing;
    if e.goal > 0 then
      select coalesce(sum(p.turns), 0) into total from public.street_event_people p where p.event_id = e.id;
      if p_event = e.id and p_turns > 0 and total < e.goal then
        -- 每人每秒最多 2 下，一次最多補 60 下
        update public.street_event_people p
        set turns = p.turns + least(p_turns, 60, floor(extract(epoch from t - p.turned_at) * 2)::integer + 2),
            turned_at = t
        where p.event_id = e.id and p.user_id = uid and p.turned_at < t;
        select coalesce(sum(p.turns), 0) into total from public.street_event_people p where p.event_id = e.id;
      end if;
      select p.turns into mine from public.street_event_people p where p.event_id = e.id and p.user_id = uid;
    end if;
    live := jsonb_build_object('id', e.id, 'name', e.name, 'costume', e.costume, 'goal', e.goal,
      'total', least(total, e.goal), 'mine', mine, 'left_ms', floor(extract(epoch from e.ends_at - t) * 1000));
  end if;

  return jsonb_build_object('live', live, 'next', (
    select jsonb_build_object('name', s.name, 'starts_at', s.starts_at,
      'wait_ms', floor(extract(epoch from s.starts_at - t) * 1000))
    from public.street_events s where s.starts_at > t order by s.starts_at limit 1
  ));
end $$;
revoke all on function public.street_event_sync(uuid, integer) from public, anon;
grant execute on function public.street_event_sync(uuid, integer) to authenticated;

-- 後台看參加人數與進度
create or replace function public.street_event_counts()
returns table (event_id uuid, people bigint, turns bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.is_admin(), false) then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  return query select p.event_id, count(*), sum(p.turns)::bigint from public.street_event_people p group by p.event_id;
end $$;
revoke all on function public.street_event_counts() from public, anon;
grant execute on function public.street_event_counts() to authenticated;

-- ---------- 成就徽章 ----------
-- 達成後就一直保留，之後刪掉問卷或活動也不會收回
create table if not exists public.member_badges (
  user_id uuid not null references public.profiles (id) on delete cascade,
  badge text not null,
  earned_at timestamptz not null default now(),
  primary key (user_id, badge)
);
alter table public.member_badges enable row level security;
revoke all on public.member_badges from anon, authenticated;
grant select on public.member_badges to authenticated;
drop policy if exists "read own badges" on public.member_badges;
create policy "read own badges" on public.member_badges for select to authenticated
  using (user_id = (select auth.uid()));

-- 依照自己的實際紀錄檢查進度，達標的自動發放。名稱與圖示在前端 src/lib/badges.ts
create or replace function public.sync_my_badges()
returns table (badge text, goal integer, progress integer, earned_at timestamptz, fresh boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  v_sausages integer := 0;
  v_hours integer := 0;
  v_polls integer;
  v_surveys integer;
  v_events integer;
  v_roasts integer;
  v_jams integer := 0;
begin
  if uid is null or not public.is_community() then
    raise exception '沒有權限' using errcode = '42501';
  end if;

  select s.sausages, (s.seconds / 3600)::integer into v_sausages, v_hours
  from public.street_stats s where s.user_id = uid;
  select count(*) into v_polls from public.poll_votes v where v.user_id = uid;
  select count(*) into v_surveys from public.survey_respondents r where r.user_id = uid;
  select count(*) into v_events from public.street_event_people p where p.user_id = uid;
  -- 有幫忙翻面、而且最後真的烤好的
  select count(*) into v_roasts
  from public.street_event_people p join public.street_events e on e.id = p.event_id
  where p.user_id = uid and p.turns > 0 and e.goal > 0
    and (select sum(x.turns) from public.street_event_people x where x.event_id = e.id) >= e.goal;
  -- 有交作品，或那場 Game Jam 已經結束
  if to_regclass('public.jam_teams') is not null then
    select count(distinct t.project_id) into v_jams
    from public.jam_teams t join public.projects p on p.id = t.project_id
    where uid = any (t.member_ids) and (t.submitted_at is not null or p.jam_ends_at < now() or p.status = 'done');
  end if;

  return query
  with d (badge, goal, progress, n) as (values
    ('sausage_1', 1, coalesce(v_sausages, 0), 1),
    ('sausage_100', 100, coalesce(v_sausages, 0), 2),
    ('sausage_1000', 1000, coalesce(v_sausages, 0), 3),
    ('street_1h', 1, coalesce(v_hours, 0), 4),
    ('street_10h', 10, coalesce(v_hours, 0), 5),
    ('event_1', 1, v_events, 6),
    ('roast_1', 1, v_roasts, 7),
    ('jam_1', 1, v_jams, 8),
    ('poll_5', 5, v_polls, 9),
    ('survey_3', 3, v_surveys, 10)
  ), added as (
    insert into public.member_badges (user_id, badge)
    select uid, d.badge from d where d.progress >= d.goal
    on conflict do nothing
    returning member_badges.badge, member_badges.earned_at
  )
  select d.badge, d.goal, least(d.progress, d.goal), coalesce(a.earned_at, b.earned_at), a.badge is not null
  from d
  left join added a on a.badge = d.badge
  left join public.member_badges b on b.badge = d.badge and b.user_id = uid
  order by d.n;
end $$;
revoke all on function public.sync_my_badges() from public, anon;
grant execute on function public.sync_my_badges() to authenticated;

-- 編輯紀錄（0027）
do $$
begin
  if to_regprocedure('public.write_activity_log()') is not null then
    drop trigger if exists zz_activity_street_events on public.street_events;
    create trigger zz_activity_street_events after insert or update or delete on public.street_events
      for each row execute function public.write_activity_log('skip', '', '');
  end if;
end $$;
