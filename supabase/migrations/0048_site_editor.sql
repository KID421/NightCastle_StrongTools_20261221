-- 0048：官網可視化編輯器——首頁的區塊內容、順序、顯示與否，分成草稿與已發布
-- 請先執行 0030。可以重複執行，不需要 0046、0047
-- 只有管理員能編輯；訪客只讀得到已發布的內容。還沒發布過時，官網維持原本的排版

create table if not exists public.site_layouts (
  id text primary key check (id = 'home'),
  draft jsonb, -- null＝沒有草稿，用已發布的內容
  published jsonb, -- null＝還沒發布過，用預設排版
  rev integer not null default 0, -- 每次儲存加一，避免兩位管理員互相蓋掉
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  published_at timestamptz
);
insert into public.site_layouts (id) values ('home') on conflict do nothing;

-- 發布過的版本，保留最近 20 次，可以還原
create table if not exists public.site_layout_versions (
  id bigint generated always as identity primary key,
  blocks jsonb not null,
  published_at timestamptz not null default now(),
  published_by uuid references public.profiles (id) on delete set null
);

alter table public.site_layouts enable row level security;
alter table public.site_layout_versions enable row level security;
drop policy if exists "admins read site layout" on public.site_layouts;
create policy "admins read site layout" on public.site_layouts for select to authenticated using (public.is_admin());
drop policy if exists "admins read site layout versions" on public.site_layout_versions;
create policy "admins read site layout versions" on public.site_layout_versions for select to authenticated using (public.is_admin());
-- 只能讀，寫入一律走下面的函式
revoke all on public.site_layouts, public.site_layout_versions from anon, authenticated;
grant select on public.site_layouts, public.site_layout_versions to authenticated;

create or replace function public.check_site_blocks(p_blocks jsonb)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_blocks is null or jsonb_typeof(p_blocks) <> 'array' then raise exception '官網內容格式不正確'; end if;
  if jsonb_array_length(p_blocks) > 100 then raise exception '區塊太多了，最多 100 個'; end if;
  if length(p_blocks::text) > 400000 then raise exception '官網內容太長，請減少文字'; end if;
end $$;

-- 儲存草稿，回傳新的 rev
create or replace function public.save_site_draft(p_blocks jsonb, p_rev integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_rev integer;
begin
  if not public.is_admin() then raise exception '只有管理員可以編輯官網'; end if;
  perform public.check_site_blocks(p_blocks);
  update public.site_layouts set draft = p_blocks, rev = rev + 1, updated_at = now(), updated_by = auth.uid()
  where id = 'home' and rev = p_rev returning rev into v_rev;
  if v_rev is null then raise exception 'site_layout_conflict'; end if;
  return v_rev;
end $$;

-- 發布：訪客立刻看到，並留下一個版本。名稱、標語、關於我們同步回官網設定
create or replace function public.publish_site_layout(p_blocks jsonb, p_rev integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_rev integer; v_hero jsonb; v_about jsonb;
begin
  if not public.is_admin() then raise exception '只有管理員可以編輯官網'; end if;
  perform public.check_site_blocks(p_blocks);
  update public.site_layouts
  set draft = null, published = p_blocks, rev = rev + 1, updated_at = now(), updated_by = auth.uid(), published_at = now()
  where id = 'home' and rev = p_rev returning rev into v_rev;
  if v_rev is null then raise exception 'site_layout_conflict'; end if;

  insert into public.site_layout_versions (blocks, published_by) values (p_blocks, auth.uid());
  delete from public.site_layout_versions
  where id not in (select v.id from public.site_layout_versions v order by v.id desc limit 20);

  select b into v_hero from jsonb_array_elements(p_blocks) b where b ->> 'type' = 'hero' limit 1;
  select b into v_about from jsonb_array_elements(p_blocks) b where b ->> 'type' = 'about' limit 1;
  update public.app_settings set
    site_title = case when v_hero ? 'title' then coalesce(nullif(btrim(v_hero ->> 'title'), ''), site_title) else site_title end,
    site_tagline = case when v_hero ? 'body' then nullif(btrim(v_hero ->> 'body'), '') else site_tagline end,
    site_about = case when v_about ? 'body' then nullif(btrim(v_about ->> 'body'), '') else site_about end,
    updated_at = now()
  where id;
  return v_rev;
end $$;

-- 訪客讀已發布的排版；隱藏的區塊不送出去。還沒發布過回傳 null
create or replace function public.public_site_layout()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when l.published is not null then (
    select coalesce(jsonb_agg(
      case when b.v -> 'hidden' = 'true'::jsonb then jsonb_build_object('id', b.v -> 'id', 'type', b.v -> 'type', 'hidden', true) else b.v end
      order by b.n), '[]'::jsonb)
    from jsonb_array_elements(l.published) with ordinality b(v, n)
  ) end
  from public.site_layouts l where l.id = 'home'
$$;

revoke all on function public.check_site_blocks(jsonb), public.save_site_draft(jsonb, integer),
  public.publish_site_layout(jsonb, integer), public.public_site_layout() from public, anon, authenticated;
grant execute on function public.save_site_draft(jsonb, integer), public.publish_site_layout(jsonb, integer) to authenticated;
grant execute on function public.public_site_layout() to anon, authenticated;

-- 圖片放在 project-photos 的 site/ 底下；訪客只看得到已發布（而且沒隱藏）的區塊用到的圖片
create or replace function public.is_public_site_photo(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_name ~ '^site/[0-9A-Za-z._-]+$' and strpos(coalesce(public.public_site_layout()::text, ''), p_name) > 0
$$;
revoke all on function public.is_public_site_photo(text) from public;
grant execute on function public.is_public_site_photo(text) to anon, authenticated;

drop policy if exists "site photos public read" on storage.objects;
create policy "site photos public read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'project-photos' and public.is_public_site_photo(name));

-- 編輯紀錄：只記發布，草稿不記（有執行 0027 才會記）
do $$
begin
  if to_regprocedure('public.write_activity_log()') is not null then
    drop trigger if exists zz_activity_site_layouts on public.site_layouts;
    create trigger zz_activity_site_layouts after update on public.site_layouts
      for each row execute function public.write_activity_log('only', 'published', '');
  end if;
end $$;

-- 讓 API 立刻認得新的資料表與函式
notify pgrst, 'reload schema';
