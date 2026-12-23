-- 0049：活動雲端（存放活動照片、影片的雲端資料夾連結，只有管理員看得到）
-- 需要先執行過 0010 與 0027。可以重複執行
-- 這個檔案是公開的，所以裡面不放網址；執行後由管理員在網站「通知設定」→「活動雲端」貼上

-- 放在 notify_settings：這張表的讀取與修改本來就只開放給管理員（0010 的 RLS）
alter table public.notify_settings add column if not exists media_folder_url text;
alter table public.notify_settings drop constraint if exists notify_settings_media_folder_url_check;
alter table public.notify_settings add constraint notify_settings_media_folder_url_check
  check (media_folder_url is null or (media_folder_url ~ '^https://[^\s]+$' and length(media_folder_url) <= 500));

-- 編輯紀錄只記「有改過」，不存網址；通知設定的紀錄也只有管理員看得到（0027）
drop trigger if exists zz_activity_notify_settings on public.notify_settings;
create trigger zz_activity_notify_settings after insert or update or delete on public.notify_settings
  for each row execute function public.write_activity_log(
    'only', 'enabled,events,digest_hour,site_url,webhook_url,media_folder_url', 'webhook_url,media_folder_url');
