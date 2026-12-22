-- 0036：Discord 同步改為每天一次；不再讀取公告頻道
-- 請先執行 0035。可以重複執行。執行後要重新部署 Edge Function「discord-sync」
--
-- 為什麼拿掉公告：自動把訊息轉貼到公開網站，需要「讀取訊息內容」特殊權限，
-- 也可能牴觸 Discord 開發者條款 5(b)（未經使用者明確指示，不得把 API 資料提供給第三方）

-- 不能再指定公告頻道；清掉機器人存下的頻道清單
update public.discord_sync set channel_ids = '{}', posts_public = false where id;
alter table public.discord_sync drop constraint if exists discord_sync_no_channels;
alter table public.discord_sync add constraint discord_sync_no_channels check (channel_ids = '{}');
alter table public.discord_sync alter column posts_public set default false;
update public.discord_state set channels = '[]', since = '{}' where id;

-- 不能再匯入訊息（discord_remove_post 留著，讓 Edge Function 清掉已匯入的公告與圖片）
drop function if exists public.discord_apply_post(jsonb);

-- 活動：同步間隔變長，不能再用「發現消失的時間」當結束時間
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
  update public.discord_events d set status = 'completed'
  where d.status <> 'completed'
    and not exists (select 1 from jsonb_array_elements(p) e where e ->> 'id' = d.id);
end $$;

-- 官網：進行中改用時間判斷；在線人數一天才更新一次，不再顯示在官網
create or replace function public.public_discord()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    -- 超過三天沒更新的人數不顯示
    'members', case when s.counts_public and st.last_ok_at > now() - interval '3 days' then st.members end,
    'events', case when s.events_public then coalesce((
      select jsonb_agg(x.j order by x.starts_at) from (
        select jsonb_build_object('id', e.id, 'name', e.name, 'description', left(e.description, 300), 'starts_at', e.starts_at,
          'ends_at', e.ends_at, 'active', e.starts_at <= now(), 'kind', e.kind, 'location', e.location, 'cover', e.cover,
          'url', e.url, 'interested', e.interested, 'recurring', e.recurring) j, e.starts_at
        from public.discord_events e
        where e.status <> 'completed' and not e.private and not e.hidden
          and coalesce(e.ends_at, e.starts_at + interval '3 hours') > now()
          and not exists (select 1 from public.projects p where p.is_public and p.status in ('planning', 'active')
                          and lower(btrim(p.name)) = lower(btrim(e.name)))
        order by e.starts_at limit 12
      ) x), '[]'::jsonb) else '[]'::jsonb end)
  from public.discord_sync s, public.discord_state st where s.id and st.id and s.enabled
$$;
revoke all on function public.public_discord() from public;
grant execute on function public.public_discord() to anon, authenticated;

-- 排程：每天台灣時間晚上 8 點（UTC 12 點）；結束超過 90 天的活動順便刪除，不留用不到的資料
create or replace function public.discord_sync_tick()
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare st public.discord_state; req bigint;
begin
  delete from public.discord_events where coalesce(ends_at, starts_at) < now() - interval '90 days';
  if not (select enabled from public.discord_sync where id) then return null; end if;
  select * into st from public.discord_state where id;
  if st.function_url is null then return null; end if;
  select net.http_post(url := st.function_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', st.sync_key),
    timeout_milliseconds := 120000) into req;
  return req;
end $$;
revoke all on function public.discord_sync_tick() from public, anon, authenticated;

-- 同名排程會直接改成新的時間
do $$ begin
  perform cron.schedule('nightcastle-discord-sync', '0 12 * * *', 'select public.discord_sync_tick()');
exception when others then raise notice 'cron 排程略過：%', sqlerrm;
end $$;

-- 確認結果：應該顯示 0 12 * * *
select jobname, schedule from cron.job where jobname = 'nightcastle-discord-sync';
