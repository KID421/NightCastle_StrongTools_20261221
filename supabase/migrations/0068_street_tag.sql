-- 0068：夜城街道鬼抓人
-- 需要先執行過 0029、0060。可以重複執行。
--
-- 管理員開局 → 想玩的人按加入 → 管理員指派一隻鬼（或隨機）→ 躲藏 20 秒 → 開始抓。
-- 被抓到的人也變成鬼；時間內全部抓到是鬼贏，否則沒被抓到的人贏。
-- 誰是鬼、誰被抓都由資料庫決定，再用聊天的頻道（只收不送）通知街上的人，前端不能自己改。

create table if not exists public.street_tag_games (
  id uuid primary key default gen_random_uuid(),
  minutes integer not null default 5 check (minutes between 1 and 15),
  opened_by uuid references public.profiles (id) on delete set null,
  opened_at timestamptz not null default now(),
  hide_until timestamptz, -- 空白＝還在等人加入
  ends_at timestamptz,
  over_at timestamptz,
  result text check (result in ('oni', 'human', 'stopped'))
);
-- 同時只有一局
create unique index if not exists street_tag_one_game on public.street_tag_games ((true)) where over_at is null;

create table if not exists public.street_tag_players (
  game_id uuid not null references public.street_tag_games (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  oni boolean not null default false,
  caught_at timestamptz, -- 空白的鬼＝一開始就是鬼
  caught_by uuid references public.profiles (id) on delete set null,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now(), -- 太久沒回報＝離開了
  primary key (game_id, user_id)
);

-- 只能透過下面的函式讀寫
alter table public.street_tag_games enable row level security;
alter table public.street_tag_players enable row level security;
revoke all on public.street_tag_games, public.street_tag_players from anon, authenticated;

-- 某一局現在的樣子
create or replace function public.street_tag_view(p_game uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', g.id, 'minutes', g.minutes, 'result', g.result,
    'phase', case when g.over_at is not null then 'over' when g.hide_until is null then 'lobby'
                  when clock_timestamp() < g.hide_until then 'hide' else 'run' end,
    -- 距離躲藏結束、整局結束還有幾毫秒
    'hide_ms', greatest(0, ceil(extract(epoch from g.hide_until - clock_timestamp()) * 1000)),
    'left_ms', greatest(0, ceil(extract(epoch from g.ends_at - clock_timestamp()) * 1000)),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.user_id, 'name', coalesce(f.display_name, '未命名'), 'oni', p.oni,
        'first', p.oni and p.caught_at is null) order by p.joined_at, p.user_id)
      from public.street_tag_players p join public.profiles f on f.id = p.user_id where p.game_id = g.id), '[]'::jsonb))
  from public.street_tag_games g where g.id = p_game
$$;
revoke all on function public.street_tag_view(uuid) from public, anon, authenticated;

