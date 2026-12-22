-- 0032：流量統計（造訪、瀏覽、點擊、登入、停留時間）
-- 只有管理員看得到統計；瀏覽器只能透過 track_visit() 寫入，不能直接讀寫資料表
-- 不記錄 IP、輸入內容、報名票券代碼；未登入的訪客只有隨機編號
-- 需要先執行過 0024。可以重複執行

-- 一次造訪一列（閒置 30 分鐘或跨日就算新的一次）
create table if not exists public.traffic_visits (
  id uuid primary key,
  visitor_id uuid not null, -- 瀏覽器的隨機編號
  user_id uuid references public.profiles (id) on delete set null,
  started_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  views integer not null default 0,
  clicks integer not null default 0,
  seconds integer not null default 0,
  logins smallint not null default 0,
  device text not null default 'desktop',
  source text -- 從哪個網站來（只留網域），空值＝直接開啟
);
create index if not exists traffic_visits_started on public.traffic_visits (started_at);
create index if not exists traffic_visits_user on public.traffic_visits (user_id) where user_id is not null;

-- 每次造訪裡，各頁面的累計
create table if not exists public.traffic_pages (
  visit_id uuid not null references public.traffic_visits (id) on delete cascade,
  path text not null,
  views integer not null default 0,
  clicks integer not null default 0,
  seconds integer not null default 0,
  primary key (visit_id, path)
);

alter table public.traffic_visits enable row level security;
alter table public.traffic_pages enable row level security;
revoke all on public.traffic_visits, public.traffic_pages from anon, authenticated;

