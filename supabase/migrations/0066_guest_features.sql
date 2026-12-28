-- 0066：一般成員先只開放活動報名
-- 需要先執行過 0024、0027、0052。可以重複執行（不會改掉已經設定好的開關）
--
-- 一般成員（guest）登入後只留活動報名、「我的報名」和票券；最新消息、投票、問卷、作品牆、夜城街道、夜幣、工具人 AI 先關閉。
-- 夥伴、管理員不受影響。之後要重新開放，到「成員管理」打開開關就好，不用再改資料庫。

alter table public.app_settings add column if not exists guest_features boolean not null default false;

-- 其他功能的權限都用 is_community() 判斷，所以改這裡就會一起關閉或開放
create or replace function public.is_community()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    case public.current_role_name()
      when 'member' then true
      when 'admin' then true
      when 'guest' then (select s.guest_features from public.app_settings s limit 1)
    end, false)
$$;
grant execute on function public.is_community() to anon, authenticated;

-- 工具人 AI 由 Edge Function 代問，不經過 is_community()，在收問題時另外檢查
create or replace function public.ai_check_guest()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select p.role::text from public.profiles p where p.id = new.user_id) = 'guest'
     and not coalesce((select s.guest_features from public.app_settings s limit 1), false) then
    raise exception '工具人 AI 目前沒有開放給一般成員';
  end if;
  return new;
end $$;
revoke all on function public.ai_check_guest() from public, anon, authenticated;
drop trigger if exists ai_questions_guest on public.ai_questions;
create trigger ai_questions_guest before insert on public.ai_questions
  for each row execute function public.ai_check_guest();

-- 編輯紀錄（0027）：開關這項設定時也留紀錄
drop trigger if exists zz_activity_app_settings on public.app_settings;
create trigger zz_activity_app_settings after insert or update or delete on public.app_settings
  for each row execute function public.write_activity_log('only',
    'discord_guild_id,default_role,guest_features,invoice_enabled,site_title,site_tagline,site_about,site_links', '');
