-- 0069：夜城開發大樓的樓層。每位夥伴或管理員可以認領一層，自己布置、放遊戲宣傳、連結與 NPC
-- 需要先執行過 0013、0024、0060。0027（編輯紀錄）已執行過的話會一起串接。可以重複執行。

create table if not exists public.street_floors (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null unique references public.profiles (id) on delete cascade,
  floor integer not null unique check (floor between 2 and 101), -- 1 樓是大廳
  name text not null check (char_length(name) between 1 and 16),
  intro text not null default '' check (char_length(intro) <= 500),
  theme text not null default 'wood' check (theme in ('wood', 'neon', 'ocean', 'forest', 'candy', 'space')),
  props jsonb not null default '[]', -- 兩個擺設 [代號, 代號]
  games jsonb not null default '[]', -- 最多三款 [{title, text, image, url}]
  links jsonb not null default '[]', -- 最多六個 [{title, url}]
  npc jsonb, -- {look, name, lines: [..]}，空白＝沒有
  hidden boolean not null default false, -- 管理員收起來
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.street_floors enable row level security;
revoke all on public.street_floors from anon, authenticated; -- 一律透過下面的函式

-- 看得到的樓層；收起來的只有自己與管理員看得到
create or replace function public.street_floor_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(public.is_community(), false) then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('owner', f.owner, 'owner_name', p.display_name, 'floor', f.floor, 'name', f.name, 'intro', f.intro,
      'theme', f.theme, 'props', f.props, 'games', f.games, 'links', f.links, 'npc', f.npc, 'hidden', f.hidden) order by f.floor)
    from public.street_floors f join public.profiles p on p.id = f.owner
    where not f.hidden or f.owner = auth.uid() or public.is_admin()
  ), '[]'::jsonb);
end $$;
revoke all on function public.street_floor_list() from public, anon;
grant execute on function public.street_floor_list() to authenticated;

