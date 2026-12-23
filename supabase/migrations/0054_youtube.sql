-- 0054：官網首頁的 YouTube 熱門影片，並補上夜城的社群連結
-- 請先執行 0019。可以重複執行，不需要重新部署 Edge Function
--
-- 每天台灣時間 20:30 用 YouTube 官方 API 讀取夜城頻道的公開影片與觀看次數，官網依觀看次數排序。
-- 執行後到網站「通知設定」→「YouTube 影片」貼上免費的 API 金鑰才會開始更新；
-- 還沒貼之前，官網先用 YouTube 播放器顯示頻道最新的影片。

create extension if not exists pg_cron;
create extension if not exists http with schema extensions;

-- ===== 社群連結：只補還沒填的，已經填過的不會被蓋掉 =====
update public.app_settings set site_links = jsonb_build_object(
  'discord', 'https://discord.gg/93aspaC9nC',
  'youtube', 'https://www.youtube.com/@nightcastle888',
  'instagram', 'https://www.instagram.com/nightcastle888',
  'threads', 'https://www.threads.com/@nightcastle888',
  'bahamut', 'https://guild.gamer.com.tw/guild.php?gsn=16905',
  'facebook', 'https://www.facebook.com/nightcastle888'
) || coalesce(site_links, '{}'::jsonb)
where id;

-- ===== 設定與同步狀態 =====
create table if not exists public.youtube_sync (
  id boolean primary key default true check (id),
  channel_id text not null default 'UC4R717ieOlRfplFfMBciuoA' check (channel_id ~ '^UC[0-9A-Za-z_-]{22}$'),
  api_key text, -- 網站讀不到，只知道有沒有填
  has_key boolean generated always as (api_key is not null) stored,
  last_ok_at timestamptz,
  error text
);
insert into public.youtube_sync (id) values (true) on conflict do nothing;

create table if not exists public.youtube_videos (
  id text primary key,
  title text not null,
  thumbnail text,
  published_at timestamptz not null,
  seconds integer not null default 0,
  views bigint not null default 0,
  embeddable boolean not null default true,
  synced_at timestamptz not null default now()
);

alter table public.youtube_sync enable row level security;
alter table public.youtube_videos enable row level security;
drop policy if exists "admins read youtube sync" on public.youtube_sync;
create policy "admins read youtube sync" on public.youtube_sync for select to authenticated using (public.is_admin());
-- 只能讀狀態，不含金鑰；影片一律走 public_youtube()
revoke all on public.youtube_sync, public.youtube_videos from anon, authenticated;
grant select (id, channel_id, has_key, last_ok_at, error) on public.youtube_sync to authenticated;

-- ===== 同步 =====

