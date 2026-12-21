-- 補救：若使用者在執行 0001 之前就登入過，auth.users 有資料但 profiles 沒有。
-- 前端在找不到 profile 時會呼叫這個函式補建。
create or replace function public.ensure_profile()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  u auth.users;
  p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if found then
    return p;
  end if;

  select * into u from auth.users where id = auth.uid();
  if not found then
    raise exception 'not signed in';
  end if;

  insert into public.profiles (id, display_name, avatar_url, discord_id, role)
  values (
    u.id,
    coalesce(
      u.raw_user_meta_data -> 'custom_claims' ->> 'global_name',
      u.raw_user_meta_data ->> 'full_name',
      u.raw_user_meta_data ->> 'name'
    ),
    u.raw_user_meta_data ->> 'avatar_url',
    u.raw_user_meta_data ->> 'provider_id',
    case when exists (select 1 from public.profiles) then 'pending'::public.app_role
         else 'admin'::public.app_role end
  )
  returning * into p;
  return p;
end;
$$;

grant execute on function public.ensure_profile() to authenticated;
