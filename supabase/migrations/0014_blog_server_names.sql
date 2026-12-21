-- 0014：活動日誌改為圖文編輯器（封面、HTML 內容）、登入時同步「夜城」Discord 伺服器暱稱

-- ===== 活動日誌 =====
alter table public.project_posts add column if not exists cover text;

-- 內容改存 HTML（圖文、影片），放寬長度上限
alter table public.project_posts drop constraint if exists project_posts_body_check;
alter table public.project_posts add constraint project_posts_body_check check (length(body) <= 200000);

-- ===== 平台設定（目前只有 Discord 伺服器 ID）=====
create table if not exists public.app_settings (
  id boolean primary key default true check (id),
  discord_guild_id text check (discord_guild_id is null or discord_guild_id ~ '^\d{15,22}$'),
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (true) on conflict do nothing;

alter table public.app_settings enable row level security;
drop policy if exists "signed in read app settings" on public.app_settings;
drop policy if exists "admins update app settings" on public.app_settings;
-- 伺服器 ID 不是機密，登入的人（包含待開通）都讀得到，登入時才能同步暱稱
create policy "signed in read app settings" on public.app_settings for select to authenticated using (true);
create policy "admins update app settings" on public.app_settings for update using (public.is_admin()) with check (public.is_admin());
grant select, update on public.app_settings to authenticated;

-- ===== 伺服器暱稱 =====
alter table public.profiles add column if not exists guild_synced_at timestamptz;

-- 登入後由前端呼叫：用 Discord 回傳的伺服器暱稱與頭像更新自己的名字
-- 只能改自己的名字和頭像，不能改角色
create or replace function public.sync_guild_member(p_name text, p_avatar_url text default null)
returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  n text := nullif(btrim(p_name), '');
  p public.profiles;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if n is not null and length(n) > 64 then n := left(n, 64); end if;
  if p_avatar_url is not null and p_avatar_url !~ '^https://cdn\.discordapp\.com/' then
    p_avatar_url := null;
  end if;
  update public.profiles
     set display_name = coalesce(n, display_name),
         avatar_url = coalesce(p_avatar_url, avatar_url),
         guild_synced_at = now()
   where id = auth.uid()
  returning * into p;
  return p;
end $$;

revoke all on function public.sync_guild_member(text, text) from public, anon;
grant execute on function public.sync_guild_member(text, text) to authenticated;