-- 呼叫一次 YouTube Data API。金鑰放在標頭，不放網址
create or replace function public.youtube_get(p_path text, p_key text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r record; v jsonb;
begin
  select * into r from http(('GET', 'https://www.googleapis.com/youtube/v3/' || p_path,
    array[http_header('X-Goog-Api-Key', p_key)], null, null)::http_request);
  begin
    v := r.content::jsonb;
  exception when others then v := null;
  end;
  if r.status = 200 and v is not null then return v; end if;
  raise exception '%', case
    when v #>> '{error,message}' ilike '%api key not valid%' then 'API 金鑰不正確，請重新複製'
    when v #>> '{error,message}' ilike '%has not been used%' or v #>> '{error,message}' ilike '%are blocked%'
      then '這組金鑰還不能用 YouTube Data API v3，請到 Google Cloud 啟用，並確認金鑰的 API 限制有勾選它'
    when r.status = 404 then '找不到夜城的 YouTube 頻道'
    else 'YouTube 回應 ' || r.status || coalesce('：' || (v #>> '{error,message}'), '')
  end;
end $$;

-- 讀完整個頻道再一次更新，中途失敗時保留原本的影片。回傳 {ok, videos, error}
create or replace function public.youtube_refresh()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  s public.youtube_sync;
  v_page jsonb;
  v_items jsonb := '[]';
  v_ids text;
  v_token text;
  v_count integer;
begin
  -- 依 YouTube API 條款，超過 30 天沒更新的資料不能繼續留著
  delete from public.youtube_videos where synced_at < now() - interval '30 days';

  select * into s from public.youtube_sync where id for update;
  if s.api_key is null then return jsonb_build_object('ok', false, 'error', '還沒填 API 金鑰'); end if;

  begin
    perform http_set_curlopt('CURLOPT_TIMEOUT_MS', '5000');
    for i in 1..10 loop -- 最多 500 部
      -- 頻道的「所有上傳影片」清單：頻道 ID 開頭的 UC 換成 UU
      v_page := public.youtube_get('playlistItems?part=contentDetails&maxResults=50&playlistId=UU' || substr(s.channel_id, 3)
        || coalesce('&pageToken=' || v_token, ''), s.api_key);
      v_token := v_page ->> 'nextPageToken';
      select string_agg(x #>> '{contentDetails,videoId}', ',') into v_ids from jsonb_array_elements(v_page -> 'items') x;
      if v_ids is not null then
        v_items := v_items || (public.youtube_get('videos?part=snippet,statistics,contentDetails,status&maxResults=50&id=' || v_ids, s.api_key) -> 'items');
      end if;
      exit when v_token is null;
    end loop;

    insert into public.youtube_videos as y (id, title, thumbnail, published_at, seconds, views, embeddable, synced_at)
    select distinct on (x ->> 'id') x ->> 'id', left(x #>> '{snippet,title}', 200),
      coalesce(x #>> '{snippet,thumbnails,maxres,url}', x #>> '{snippet,thumbnails,medium,url}', x #>> '{snippet,thumbnails,default,url}'),
      (x #>> '{snippet,publishedAt}')::timestamptz,
      coalesce(extract(epoch from (x #>> '{contentDetails,duration}')::interval)::integer, 0),
      coalesce((x #>> '{statistics,viewCount}')::bigint, 0),
      coalesce((x #>> '{status,embeddable}')::boolean, true), now()
    from jsonb_array_elements(v_items) x
    where x #>> '{status,privacyStatus}' = 'public' and x #>> '{snippet,liveBroadcastContent}' is distinct from 'upcoming'
    on conflict (id) do update set title = excluded.title, thumbnail = excluded.thumbnail, published_at = excluded.published_at,
      seconds = excluded.seconds, views = excluded.views, embeddable = excluded.embeddable, synced_at = excluded.synced_at;
    get diagnostics v_count = row_count;
    -- 這次沒讀到的就是刪除或改成不公開（同一個交易裡 now() 相同）
    delete from public.youtube_videos where synced_at < now();
    update public.youtube_sync set last_ok_at = now(), error = null where id;
  exception when others then
    update public.youtube_sync set error = left(sqlerrm, 300) where id;
    return jsonb_build_object('ok', false, 'error', left(sqlerrm, 300));
  end;
  return jsonb_build_object('ok', true, 'videos', v_count);
end $$;

-- 管理員在網站按「更新」。p_key 有值就換金鑰，空字串＝移除金鑰
create or replace function public.sync_youtube(p_key text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception '只有管理員可以操作' using errcode = '42501'; end if;
  if p_key is not null then
    update public.youtube_sync set api_key = nullif(btrim(p_key), ''), error = null where id;
    if btrim(p_key) = '' then return jsonb_build_object('ok', true, 'videos', 0); end if;
  end if;
  return public.youtube_refresh();
end $$;

-- ===== 官網：觀看次數最多的影片 =====
create or replace function public.public_youtube()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('channel_id', s.channel_id, 'videos', coalesce((
    select jsonb_agg(jsonb_build_object('id', v.id, 'title', v.title, 'thumbnail', v.thumbnail, 'published_at', v.published_at,
      'seconds', v.seconds, 'views', v.views, 'embeddable', v.embeddable) order by v.views desc, v.published_at desc)
    from (select * from public.youtube_videos where synced_at > now() - interval '30 days'
          order by views desc, published_at desc limit 12) v
  ), '[]'::jsonb))
  from public.youtube_sync s where s.id
$$;

revoke all on function public.youtube_get(text, text), public.youtube_refresh(), public.sync_youtube(text),
  public.public_youtube() from public, anon, authenticated;
grant execute on function public.sync_youtube(text) to authenticated;
grant execute on function public.public_youtube() to anon, authenticated;

-- 每天台灣時間 20:30（UTC 12:30）
do $$ begin
  perform cron.schedule('nightcastle-youtube', '30 12 * * *', 'select public.youtube_refresh()');
exception when others then raise notice 'cron 排程略過：%', sqlerrm;
end $$;

notify pgrst, 'reload schema';

-- 確認結果：應該看到 YouTube、Instagram、Threads 等連結
select site_links from public.app_settings;
