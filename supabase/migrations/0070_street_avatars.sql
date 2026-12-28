-- 0070：街道上的自訂角色。每個人可以上傳一張去背圖片（2D）或一個 GLB 模型（3D）
-- 需要先執行過 0024、0060。0027（編輯紀錄）已執行過的話會一起串接。可以重複執行。

create table if not exists public.street_avatars (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('2d', '3d')),
  path text not null check (char_length(path) <= 200),
  size real not null default 1 check (size between 0.6 and 1.5), -- 1＝和一般角色差不多高
  turn integer not null default 0 check (turn between 0 and 359), -- 3D 模型的正面要轉幾度
  blocked boolean not null default false, -- 管理員停用；重新上傳也不會自動恢復
  updated_at timestamptz not null default now()
);
alter table public.street_avatars enable row level security;
revoke all on public.street_avatars from anon, authenticated; -- 一律透過下面的函式

-- 街上所有人的自訂角色；被停用的只有自己與管理員看得到
create or replace function public.street_avatar_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(public.is_community(), false) then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'name', p.display_name, 'kind', a.kind, 'path', a.path,
      'size', a.size, 'turn', a.turn, 'blocked', a.blocked) order by a.updated_at desc)
    from public.street_avatars a join public.profiles p on p.id = a.user_id
    where not a.blocked or a.user_id = auth.uid() or public.is_admin()
  ), '[]'::jsonb);
end $$;
revoke all on function public.street_avatar_list() from public, anon;
grant execute on function public.street_avatar_list() to authenticated;

create or replace function public.street_avatar_save(p_kind text, p_path text, p_size real default 1, p_turn integer default 0)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null or not coalesce(public.is_community(), false) then raise exception '沒有權限' using errcode = '42501'; end if;
  if exists (select 1 from public.street_avatars a where a.user_id = me and a.blocked) then raise exception '你的自訂角色被管理員停用了'; end if;
  if p_kind is null or p_kind not in ('2d', '3d') or p_path is null or not starts_with(p_path, me || '/')
    or (p_kind = '3d') <> (p_path like '%.glb')
    or not exists (select 1 from storage.objects o where o.bucket_id = 'street-avatars' and o.name = p_path) then
    raise exception '找不到檔案，請重新上傳';
  end if;
  insert into public.street_avatars (user_id, kind, path, size, turn)
  values (me, p_kind, p_path, least(greatest(coalesce(p_size, 1), 0.6), 1.5), mod(mod(coalesce(p_turn, 0), 360) + 360, 360))
  on conflict (user_id) do update set kind = excluded.kind, path = excluded.path, size = excluded.size, turn = excluded.turn, updated_at = now();
end $$;
revoke all on function public.street_avatar_save(text, text, real, integer) from public, anon;
grant execute on function public.street_avatar_save(text, text, real, integer) to authenticated;

-- 換回原本的角色。被停用的紀錄要留著，不然刪掉再上傳就繞過去了
create or replace function public.street_avatar_remove()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.street_avatars where user_id = auth.uid() and not blocked;
end $$;
revoke all on function public.street_avatar_remove() from public, anon;
grant execute on function public.street_avatar_remove() to authenticated;

-- 管理員停用或恢復某個人的自訂角色
create or replace function public.street_avatar_block(p_user uuid, p_blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception '只有管理員可以停用角色' using errcode = '42501'; end if;
  update public.street_avatars set blocked = coalesce(p_blocked, true) where user_id = p_user;
end $$;
revoke all on function public.street_avatar_block(uuid, boolean) from public, anon;
grant execute on function public.street_avatar_block(uuid, boolean) to authenticated;

-- 有人換了角色：通知街上的人重新讀取（只送「有更新」，不送內容）
create or replace function public.street_avatar_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform realtime.send('{}'::jsonb, 'avatar', 'nc-street-chat', true);
  exception when others then null; -- 通知失敗不影響儲存
  end;
  return null;
end $$;
revoke all on function public.street_avatar_changed() from public, anon, authenticated;
drop trigger if exists street_avatar_changed on public.street_avatars;
create trigger street_avatar_changed after insert or update or delete on public.street_avatars
  for each statement execute function public.street_avatar_changed();

/* ---------- 檔案：私人 bucket，單檔 4 MB，路徑是 使用者ID/亂數 ---------- */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('street-avatars', 'street-avatars', false, 4194304, array['image/png', 'image/webp', 'model/gltf-binary'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 每人最多留 5 個檔案，避免佔滿免費空間（換角色時會刪掉舊的）
create or replace function public.can_upload_street_avatar(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_community() and starts_with(p_name, auth.uid() || '/')
    and not exists (select 1 from public.street_avatars a where a.user_id = auth.uid() and a.blocked)
    and (select count(*) from storage.objects o where o.bucket_id = 'street-avatars' and starts_with(o.name, auth.uid() || '/')) < 5
$$;
revoke all on function public.can_upload_street_avatar(text) from public, anon;
grant execute on function public.can_upload_street_avatar(text) to authenticated;

-- 正在使用而且沒被停用的檔案大家看得到；其他的只有自己與管理員
create or replace function public.can_see_street_avatar(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or (public.is_community() and (starts_with(p_name, auth.uid() || '/')
    or exists (select 1 from public.street_avatars a where a.path = p_name and not a.blocked)))
$$;
revoke all on function public.can_see_street_avatar(text) from public, anon;
grant execute on function public.can_see_street_avatar(text) to authenticated;

drop policy if exists "street avatars read" on storage.objects;
create policy "street avatars read" on storage.objects for select to authenticated
  using (bucket_id = 'street-avatars' and public.can_see_street_avatar(name));
drop policy if exists "street avatars upload" on storage.objects;
create policy "street avatars upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'street-avatars' and public.can_upload_street_avatar(name));
drop policy if exists "street avatars delete" on storage.objects;
create policy "street avatars delete" on storage.objects for delete to authenticated
  using (bucket_id = 'street-avatars' and (starts_with(name, (select auth.uid()) || '/') or public.is_admin()));

-- 編輯紀錄（0027）：只記停用與恢復
do $$
begin
  if to_regprocedure('public.write_activity_log()') is not null then
    drop trigger if exists zz_activity_street_avatars on public.street_avatars;
    create trigger zz_activity_street_avatars after update on public.street_avatars
      for each row when (old.blocked is distinct from new.blocked) execute function public.write_activity_log('only', 'user_id,blocked', '');
  end if;
end $$;