-- 去掉前後空白並檢查長度
create or replace function public.street_floor_text(p jsonb, p_key text, p_max integer, p_need boolean, p_label text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  t text := btrim(coalesce(p ->> p_key, ''));
begin
  if p_need and t = '' then raise exception '請填寫%', p_label; end if;
  if char_length(t) > p_max then raise exception '%最多 % 個字', p_label, p_max; end if;
  return t;
end $$;
revoke all on function public.street_floor_text(jsonb, text, integer, boolean, text) from public, anon, authenticated;

create or replace function public.street_floor_url(p jsonb, p_need boolean, p_label text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  t text := public.street_floor_text(p, 'url', 300, p_need, p_label);
begin
  if t <> '' and t !~ '^https://[^\s/]+\.[^\s]+$' then raise exception '%要以 https:// 開頭', p_label; end if;
  return t;
end $$;
revoke all on function public.street_floor_url(jsonb, boolean, text) from public, anon, authenticated;

-- 認領或修改樓層。p_owner 空白＝自己；管理員可以改別人已經認領的
create or replace function public.street_floor_save(p jsonb, p_owner uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  who uuid := coalesce(p_owner, me);
  e jsonb;
  v_games jsonb := '[]';
  v_links jsonb := '[]';
  v_npc jsonb;
  v_lines jsonb := '[]';
  v_image text;
  v_old public.street_floors;
  v_floor integer;
begin
  if me is null or not coalesce(public.is_member(), false) then raise exception '只有夥伴與管理員可以布置樓層' using errcode = '42501'; end if;
  if who <> me and not public.is_admin() then raise exception '只能布置自己的樓層' using errcode = '42501'; end if;
  if jsonb_typeof(p) is distinct from 'object' or pg_column_size(p) > 20000 then raise exception '內容格式不正確'; end if;
  -- 同時認領時排隊，才不會拿到同一層
  perform pg_advisory_xact_lock(hashtext('street_floors'));
  select * into v_old from public.street_floors f where f.owner = who;
  if v_old.id is null and who <> me then raise exception '這個人還沒有認領樓層'; end if;

  if jsonb_typeof(coalesce(p -> 'games', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'games', '[]')) > 3 then raise exception '最多放三款遊戲'; end if;
  for e in select * from jsonb_array_elements(coalesce(p -> 'games', '[]')) loop
    v_image := nullif(public.street_floor_text(e, 'image', 200, false, '圖片'), '');
    -- 圖片只能用這一層自己的資料夾；原本就在的可以留著
    if v_image is not null and not starts_with(v_image, 'tower/' || who || '/')
      and not coalesce(v_old.games @> jsonb_build_array(jsonb_build_object('image', v_image)), false) then raise exception '請重新上傳圖片'; end if;
    v_games := v_games || jsonb_build_object('title', public.street_floor_text(e, 'title', 30, true, '遊戲名稱'),
      'text', public.street_floor_text(e, 'text', 300, false, '遊戲介紹'), 'image', v_image, 'url', public.street_floor_url(e, false, '遊戲連結'));
  end loop;
  if jsonb_typeof(coalesce(p -> 'links', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'links', '[]')) > 6 then raise exception '最多放六個連結'; end if;
  for e in select * from jsonb_array_elements(coalesce(p -> 'links', '[]')) loop
    v_links := v_links || jsonb_build_object('title', public.street_floor_text(e, 'title', 40, true, '連結標題'), 'url', public.street_floor_url(e, true, '連結'));
  end loop;
  e := p -> 'npc';
  if jsonb_typeof(e) = 'object' then
    if coalesce(e ->> 'look', '') not in ('host', 'helper', 'penguin', 'kitty') then raise exception '請選擇 NPC 的外型'; end if;
    if jsonb_typeof(e -> 'lines') is distinct from 'array' or jsonb_array_length(e -> 'lines') not between 1 and 6 then raise exception 'NPC 要有一到六句話'; end if;
    select jsonb_agg(public.street_floor_text(jsonb_build_object('t', t), 't', 60, true, 'NPC 說的話') order by i)
      into v_lines from jsonb_array_elements_text(e -> 'lines') with ordinality x (t, i);
    v_npc := jsonb_build_object('look', e ->> 'look', 'name', public.street_floor_text(e, 'name', 12, true, 'NPC 的名字'), 'lines', v_lines);
  end if;
  if jsonb_typeof(coalesce(p -> 'props', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'props', '[]')) > 2
    or exists (select 1 from jsonb_array_elements(coalesce(p -> 'props', '[]')) x
               where x #>> '{}' is null or x #>> '{}' not in ('', 'lantern', 'plant', 'cat', 'arcade', 'statue')) then
    raise exception '擺設不正確';
  end if;

  if v_old.id is null then
    select n into v_floor from generate_series(2, 101) n
    where not exists (select 1 from public.street_floors f where f.floor = n) order by n limit 1;
    if v_floor is null then raise exception '大樓已經住滿了'; end if;
  else v_floor := v_old.floor;
  end if;
  insert into public.street_floors as f (owner, floor, name, intro, theme, props, games, links, npc)
  values (who, v_floor, public.street_floor_text(p, 'name', 16, true, '招牌'), public.street_floor_text(p, 'intro', 500, false, '介紹'),
    coalesce(p ->> 'theme', 'wood'), coalesce(p -> 'props', '[]'), v_games, v_links, v_npc)
  on conflict (owner) do update set name = excluded.name, intro = excluded.intro, theme = excluded.theme, props = excluded.props,
    games = excluded.games, links = excluded.links, npc = excluded.npc, updated_at = now();
  return v_floor;
end $$;
revoke all on function public.street_floor_save(jsonb, uuid) from public, anon;
grant execute on function public.street_floor_save(jsonb, uuid) to authenticated;

-- 退租；管理員可以清掉別人的
create or replace function public.street_floor_leave(p_owner uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  who uuid := coalesce(p_owner, auth.uid());
begin
  if auth.uid() is null or (who <> auth.uid() and not coalesce(public.is_admin(), false)) then raise exception '沒有權限' using errcode = '42501'; end if;
  delete from public.street_floors where owner = who;
end $$;
revoke all on function public.street_floor_leave(uuid) from public, anon;
grant execute on function public.street_floor_leave(uuid) to authenticated;

-- 管理員把內容不適合的樓層收起來
create or replace function public.street_floor_hide(p_owner uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception '只有管理員可以收起樓層' using errcode = '42501'; end if;
  update public.street_floors set hidden = coalesce(p_hidden, false) where owner = p_owner;
end $$;
revoke all on function public.street_floor_hide(uuid, boolean) from public, anon;
grant execute on function public.street_floor_hide(uuid, boolean) to authenticated;

-- 有人改了樓層：通知街上的人重新讀取（只送「有更新」，不送內容）
create or replace function public.street_floor_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform realtime.send('{}'::jsonb, 'floor', 'nc-street-chat', true);
  exception when others then null; -- 通知失敗不影響儲存
  end;
  return null;
end $$;
revoke all on function public.street_floor_changed() from public, anon, authenticated;
drop trigger if exists street_floor_changed on public.street_floors;
create trigger street_floor_changed after insert or update or delete on public.street_floors
  for each statement execute function public.street_floor_changed();

-- 圖片放在 project-photos 的 tower/主人ID/；上傳沿用夥伴的權限，街上的人都看得到
drop policy if exists "community read tower photos" on storage.objects;
create policy "community read tower photos" on storage.objects for select to authenticated
  using (bucket_id = 'project-photos' and name like 'tower/%' and public.is_community());

-- 編輯紀錄（0027）
do $$
begin
  if to_regprocedure('public.write_activity_log()') is not null then
    drop trigger if exists zz_activity_street_floors on public.street_floors;
    create trigger zz_activity_street_floors after insert or update or delete on public.street_floors
      for each row execute function public.write_activity_log('skip', 'owner,floor,props,games,links,npc,updated_at', '');
  end if;
end $$;
