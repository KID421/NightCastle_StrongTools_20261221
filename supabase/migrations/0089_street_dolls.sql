-- 0089：街道的紙娃娃。每個人可以編輯自己的像素角色（髮型、衣服、配件與顏色）
-- 需要先執行過 0024、0060。可以重複執行。沒執行時大家維持系統給的長相，不能編輯。
-- 只存部件代碼與顏色，不能放文字或圖片；網頁不認得的部件會用原本的長相代替，所以之後加新部件不用改資料庫。

create table if not exists public.street_dolls (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  doll jsonb not null check (jsonb_typeof(doll) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.street_dolls enable row level security;
revoke all on public.street_dolls from anon, authenticated; -- 一律透過下面的函式

-- 所有編輯過的人
create or replace function public.street_doll_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(public.is_community(), false) then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', d.user_id, 'doll', d.doll)) from public.street_dolls d), '[]'::jsonb);
end $$;
revoke all on function public.street_doll_list() from public, anon;
grant execute on function public.street_doll_list() to authenticated;

-- 儲存自己的造型；給 null 就換回原本的長相
create or replace function public.street_doll_save(p_doll jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null or not coalesce(public.is_community(), false) then raise exception '沒有權限' using errcode = '42501'; end if;
  if p_doll is null or jsonb_typeof(p_doll) = 'null' then
    delete from public.street_dolls where user_id = me;
    return;
  end if;
  if jsonb_typeof(p_doll) <> 'object' then raise exception '造型的格式不對'; end if;
  -- 只收認得的欄位：六種顏色、九種部件
  if exists (
    select 1 from jsonb_each(p_doll) e
    where jsonb_typeof(e.value) <> 'string'
      or not case
        when e.key in ('skin', 'hair', 'eye', 'coat', 'pants', 'neon') then (e.value #>> '{}') ~ '^#[0-9a-f]{6}$'
        when e.key in ('cut', 'eyes', 'mouth', 'wear', 'bottom', 'head', 'face', 'neck', 'back') then (e.value #>> '{}') ~ '^[a-z]{1,12}$'
        else false
      end
  ) then
    raise exception '造型的格式不對';
  end if;
  insert into public.street_dolls (user_id, doll) values (me, p_doll)
  on conflict (user_id) do update set doll = excluded.doll, updated_at = now();
end $$;
revoke all on function public.street_doll_save(jsonb) from public, anon;
grant execute on function public.street_doll_save(jsonb) to authenticated;

-- 有人換了造型：通知街上的人重新讀取（只送「有更新」，不送內容）
create or replace function public.street_doll_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform realtime.send('{}'::jsonb, 'doll', 'nc-street-chat', true);
  exception when others then null; -- 通知失敗不影響儲存
  end;
  return null;
end $$;
revoke all on function public.street_doll_changed() from public, anon, authenticated;
drop trigger if exists street_doll_changed on public.street_dolls;
create trigger street_doll_changed after insert or update or delete on public.street_dolls
  for each statement execute function public.street_doll_changed();

-- 工具人 AI 的街道說明補上紙娃娃（管理員改過的內容不會動）
do $$
begin
  if to_regclass('public.ai_docs') is not null then
    update public.ai_docs
    set content = content || E'\n\n編輯像素角色：在街道右上角「選單」的「角色」按「編輯像素角色」，可以換髮型、眼睛、衣服、配件和顏色，也能隨機搭配或還原。儲存後街上的人都看得到。'
    where title = '夜城街道小遊戲' and content not like '%編輯像素角色：%';
  end if;
end $$;
