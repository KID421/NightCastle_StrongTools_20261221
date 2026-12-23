-- 0051：無限白板
-- 需要先執行過 0027。可以重複執行，不會動到既有資料
-- 夥伴與管理員都能看、能編輯；刪除整個白板只有建立者和管理員可以

create table if not exists public.whiteboards (
  id uuid primary key default gen_random_uuid(),
  title text not null default '未命名白板' check (char_length(btrim(title)) between 1 and 80),
  project_id uuid references public.projects (id) on delete set null, -- 活動刪除後白板仍保留
  preview text check (preview is null or (preview ~ '^data:image/(jpeg|png|webp);base64,' and length(preview) <= 100000)), -- 列表用的小縮圖
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists whiteboards_project_idx on public.whiteboards (project_id);

-- 白板上的每個物件各存一列，兩個人同時改不同物件時不會互相蓋掉
create table if not exists public.whiteboard_elements (
  board_id uuid not null references public.whiteboards (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 100),
  version integer not null,
  nonce bigint not null,
  deleted boolean not null default false, -- 刪掉的物件先留著，避免被別人較舊的畫面加回來
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 1000000),
  updated_at timestamptz not null default now(),
  primary key (board_id, id)
);
create index if not exists whiteboard_elements_updated_idx on public.whiteboard_elements (board_id, updated_at);

alter table public.whiteboards enable row level security;
alter table public.whiteboard_elements enable row level security;

drop policy if exists "members read whiteboards" on public.whiteboards;
create policy "members read whiteboards" on public.whiteboards for select to authenticated using (public.is_member());
drop policy if exists "members add whiteboards" on public.whiteboards;
create policy "members add whiteboards" on public.whiteboards for insert to authenticated
  with check (public.is_member() and created_by = auth.uid());
drop policy if exists "members edit whiteboards" on public.whiteboards;
create policy "members edit whiteboards" on public.whiteboards for update to authenticated
  using (public.is_member()) with check (public.is_member());
drop policy if exists "owners delete whiteboards" on public.whiteboards;
create policy "owners delete whiteboards" on public.whiteboards for delete to authenticated
  using (public.is_admin() or (public.is_member() and created_by = auth.uid()));

revoke all on public.whiteboards, public.whiteboard_elements from anon, authenticated;
grant select, insert, delete on public.whiteboards to authenticated;
grant update (title, project_id, preview) on public.whiteboards to authenticated;
-- 物件只能經由下面兩個函式讀寫

-- 讀取物件。p_since 空白＝整個白板；有值＝那之後有變動的（含刪除的）
create or replace function public.whiteboard_load(p_board uuid, p_since timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception '沒有權限' using errcode = '42501'; end if;
  return jsonb_build_object(
    'at', now(),
    'elements', coalesce((
      select jsonb_agg(e.data) from public.whiteboard_elements e
      where e.board_id = p_board
        and case when p_since is null then not e.deleted else e.updated_at >= p_since end
    ), '[]'::jsonb)
  );
end $$;

-- 儲存物件。版本較新的才會寫入；版本相同時 nonce 小的優先（和白板元件的規則一致，所有人會得到同樣結果）
create or replace function public.whiteboard_save(p_board uuid, p_elements jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception '沒有權限' using errcode = '42501'; end if;

  insert into public.whiteboard_elements as w (board_id, id, version, nonce, deleted, data)
  select distinct on (e ->> 'id') p_board, e ->> 'id', (e ->> 'version')::integer, (e ->> 'versionNonce')::bigint,
         coalesce((e ->> 'isDeleted')::boolean, false), e
  from jsonb_array_elements(p_elements) e
  order by e ->> 'id', (e ->> 'version')::integer desc, (e ->> 'versionNonce')::bigint
  on conflict (board_id, id) do update
    set version = excluded.version, nonce = excluded.nonce, deleted = excluded.deleted, data = excluded.data, updated_at = now()
    where excluded.version > w.version or (excluded.version = w.version and excluded.nonce < w.nonce);

  update public.whiteboards set updated_at = now(), updated_by = auth.uid()
  where id = p_board and (updated_by is distinct from auth.uid() or updated_at < now() - interval '1 minute');

  -- 刪除超過 30 天的物件才真的清掉
  delete from public.whiteboard_elements
  where board_id = p_board and deleted and updated_at < now() - interval '30 days';
end $$;

revoke all on function public.whiteboard_load(uuid, timestamptz), public.whiteboard_save(uuid, jsonb) from public, anon;
grant execute on function public.whiteboard_load(uuid, timestamptz), public.whiteboard_save(uuid, jsonb) to authenticated;

-- 多人同時編輯用的即時頻道（nc-board:白板編號）
drop policy if exists "members receive whiteboard" on realtime.messages;
create policy "members receive whiteboard" on realtime.messages for select to authenticated
  using ((select realtime.topic()) like 'nc-board:%' and extension in ('broadcast', 'presence') and (select public.is_member()));
drop policy if exists "members send whiteboard" on realtime.messages;
create policy "members send whiteboard" on realtime.messages for insert to authenticated
  with check ((select realtime.topic()) like 'nc-board:%' and extension in ('broadcast', 'presence') and (select public.is_member()));

-- 白板圖片放在 project-photos 的 boards/白板編號/。白板刪除後，刪除的人可以清掉裡面所有人上傳的圖片
drop policy if exists "clean deleted whiteboard images" on storage.objects;
create policy "clean deleted whiteboard images" on storage.objects for delete to authenticated
  using (
    bucket_id = 'project-photos' and name like 'boards/%' and public.is_member()
    and not exists (select 1 from public.whiteboards b where b.id::text = split_part(name, '/', 2))
  );

-- 編輯紀錄：只記新增、刪除、改名、換活動，不記畫了什麼
drop trigger if exists zz_activity_whiteboards on public.whiteboards;
create trigger zz_activity_whiteboards after insert or update or delete on public.whiteboards
  for each row execute function public.write_activity_log('only', 'title,project_id', '');
