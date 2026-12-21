-- 新版 Supabase 預設不會把 public schema 的新資料表開放給 Data API，
-- 需要明確授權給已登入使用者。實際能看/能改什麼仍由各表的 RLS 規則決定。
grant usage on schema public to authenticated;

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete
  on public.todos, public.calendar_events, public.transactions
  to authenticated;

grant execute on function
  public.is_member(), public.is_admin(), public.current_role_name(), public.ensure_profile()
  to authenticated;
