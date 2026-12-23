-- 0050：資料區（管理員自訂的雲端與資料連結，只有管理員看得到）
-- 需要先執行過 0027。0049 已存的活動雲端連結會自動變成第一個項目。可以重複執行
-- 這個檔案是公開的，所以裡面不放任何網址

do $$
begin
  if to_regclass('public.resource_links') is not null then return; end if;

  create table public.resource_links (
    id uuid primary key default gen_random_uuid(),
    name text not null check (char_length(btrim(name)) between 1 and 40),
    url text not null check (url ~ '^https?://[^\s]+$' and length(url) <= 1000),
    -- 空白＝預設圖示；表情符號；或縮小後的圖片（data URL）。圖片直接存在這裡，就和連結一樣只有管理員讀得到
    icon text check (icon is null or char_length(icon) <= 16 or (icon ~ '^data:image/(png|webp|jpeg);base64,' and length(icon) <= 120000)),
    sort integer not null default 0,
    created_by uuid default auth.uid() references public.profiles (id) on delete set null,
    created_at timestamptz not null default now()
  );

  -- 只在第一次建立時搬移，之後重跑不會把刪掉的項目加回來
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'notify_settings' and column_name = 'media_folder_url') then
    execute $q$insert into public.resource_links (name, url)
      select '活動雲端', media_folder_url from public.notify_settings where media_folder_url is not null$q$;
  end if;
end $$;

alter table public.resource_links enable row level security;
drop policy if exists "admins manage resource links" on public.resource_links;
create policy "admins manage resource links" on public.resource_links for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.resource_links from anon, authenticated;
grant select, insert, update, delete on public.resource_links to authenticated;

-- 編輯紀錄：網址只記「有改過」；這張表的紀錄和通知設定一樣，只有管理員看得到
drop trigger if exists zz_activity_resource_links on public.resource_links;
create trigger zz_activity_resource_links after insert or update or delete on public.resource_links
  for each row execute function public.write_activity_log('only', 'name,url,icon', 'url');
drop policy if exists "members read audit log" on public.audit_log;
create policy "members read audit log" on public.audit_log for select
  using (public.is_member() and (table_name not in ('notify_settings', 'resource_links') or public.is_admin()));