-- 瀏覽器回報：每次都送「這次造訪到目前為止的累計」，重送或漏送都不會重複計算
-- p：{ id, visitor, device, source, logins, pages: { "/todos": [瀏覽, 點擊, 秒數] } }
create or replace function public.track_visit(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_visitor uuid := (p ->> 'visitor')::uuid;
  v_uid uuid := auth.uid();
  v_visit public.traffic_visits;
  v_max integer;
begin
  if v_id is null or v_visitor is null or jsonb_typeof(p -> 'pages') is distinct from 'object' then return; end if;
  if v_uid is not null and not exists (select 1 from public.profiles where id = v_uid) then v_uid := null; end if;

  select * into v_visit from public.traffic_visits where id = v_id for update;
  if not found then
    -- 保護免費額度：一天最多 5000 次造訪，超過就不再記錄
    if (select count(*) from public.traffic_visits where started_at > now() - interval '1 day') >= 5000 then return; end if;
    insert into public.traffic_visits (id, visitor_id, user_id, device, source)
    values (
      v_id, v_visitor, v_uid,
      case when p ->> 'device' in ('mobile', 'tablet', 'desktop') then p ->> 'device' else 'desktop' end,
      case when p ->> 'source' ~ '^[a-z0-9.-]{3,80}$' then p ->> 'source' end
    )
    on conflict (id) do nothing;
    select * into v_visit from public.traffic_visits where id = v_id for update;
  end if;
  -- 換人登入會開新的造訪；編號對不上的不收
  if v_visit.visitor_id <> v_visitor or (v_uid is not null and v_visit.user_id <> v_uid) then return; end if;
  -- 停止回報太久的造訪不再更新
  if v_visit.last_at < now() - interval '1 day' then return; end if;

  -- 停留時間不可能超過開始到現在（多留 2 分鐘，因為第一次回報會晚一點）
  v_max := extract(epoch from now() - v_visit.started_at)::integer + 120;

  insert into public.traffic_pages as t (visit_id, path, views, clicks, seconds)
  select v_id, k.path,
         least(greatest((k.n ->> 0)::numeric, 0), 1000)::integer,
         least(greatest((k.n ->> 1)::numeric, 0), 20000)::integer,
         least(greatest((k.n ->> 2)::numeric, 0), v_max)::integer
  from (select key as path, value as n from jsonb_each(p -> 'pages') limit 40) k
  where k.path ~ '^/[a-z/:]{0,40}$' and jsonb_typeof(k.n) = 'array'
  on conflict (visit_id, path) do update
    set views = greatest(t.views, excluded.views),
        clicks = greatest(t.clicks, excluded.clicks),
        seconds = greatest(t.seconds, excluded.seconds);

  -- 一次造訪最多 40 種頁面
  delete from public.traffic_pages where visit_id = v_id and path in (
    select path from public.traffic_pages where visit_id = v_id order by views desc, path offset 40);

  update public.traffic_visits v
  set user_id = coalesce(v.user_id, v_uid),
      last_at = now(),
      logins = case when v_uid is null then v.logins
                    else greatest(v.logins, least(greatest((p ->> 'logins')::numeric, 0), 20)::smallint) end,
      views = s.views, clicks = s.clicks, seconds = least(s.seconds, v_max)
  from (select coalesce(sum(views), 0) views, coalesce(sum(clicks), 0) clicks, coalesce(sum(seconds), 0) seconds
        from public.traffic_pages where visit_id = v_id) s
  where v.id = v_id;
end $$;
revoke all on function public.track_visit(jsonb) from public;
grant execute on function public.track_visit(jsonb) to anon, authenticated;

-- 儀表板資料（只有管理員）。日期以台灣時間計算
-- p_audience：all 所有人／staff 夥伴與管理員／guest 一般成員／visitor 訪客（未登入或待審核）
-- 「前一期」是往前推相同天數、到同一個時間點為止，今天還沒過完也能公平比較
create or replace function public.traffic_report(p_from date, p_to date, p_audience text default 'all')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  tz constant text := 'Asia/Taipei';
  n integer := p_to - p_from + 1;
  cur_start timestamptz := p_from::timestamp at time zone tz;
  cur_end timestamptz := least((p_to + 1)::timestamp at time zone tz, now());
  prev_start timestamptz := (p_from - n)::timestamp at time zone tz;
  prev_end timestamptz := cur_end - make_interval(days => n);
  hourly boolean := n = 1;
  result jsonb;
begin
  if not public.is_admin() then raise exception '只有管理員可以查看流量統計'; end if;
  if n < 1 or n > 366 then raise exception '日期範圍需在 1 到 366 天之間'; end if;

  with tagged as (
    select v.*, coalesce(v.user_id, v.visitor_id) as who,
           case when p.role in ('member', 'admin') then 'staff' when p.role = 'guest' then 'guest' else 'visitor' end as audience
    from public.traffic_visits v left join public.profiles p on p.id = v.user_id
  ),
  base as materialized (
    select t.*,
           t.started_at >= cur_start as cur,
           case when t.started_at >= cur_start then t.started_at else t.started_at + make_interval(days => n) end at time zone tz as local_at
    from tagged t
    where (p_audience = 'all' or t.audience = p_audience)
      and ((t.started_at >= cur_start and t.started_at < cur_end) or (t.started_at >= prev_start and t.started_at < prev_end))
  ),
  -- 每個人第一次出現的時間，用來分辨新訪客與回訪
  firsts as (
    select t.who, min(t.started_at) as first_at from tagged t
    where t.who in (select who from base) group by t.who
  ),
  pages as materialized (
    select g.*, b.cur, b.who from public.traffic_pages g join base b on b.id = g.visit_id
  ),
  slots as (
    select s as slot from generate_series(
      p_from::timestamp,
      case when hourly then p_from::timestamp + interval '23 hours' else p_to::timestamp end,
      case when hourly then interval '1 hour' else interval '1 day' end) s
  ),
  grouped as (
    select cur, date_trunc(case when hourly then 'hour' else 'day' end, local_at) as slot,
           count(distinct b.who) as visitors, count(*) as visits, sum(views) as views, sum(clicks) as clicks,
           sum(logins) as logins, sum(seconds) as seconds,
           count(distinct b.who) filter (where audience = 'staff') as staff,
           count(distinct b.who) filter (where audience = 'guest') as guest,
           count(distinct b.who) filter (where audience = 'visitor') as visitor,
           count(distinct b.who) filter (where date_trunc(case when hourly then 'hour' else 'day' end, f.first_at at time zone tz)
             = date_trunc(case when hourly then 'hour' else 'day' end, b.started_at at time zone tz)) as fresh
    from base b join firsts f on f.who = b.who group by 1, 2
  ),
  totals as (
    select cur, jsonb_build_object(
      'visitors', count(distinct b.who), 'visits', count(*), 'views', coalesce(sum(views), 0),
      'clicks', coalesce(sum(clicks), 0), 'logins', coalesce(sum(logins), 0), 'seconds', coalesce(sum(seconds), 0),
      'fresh', count(distinct b.who) filter (where f.first_at >= case when b.cur then cur_start else prev_start end)) as j
    from base b join firsts f on f.who = b.who group by cur
  )
  select jsonb_build_object(
    'since', (select min(started_at) from public.traffic_visits),
    'bytes', pg_total_relation_size('public.traffic_visits') + pg_total_relation_size('public.traffic_pages'),
    'active_now', (select count(distinct who) from tagged where last_at > now() - interval '3 minutes'
                   and (p_audience = 'all' or audience = p_audience)),
    'hourly', hourly,
    'totals', (select j from totals where cur),
    'prev', (select j from totals where not cur),
    'series', (select jsonb_agg(jsonb_build_object(
        'at', to_char(s.slot, 'YYYY-MM-DD"T"HH24:MI'),
        'future', s.slot > now() at time zone tz,
        'cur', (select to_jsonb(g) - 'cur' - 'slot' from grouped g where g.cur and g.slot = s.slot),
        'prev', (select to_jsonb(g) - 'cur' - 'slot' from grouped g where not g.cur and g.slot = s.slot)) order by s.slot) from slots s),
    'heat', (select coalesce(jsonb_agg(h), '[]') from (
        select extract(isodow from local_at)::integer as dow, extract(hour from local_at)::integer as hour,
               count(*) as visits, sum(clicks) as clicks from base where cur group by 1, 2) h),
    'pages', (select coalesce(jsonb_agg(x order by x.views desc, x.path), '[]') from (
        select path, coalesce(sum(views) filter (where cur), 0) as views, coalesce(sum(views) filter (where not cur), 0) as prev_views,
               coalesce(sum(clicks) filter (where cur), 0) as clicks, coalesce(sum(seconds) filter (where cur), 0) as seconds,
               count(distinct who) filter (where cur) as visitors
        from pages group by path having count(*) filter (where cur) > 0) x),
    'devices', (select coalesce(jsonb_agg(d order by d.visits desc), '[]') from (
        select device as name, count(*) as visits from base where cur group by 1) d),
    'sources', (select coalesce(jsonb_agg(d order by d.visits desc, d.name), '[]') from (
        select source as name, count(*) as visits from base where cur group by 1 order by 2 desc limit 12) d),
    'audiences', (select coalesce(jsonb_agg(d), '[]') from (
        select audience as name, count(distinct who) as visitors, sum(clicks) as clicks, sum(seconds) as seconds
        from base where cur group by 1) d),
    'people', (select coalesce(jsonb_agg(m order by m.seconds desc), '[]') from (
        select user_id, count(*) as visits, sum(views) as views, sum(clicks) as clicks, sum(logins) as logins,
               sum(seconds) as seconds, max(last_at) as last_at
        from base where cur and user_id is not null group by 1 order by sum(seconds) desc limit 300) m)
  ) into result;
  return result;
end $$;
revoke all on function public.traffic_report(date, date, text) from public, anon;
grant execute on function public.traffic_report(date, date, text) to authenticated;

-- 只保留一年，每天台灣時間凌晨 4 點清理
do $$
begin
  perform cron.schedule('nightcastle-clean-traffic', '0 20 * * *',
    $c$delete from public.traffic_visits where started_at < now() - interval '366 days'$c$);
exception when others then raise notice 'cron 排程略過：%', sqlerrm;
end $$;
