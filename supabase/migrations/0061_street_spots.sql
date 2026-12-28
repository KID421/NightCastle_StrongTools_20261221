-- 0061：夜城街道的地點（Discord 頻道的佈告欄）
-- 需要先執行過 0024、0035。0027（編輯紀錄）已執行過的話會一起串接。可以重複執行。
--
-- 只存管理員放上街的頻道，不存頻道裡的訊息。
-- 上鎖或有年齡限制的頻道，預設只有夥伴與管理員看得到，一般成員連名稱都不會收到。

create table if not exists public.street_spots (
  id uuid primary key default gen_random_uuid(),
  zone text not null check (zone in ('plaza', 'harbor', 'park', 'guild')), -- 在鎮上的哪一區
  zone_name text not null check (char_length(zone_name) between 1 and 12), -- 那一區入口的招牌
  sort integer not null default 0,
  emoji text not null default '📌' check (char_length(emoji) <= 8),
  name text not null check (char_length(name) between 1 and 20),
  intro text not null default '' check (char_length(intro) <= 500),
  url text check (url is null or url ~ '^https://' and char_length(url) <= 300), -- 空白＝用同步到的頻道連結
  links jsonb not null default '[]' check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 8), -- [{title, url}]
  feed text not null default 'none' check (feed in ('none', 'events', 'news', 'updates', 'polls', 'surveys', 'works', 'videos')),
  audience text not null default 'auto' check (audience in ('auto', 'community', 'staff', 'off')),
  -- 以下由 Discord 同步更新
  channel_id text check (channel_id ~ '^\d{5,25}$'),
  locked boolean not null default false,
  nsfw boolean not null default false,
  created_at timestamptz not null default now(),
  unique (zone, name, emoji)
);
alter table public.street_spots enable row level security;
revoke all on public.street_spots from anon, authenticated;
grant select, insert, update, delete on public.street_spots to authenticated;
drop policy if exists "admin manage street spots" on public.street_spots;
create policy "admin manage street spots" on public.street_spots for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- 街上看得到的地點：依身分過濾
create or replace function public.street_spot_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  who text := public.current_role_name();
  guild text;
begin
  if auth.uid() is null or not coalesce(public.is_community(), false) then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  select nullif(a.discord_guild_id, '') into guild from public.app_settings a where a.id;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', s.id, 'zone', s.zone, 'zone_name', s.zone_name, 'sort', s.sort, 'emoji', s.emoji, 'name', s.name,
        'intro', s.intro, 'links', s.links, 'feed', s.feed, 'locked', s.locked, 'nsfw', s.nsfw,
        'url', coalesce(s.url, 'https://discord.com/channels/' || guild || coalesce('/' || s.channel_id, '')))
        || case when who = 'admin' then jsonb_build_object('audience', s.audience, 'own_url', s.url, 'channel_id', s.channel_id) else '{}'::jsonb end
      order by s.zone, s.sort, s.created_at, s.name)
    from public.street_spots s
    where who = 'admin'
      or s.audience = 'community'
      or (s.audience = 'staff' and who = 'member')
      or (s.audience = 'auto' and (who = 'member' or not (s.locked or s.nsfw)))
  ), '[]'::jsonb);
end $$;
revoke all on function public.street_spot_list() from public, anon;
grant execute on function public.street_spot_list() to authenticated;

-- 名稱去掉符號後比對；Discord 的頻道名稱常夾雜表情與分隔線
create or replace function public.street_spot_key(p text)
returns text language sql immutable set search_path = '' as $$
  select lower(regexp_replace(coalesce(p, ''), '[^0-9A-Za-z一-鿿]', '', 'g'))
$$;
revoke all on function public.street_spot_key(text) from public, anon, authenticated;

-- 每天同步時更新連結、是否上鎖、年齡限制。p＝[{id, name, private, nsfw}]；沒有放上街的頻道不會存下來
create or replace function public.discord_apply_spots(p jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  -- 頻道刪掉了就不再連過去
  update public.street_spots s set channel_id = null
  where s.channel_id is not null and not exists (select 1 from jsonb_array_elements(p) c where c ->> 'id' = s.channel_id);

  with ch as (
    select c ->> 'id' id, c ->> 'name' name, public.street_spot_key(c ->> 'name') k,
      coalesce((c ->> 'private')::boolean, true) private, coalesce((c ->> 'nsfw')::boolean, false) nsfw
    from jsonb_array_elements(p) c
  ), pick as (
    select s.id, m.*
    from public.street_spots s
    cross join lateral (
      select ch.id channel, ch.private, ch.nsfw,
        case when ch.id = s.channel_id then 0
             when position(replace(s.emoji, chr(65039), '') in replace(ch.name, chr(65039), '')) > 0 then 1 else 2 end how
      from ch
      where ch.id = s.channel_id or (s.channel_id is null and ch.k = public.street_spot_key(s.name) and ch.k <> '')
      order by 4, ch.id limit 1
    ) m
    -- 有同名的頻道或地點時，要連表情也一樣才算
    where m.how < 2 or (
      (select count(*) from ch where ch.k = public.street_spot_key(s.name)) = 1
      and (select count(*) from public.street_spots o where public.street_spot_key(o.name) = public.street_spot_key(s.name)) = 1)
  )
  update public.street_spots s set channel_id = pick.channel, locked = pick.private, nsfw = pick.nsfw
  from pick where pick.id = s.id and (s.channel_id, s.locked, s.nsfw) is distinct from (pick.channel, pick.private, pick.nsfw);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.discord_apply_spots(jsonb) from public, anon, authenticated;
grant execute on function public.discord_apply_spots(jsonb) to service_role;

-- 編輯紀錄（0027）：一般成員看不到編輯紀錄；同步更新的欄位不記
do $$
begin
  if to_regprocedure('public.write_activity_log()') is not null then
    drop trigger if exists zz_activity_street_spots on public.street_spots;
    create trigger zz_activity_street_spots after insert or update or delete on public.street_spots
      for each row execute function public.write_activity_log('skip', 'zone,sort,links,channel_id,locked,nsfw', '');
  end if;
end $$;
