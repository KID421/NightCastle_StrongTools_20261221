-- 夜城工具人平台：使用者資料與角色權限
-- 在 Supabase Dashboard > SQL Editor 貼上整份執行即可

create type public.app_role as enum ('pending', 'member', 'admin');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url text,
  discord_id text,
  role public.app_role not null default 'pending',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- 目前登入者的角色（security definer，避免 RLS 遞迴）
create or replace function public.current_role_name()
returns public.app_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_role_name() in ('member', 'admin'), false)
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_role_name() = 'admin', false)
$$;

-- 自己一定看得到自己；夥伴看得到所有人；只有管理員能改角色
create policy "read own profile" on public.profiles
  for select using (id = auth.uid());

create policy "members read all profiles" on public.profiles
  for select using (public.is_member());

create policy "admins update profiles" on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

-- 新使用者用 Discord 登入時自動建立 profile
-- 第一個登入的人自動成為管理員，其他人預設「待審核」，由管理員開通
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  first_user boolean;
begin
  select not exists (select 1 from public.profiles) into first_user;
  insert into public.profiles (id, display_name, avatar_url, discord_id, role)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data -> 'custom_claims' ->> 'global_name',
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    ),
    new.raw_user_meta_data ->> 'avatar_url',
    new.raw_user_meta_data ->> 'provider_id',
    case when first_user then 'admin'::public.app_role else 'pending'::public.app_role end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
