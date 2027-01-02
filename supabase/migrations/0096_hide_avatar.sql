-- 0096：管理員可以把成員頭像換成預設圖（例如有人檢舉盜圖）
-- 需先執行 0027、0081、0095。可以重複執行；之後如果重跑 0027，要再跑一次這個檔案
--
-- 頭像只存 Discord 的圖片網址，成員每次開啟網站都會同步。所以用一個標記加觸發器擋住，
-- 標記還在的時候，不管誰寫入頭像網址都會變成空白，網站就顯示名字第一個字。
-- 權限沿用 profiles 原本的規則：只有管理員能改這個標記。

alter table public.profiles add column if not exists avatar_hidden boolean not null default false;

create or replace function public.keep_avatar_hidden()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.avatar_hidden then new.avatar_url := null; end if;
  return new;
end $$;
drop trigger if exists keep_avatar_hidden on public.profiles;
create trigger keep_avatar_hidden before insert or update on public.profiles
  for each row execute function public.keep_avatar_hidden();

-- 活躍排行、邀請名單、可疑新成員也各存了一份頭像網址，用 Discord ID 對照
create or replace function public.skip_hidden_avatar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.avatar_url is not null
     and exists (select 1 from public.profiles p where p.discord_id = new.discord_id and p.avatar_hidden) then
    new.avatar_url := null;
  end if;
  return new;
end $$;

-- 標記改變時，把其他地方已經存的一起清掉；恢復時讓機器人下次重新查排行上的頭像
create or replace function public.apply_avatar_hidden()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.discord_id is null then return null; end if;
  if new.avatar_hidden then
    update public.discord_people set avatar_url = null where discord_id = new.discord_id and avatar_url is not null;
    update public.project_invites set avatar_url = null where discord_id = new.discord_id and avatar_url is not null;
    update public.discord_newcomers set avatar_url = null where discord_id = new.discord_id and avatar_url is not null;
  else
    update public.discord_people set checked_at = null where discord_id = new.discord_id;
  end if;
  return null;
end $$;
drop trigger if exists apply_avatar_hidden on public.profiles;
create trigger apply_avatar_hidden after update of avatar_hidden on public.profiles
  for each row when (old.avatar_hidden is distinct from new.avatar_hidden) execute function public.apply_avatar_hidden();

do $$ declare t text; begin
  foreach t in array array['discord_people', 'project_invites', 'discord_newcomers'] loop
    execute format('drop trigger if exists skip_hidden_avatar on public.%I', t);
    execute format('create trigger skip_hidden_avatar before insert or update of avatar_url on public.%I for each row execute function public.skip_hidden_avatar()', t);
  end loop;
end $$;

revoke all on function public.keep_avatar_hidden(), public.skip_hidden_avatar(), public.apply_avatar_hidden() from public, anon, authenticated;

-- 編輯紀錄：誰把誰的頭像換掉、什麼時候恢復
drop trigger if exists zz_activity_profiles on public.profiles;
create trigger zz_activity_profiles after insert or update or delete on public.profiles
  for each row execute function public.write_activity_log('only', 'display_name,role,avatar_hidden', '');

notify pgrst, 'reload schema';
