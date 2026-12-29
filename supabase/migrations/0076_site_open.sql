-- 0076：公開官網先不對外開放
-- 需要先執行過 0019、0027。可以重複執行（不會改掉已經設定好的開關）
--
-- 關閉時，沒登入的人打開網站會看到登入頁，一般成員會到「我的報名」；活動報名頁、票券、公開問卷和隱私權政策照常。
-- 夥伴和管理員照樣看得到官網，也能編輯。之後要開放，到「通知設定」的「公開官網」打開開關就好。

alter table public.app_settings add column if not exists site_open boolean not null default false;

-- 沒登入的人讀不到 app_settings，所以另外給一個只回答「有沒有開放」的函式
create or replace function public.site_is_open()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.site_open from public.app_settings s limit 1), false)
$$;
revoke all on function public.site_is_open() from public;
grant execute on function public.site_is_open() to anon, authenticated;

-- 編輯紀錄（0027、0066）：開關這項設定時也留紀錄
drop trigger if exists zz_activity_app_settings on public.app_settings;
create trigger zz_activity_app_settings after insert or update or delete on public.app_settings
  for each row execute function public.write_activity_log('only',
    'discord_guild_id,default_role,guest_features,site_open,invoice_enabled,site_title,site_tagline,site_about,site_links', '');
