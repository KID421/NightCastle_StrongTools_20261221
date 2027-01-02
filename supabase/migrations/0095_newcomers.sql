-- 0095：可疑新成員名單（只有管理員看得到）
-- 需先執行 0016、0035、0036。可以重複執行。執行後要重新部署 Edge Function「discord-sync」
--
-- 機器人每天看一次最近 30 天加入的人，只存符合線索的人，不存完整成員名單，也不看發言。
-- 這裡只列線索給管理員參考，不會踢人、封鎖或傳訊息。

alter table public.discord_sync add column if not exists newcomers_enabled boolean not null default true;

create table if not exists public.discord_newcomers (
  discord_id text primary key check (discord_id ~ '^\d{5,25}$'),
  name text not null,
  username text not null,
  avatar_url text,
  created_on timestamptz not null,               -- Discord 帳號建立時間
  joined_at timestamptz not null,                -- 加入夜城的時間
  reasons jsonb not null default '[]',           -- [{k: 線索, n: 數字}]
  status text not null default 'open' check (status in ('open', 'ok', 'action')),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  found_at timestamptz not null default now()
);
create table if not exists public.discord_newcomers_state (
  id boolean primary key default true check (id),
  run_at timestamptz,                            -- 上次成功檢查
  checked integer not null default 0,            -- 那次看了幾位新成員
  error text
);
insert into public.discord_newcomers_state (id) values (true) on conflict do nothing;

-- 網頁不能直接讀寫，只能走下面的函式
do $$ declare t text; begin
  foreach t in array array['discord_newcomers', 'discord_newcomers_state'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
grant select on public.discord_newcomers to service_role;
grant select, update on public.discord_newcomers_state to service_role;

-- 存檢查結果。p_people＝這次符合線索的人；p_gone＝名單上已經離開夜城的人。
-- 還沒處理、這次也不再符合的人會移除；管理員標記過的會保留標記
create or replace function public.discord_newcomers_apply(p_people jsonb, p_gone text[], p_checked integer)
returns integer language plpgsql security definer set search_path = public as $$
declare added integer;
begin
  -- 和「停用並刪除」排隊；停用後還在跑的檢查不能再寫入
  perform 1 from public.discord_sync where id and newcomers_enabled for share;
  if not found then return 0; end if;
  delete from public.discord_newcomers n
  where n.discord_id = any (coalesce(p_gone, '{}'))
     or (n.status = 'open' and not exists (select 1 from jsonb_array_elements(p_people) e where e ->> 'id' = n.discord_id));
  with up as (
    insert into public.discord_newcomers as n (discord_id, name, username, avatar_url, created_on, joined_at, reasons)
    select p.id, left(p.name, 64), left(p.username, 64), p.avatar_url, p.created_on, p.joined_at, p.reasons
    from jsonb_to_recordset(p_people) as p(id text, name text, username text, avatar_url text,
      created_on timestamptz, joined_at timestamptz, reasons jsonb)
    on conflict (discord_id) do update set name = excluded.name, username = excluded.username,
      avatar_url = excluded.avatar_url, joined_at = excluded.joined_at, reasons = excluded.reasons
    returning (xmax = 0) as is_new
  )
  select count(*) filter (where is_new) into added from up;
  update public.discord_newcomers_state set run_at = now(), checked = p_checked, error = null where id;
  if added > 0 then
    perform public.notify_inbox((select array_agg(id) from public.profiles where role::text = 'admin'), 'newcomers',
      '可疑新成員名單多了 ' || added || ' 位', '看一下線索，標記「沒問題」或「要處理」。', 'newcomers', null);
  end if;
  return added;
end $$;
revoke all on function public.discord_newcomers_apply(jsonb, text[], integer) from public, anon, authenticated;
grant execute on function public.discord_newcomers_apply(jsonb, text[], integer) to service_role;

create or replace function public.newcomers_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception '只有管理員可以看' using errcode = '42501'; end if;
  return jsonb_build_object(
    'enabled', (select newcomers_enabled from public.discord_sync where id),
    'sync_enabled', (select enabled from public.discord_sync where id),
    'state', (select to_jsonb(s) - 'id' from public.discord_newcomers_state s where s.id),
    'people', coalesce((
      select jsonb_agg(to_jsonb(n) - 'reviewed_by' || jsonb_build_object('reviewer', p.display_name) order by n.joined_at desc, n.discord_id)
      from public.discord_newcomers n left join public.profiles p on p.id = n.reviewed_by), '[]'::jsonb));
end $$;

create or replace function public.newcomer_mark(p_discord text, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception '只有管理員可以操作' using errcode = '42501'; end if;
  update public.discord_newcomers set status = p_status,
    reviewed_by = case when p_status <> 'open' then auth.uid() end,
    reviewed_at = case when p_status <> 'open' then now() end
  where discord_id = p_discord;
  if not found then raise exception '這個人已經不在名單上，請重新整理'; end if;
end $$;

-- 開關檢查；關閉時刪掉整份名單
create or replace function public.newcomers_enable(p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception '只有管理員可以操作' using errcode = '42501'; end if;
  update public.discord_sync set newcomers_enabled = p_enabled where id;
  if not p_enabled then
    delete from public.discord_newcomers where true;
    update public.discord_newcomers_state set run_at = null, checked = 0, error = null where id;
  end if;
end $$;
revoke all on function public.newcomers_list(), public.newcomer_mark(text, text), public.newcomers_enable(boolean) from public, anon;
grant execute on function public.newcomers_list(), public.newcomer_mark(text, text), public.newcomers_enable(boolean) to authenticated;

-- 每天清掉加入超過 30 天的人；標記「要處理」的留到 90 天（就算同步關閉也會刪）
create or replace function public.discord_newcomers_cleanup()
returns void language sql security definer set search_path = public as $$
  delete from public.discord_newcomers
  where joined_at < now() - case when status = 'action' then interval '90 days' else interval '30 days' end;
$$;
revoke all on function public.discord_newcomers_cleanup() from public, anon, authenticated;
do $$ begin
  perform cron.schedule('nightcastle-newcomers-cleanup', '35 18 * * *', 'select public.discord_newcomers_cleanup()');
exception when others then raise notice 'cron 排程略過：%', sqlerrm;
end $$;

-- 確認結果：應該顯示 true
select newcomers_enabled from public.discord_sync;