create or replace function public.street_tag_tell(p_game uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := public.street_tag_view(p_game);
begin
  perform realtime.send(v, 'tag', 'nc-street-chat', true);
  return v;
end $$;
revoke all on function public.street_tag_tell(uuid) from public, anon, authenticated;

-- 拿到目前這一局並鎖住：清掉離開的人，該結束就結束。沒有進行中的局時回傳 null
create or replace function public.street_tag_current()
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  g public.street_tag_games;
  t timestamptz;
  n integer;
  oni integer;
  gone integer;
begin
  select * into g from public.street_tag_games x where x.over_at is null for update;
  if g.id is null then return null; end if;
  t := clock_timestamp();
  -- 開了很久都沒開始的局自動取消
  if g.hide_until is null and g.opened_at < t - interval '30 minutes' then
    update public.street_tag_games x set over_at = t, result = 'stopped' where x.id = g.id;
    return null;
  end if;
  -- 時間到了：先算輸贏，這之後離開的人不影響結果
  if g.ends_at <= t then
    update public.street_tag_games x set over_at = g.ends_at,
      result = case when exists (select 1 from public.street_tag_players p where p.game_id = g.id and not p.oni) then 'human' else 'oni' end
    where x.id = g.id;
    perform public.street_tag_tell(g.id);
    return null;
  end if;
  delete from public.street_tag_players p where p.game_id = g.id and p.seen_at < t - interval '50 seconds';
  get diagnostics gone = row_count;
  if g.hide_until is not null then
    select count(*), count(*) filter (where p.oni) into n, oni from public.street_tag_players p where p.game_id = g.id;
    if n < 2 or oni = n then
      update public.street_tag_games x set over_at = t, result = case when n >= 2 then 'oni' else 'stopped' end where x.id = g.id;
      perform public.street_tag_tell(g.id);
      return null;
    end if;
    if oni = 0 then
      -- 鬼都離開了，隨機補一隻
      update public.street_tag_players p set oni = true
      where p.game_id = g.id and p.user_id = (select q.user_id from public.street_tag_players q where q.game_id = g.id order by random() limit 1);
      gone := 1;
    end if;
  end if;
  if gone > 0 then perform public.street_tag_tell(g.id); end if;
  return g.id;
end $$;
revoke all on function public.street_tag_current() from public, anon, authenticated;

-- 進街道時、參加的人每 15 秒呼叫：回報還在，並拿到最新狀態
create or replace function public.street_tag_sync()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  if auth.uid() is null or not coalesce(public.is_community(), false) then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  update public.street_tag_players p set seen_at = clock_timestamp()
  from public.street_tag_games g where g.id = p.game_id and g.over_at is null and p.user_id = auth.uid();
  gid := public.street_tag_current();
  if gid is null then
    -- 剛結束的那一局還看得到結果
    select g.id into gid from public.street_tag_games g
    where g.over_at > clock_timestamp() - interval '30 seconds' and g.hide_until is not null
    order by g.over_at desc limit 1;
  end if;
  return public.street_tag_view(gid);
end $$;

create or replace function public.street_tag_open(p_minutes integer default 5)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception '只有管理員可以開局' using errcode = '42501';
  end if;
  if p_minutes is null or p_minutes not between 1 and 15 then raise exception '一局要在 1 到 15 分鐘之間'; end if;
  if public.street_tag_current() is not null then raise exception '已經有一局正在進行'; end if;
  delete from public.street_tag_games g where g.over_at < now() - interval '1 day';
  begin
    insert into public.street_tag_games (minutes, opened_by) values (p_minutes, auth.uid()) returning id into gid;
  exception when unique_violation then
    raise exception '已經有一局正在進行';
  end;
  insert into public.street_tag_players (game_id, user_id) values (gid, auth.uid());
  return public.street_tag_tell(gid);
end $$;

-- 加入或離開。開始之後不能再加入，離開隨時可以
create or replace function public.street_tag_join(p_join boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  if auth.uid() is null or not coalesce(public.is_community(), false) then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  gid := public.street_tag_current();
  if gid is null then
    if p_join then raise exception '這一局已經結束了'; end if;
    return null;
  end if;
  if p_join then
    if exists (select 1 from public.street_tag_games g where g.id = gid and g.hide_until is not null) then
      raise exception '已經開始了，等下一局吧';
    end if;
    if (select count(*) from public.street_tag_players p where p.game_id = gid) >= 40 then raise exception '一局最多 40 人'; end if;
    insert into public.street_tag_players (game_id, user_id) values (gid, auth.uid()) on conflict do nothing;
  else
    delete from public.street_tag_players p where p.game_id = gid and p.user_id = auth.uid();
    if not found then return public.street_tag_view(gid); end if;
    -- 人數不夠或沒有鬼了，由這裡處理
    if public.street_tag_current() is null then return public.street_tag_view(gid); end if;
  end if;
  return public.street_tag_tell(gid);
end $$;

-- 開始：p_oni 空白＝隨機
create or replace function public.street_tag_start(p_oni uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  gid uuid;
  who uuid := p_oni;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception '只有管理員可以開始' using errcode = '42501';
  end if;
  gid := public.street_tag_current();
  if gid is null then raise exception '這一局已經結束了'; end if;
  if exists (select 1 from public.street_tag_games g where g.id = gid and g.hide_until is not null) then raise exception '已經開始了'; end if;
  if (select count(*) from public.street_tag_players p where p.game_id = gid) < 2 then raise exception '至少要 2 個人才能開始'; end if;
  if who is null then
    select p.user_id into who from public.street_tag_players p where p.game_id = gid order by random() limit 1;
  end if;
  update public.street_tag_players p set oni = true where p.game_id = gid and p.user_id = who;
  if not found then raise exception '選的人沒有加入，或已經離開了'; end if;
  update public.street_tag_games g
  set hide_until = clock_timestamp() + interval '20 seconds',
      ends_at = clock_timestamp() + interval '20 seconds' + make_interval(mins => g.minutes)
  where g.id = gid;
  return public.street_tag_tell(gid);
end $$;

-- 鬼碰到人。抓得到的距離由前端判斷，資料庫確認身分與時間
create or replace function public.street_tag_catch(p_target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  gid := public.street_tag_current();
  if gid is null then return null; end if;
  if not exists (
    select 1 from public.street_tag_games g join public.street_tag_players p on p.game_id = g.id
    where g.id = gid and p.user_id = auth.uid() and p.oni and g.hide_until <= clock_timestamp()
      -- 剛被抓到的人要等 2 秒才能抓別人；同一隻鬼 1 秒最多抓一個
      and (p.caught_at is null or p.caught_at < clock_timestamp() - interval '2 seconds')
      and not exists (select 1 from public.street_tag_players q
        where q.game_id = gid and q.caught_by = auth.uid() and q.caught_at > clock_timestamp() - interval '1 second')
  ) then return public.street_tag_view(gid); end if;
  update public.street_tag_players p set oni = true, caught_at = clock_timestamp(), caught_by = auth.uid()
  where p.game_id = gid and p.user_id = p_target and not p.oni;
  if not found then return public.street_tag_view(gid); end if;
  -- 全部抓到就結束（裡面會通知大家）
  if public.street_tag_current() is null then return public.street_tag_view(gid); end if;
  return public.street_tag_tell(gid);
end $$;

create or replace function public.street_tag_stop()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  if not coalesce(public.is_admin(), false) then
    raise exception '只有管理員可以取消' using errcode = '42501';
  end if;
  gid := public.street_tag_current();
  if gid is null then return null; end if;
  update public.street_tag_games g set over_at = clock_timestamp(), result = 'stopped' where g.id = gid;
  return public.street_tag_tell(gid);
end $$;

revoke all on function public.street_tag_sync(), public.street_tag_open(integer), public.street_tag_join(boolean),
  public.street_tag_start(uuid), public.street_tag_catch(uuid), public.street_tag_stop() from public, anon;
grant execute on function public.street_tag_sync(), public.street_tag_open(integer), public.street_tag_join(boolean),
  public.street_tag_start(uuid), public.street_tag_catch(uuid), public.street_tag_stop() to authenticated;
