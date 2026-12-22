-- 0041：作品牆——成員投稿 Game Jam 作品，審核通過後顯示在作品牆與公開官網
-- 請先執行 0030。可以重複執行，不需要 0031～0040
--
-- 誰可以做什麼：
--   一般成員以上：投稿、修改與刪除自己的作品（每人最多 10 件待審核）
--   夥伴：審核別人的作品；管理員：審核所有作品、刪除作品
--   通過後作者再修改內容，會先從官網拿下並重新審核（管理員自己改的除外）

create table if not exists public.works (
  id uuid primary key default gen_random_uuid(),
  author_id uuid default auth.uid() references public.profiles (id) on delete set null,
  title text not null check (length(btrim(title)) between 1 and 80),
  tagline text check (length(tagline) <= 100),
  description text check (length(description) <= 3000),
  credits text check (length(credits) <= 300),        -- 製作團隊，直接寫名字
  project_id uuid references public.projects (id) on delete set null, -- 夜城辦的 Game Jam
  event_name text check (length(event_name) <= 60),   -- 其他地方的 Game Jam，自己填
  play_url text check (play_url ~ '^https?://' and length(play_url) <= 500),
  video_url text check (video_url ~ '^https?://' and length(video_url) <= 500),
  repo_url text check (repo_url ~ '^https?://' and length(repo_url) <= 500),
  cover text,
  photos text[] not null default '{}' check (cardinality(photos) <= 6),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text check (length(review_note) <= 500),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists works_status_idx on public.works (status, reviewed_at desc);
create index if not exists works_author_idx on public.works (author_id);

-- 能不能審核這個人的作品：管理員都可以，夥伴不能審自己的
create or replace function public.can_review_work(p_author uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or (public.is_member() and p_author is distinct from auth.uid())
$$;
revoke all on function public.can_review_work(uuid) from public, anon;
grant execute on function public.can_review_work(uuid) to authenticated;

create or replace function public.guard_work()
returns trigger language plpgsql security definer set search_path = public as $$
declare prefix text := 'works/' || new.author_id || '/';
begin
  new.updated_at := now();

  -- 圖片只能放作者自己的資料夾，避免作品公開時把別的內部圖片一起公開
  if (tg_op = 'INSERT' or new.cover is distinct from old.cover or new.photos is distinct from old.photos)
     and exists (select 1 from unnest(array_append(new.photos, new.cover)) x
                 where x is not null and (prefix is null or not starts_with(x, prefix))) then
    raise exception '圖片路徑不正確';
  end if;

  if auth.uid() is null then return new; end if; -- 在 SQL Editor 直接操作

  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('works:' || new.author_id, 0));
    if (select count(*) from public.works where author_id = new.author_id and status = 'pending') >= 10 then
      raise exception '你有 10 件作品還在等審核，等審核完再投稿';
    end if;
  elsif new.status = old.status and old.status <> 'pending' and not public.can_review_work(old.author_id)
    and (old.status = 'rejected'
      or (new.title, new.tagline, new.description, new.credits, new.event_name, new.play_url, new.video_url, new.repo_url, new.cover, new.photos)
         is distinct from
         (old.title, old.tagline, old.description, old.credits, old.event_name, old.play_url, old.video_url, old.repo_url, old.cover, old.photos)
      -- 活動被刪除時 project_id 會變成空白，不算作者修改
      or (new.project_id is not null and new.project_id is distinct from old.project_id)) then
    new.status := 'pending';
    new.review_note := null;
    new.reviewed_by := null;
    new.reviewed_at := null;
  end if;
  return new;
end $$;
revoke all on function public.guard_work() from public, anon, authenticated;
drop trigger if exists guard_work on public.works;
create trigger guard_work before insert or update on public.works for each row execute function public.guard_work();

-- 權限：狀態與審核欄位不開放直接寫入，只能透過 review_work()
alter table public.works enable row level security;
drop policy if exists "read works" on public.works;
drop policy if exists "submit own works" on public.works;
drop policy if exists "edit own works" on public.works;
drop policy if exists "delete own works" on public.works;
create policy "read works" on public.works for select
  using (public.is_member() or (public.is_community() and (author_id = auth.uid() or status = 'approved')));
create policy "submit own works" on public.works for insert
  with check (public.is_community() and author_id = auth.uid());
create policy "edit own works" on public.works for update
  using (public.is_admin() or (public.is_community() and author_id = auth.uid()))
  with check (public.is_admin() or (public.is_community() and author_id = auth.uid()));
create policy "delete own works" on public.works for delete
  using (public.is_admin() or (public.is_community() and author_id = auth.uid()));

revoke all on public.works from anon, authenticated;
grant select, delete on public.works to authenticated;
grant insert (id, title, tagline, description, credits, project_id, event_name, play_url, video_url, repo_url, cover, photos)
  on public.works to authenticated;
grant update (title, tagline, description, credits, project_id, event_name, play_url, video_url, repo_url, cover, photos)
  on public.works to authenticated;

-- 審核：通過或退回。p_seen 是審核者看到的版本，作者中途改過就要重看
create or replace function public.review_work(p_id uuid, p_approve boolean, p_note text, p_seen timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare w public.works;
begin
  select * into w from public.works where id = p_id for update;
  if w.id is null then raise exception '找不到這件作品，可能已經刪除'; end if;
  if not coalesce(public.can_review_work(w.author_id), false) then raise exception '沒有審核這件作品的權限'; end if;
  if w.updated_at is distinct from p_seen then raise exception '作品剛剛有更新，請重新看過再審核'; end if;
  if p_approve is null then raise exception '請選擇通過或退回'; end if;
  if not p_approve and coalesce(btrim(p_note), '') = '' then raise exception '退回時請寫原因'; end if;
  update public.works
  set status = case when p_approve then 'approved' else 'rejected' end,
      review_note = case when not p_approve then btrim(p_note) end,
      reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_id;
end $$;
revoke all on function public.review_work(uuid, boolean, text, timestamptz) from public, anon;
grant execute on function public.review_work(uuid, boolean, text, timestamptz) to authenticated;

-- 投稿時可以選的夜城 Game Jam：一般成員只看得到公開的活動
create or replace function public.work_events()
returns table (id uuid, name text) language sql stable security definer set search_path = public as $$
  select p.id, p.name from public.projects p
  where p.jam_enabled and public.is_community() and (p.is_public or public.is_member())
  order by p.starts_on desc nulls last, p.created_at desc
$$;
revoke all on function public.work_events() from public, anon;
grant execute on function public.work_events() to authenticated;

-- 站內通知：新投稿（或改完重送）通知可以審核的人；審核結果通知作者
create or replace function public.inbox_work()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status = old.status then return new; end if;
  if new.status = 'pending' then
    perform public.notify_inbox(
      (select array_agg(p.id) from public.profiles p where p.role in ('member', 'admin')),
      'work', '🎮 作品待審核：' || new.title,
      public.discord_name(new.author_id) || case when tg_op = 'INSERT' then ' 投稿到作品牆' else ' 修改後重新送審' end,
      'works?open=' || new.id, new.author_id);
  else
    perform public.notify_inbox(array[new.author_id], 'work',
      case when new.status = 'approved' then '🎉 作品已上架：' else '作品需要修改：' end || new.title,
      case when new.status = 'approved' then '已經顯示在作品牆與夜城官網' else new.review_note end,
      'works?open=' || new.id, new.reviewed_by);
  end if;
  return new;
end $$;
revoke all on function public.inbox_work() from public, anon, authenticated;
drop trigger if exists inbox_work on public.works;
create trigger inbox_work after insert or update on public.works for each row execute function public.inbox_work();

-- ===================== 公開官網 =====================
-- 給訪客的欄位：不含作者 ID、審核資料；活動沒公開就不顯示活動名稱
create or replace function public.public_work_json(w public.works)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', w.id, 'title', w.title, 'tagline', w.tagline, 'credits', w.credits, 'cover', w.cover,
    'author', (select display_name from public.profiles where id = w.author_id),
    'event', coalesce(p.name, w.event_name), 'event_id', p.id)
  from (select 1) one left join public.projects p on p.id = w.project_id and p.is_public
$$;
revoke all on function public.public_work_json(public.works) from public, anon, authenticated;

create or replace function public.public_works(p_limit integer default 200)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.public_work_json(x::public.works) order by x.reviewed_at desc nulls last, x.id), '[]'::jsonb)
  from (select * from public.works where status = 'approved'
        order by reviewed_at desc nulls last, id limit greatest(1, least(coalesce(p_limit, 200), 200))) x
$$;

create or replace function public.public_work(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.public_work_json(w) || jsonb_build_object('description', w.description, 'photos', w.photos,
    'play_url', w.play_url, 'video_url', w.video_url, 'repo_url', w.repo_url)
  from public.works w where w.id = p_id and w.status = 'approved'
$$;
revoke all on function public.public_works(integer), public.public_work(uuid) from public;
grant execute on function public.public_works(integer), public.public_work(uuid) to anon, authenticated;

-- ===================== 圖片 =====================
-- 放在 project-photos/works/作者ID/作品ID/；上架的作品訪客也看得到
create or replace function public.is_public_work_photo(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_name like 'works/%' and exists (
    select 1 from public.works w where w.status = 'approved' and (w.cover = p_name or p_name = any (w.photos)))
$$;
revoke all on function public.is_public_work_photo(text) from public;
grant execute on function public.is_public_work_photo(text) to anon, authenticated;

-- 每人最多 150 張，避免佔滿免費空間；作品正在用的檔名不能重傳，避免審核後偷換圖片
create or replace function public.can_upload_work_photo(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_community() and starts_with(p_name, 'works/' || auth.uid() || '/')
    and not exists (select 1 from public.works w where w.cover = p_name or p_name = any (w.photos))
    and (select count(*) from storage.objects o
         where o.bucket_id = 'project-photos' and starts_with(o.name, 'works/' || auth.uid() || '/')) < 150
$$;
revoke all on function public.can_upload_work_photo(text) from public, anon;
grant execute on function public.can_upload_work_photo(text) to authenticated;

drop policy if exists "work photos public read" on storage.objects;
create policy "work photos public read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'project-photos' and public.is_public_work_photo(name));
drop policy if exists "work photos own read" on storage.objects;
create policy "work photos own read" on storage.objects for select to authenticated
  using (bucket_id = 'project-photos' and starts_with(name, 'works/' || auth.uid() || '/'));
drop policy if exists "work photos upload" on storage.objects;
create policy "work photos upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-photos' and public.can_upload_work_photo(name));

-- 編輯紀錄（有執行 0027 才會記）
do $$
begin
  if to_regprocedure('public.write_activity_log()') is not null then
    drop trigger if exists zz_activity_works on public.works;
    create trigger zz_activity_works after insert or update or delete on public.works
      for each row execute function public.write_activity_log('skip', 'author_id,reviewed_by,reviewed_at', '');
  end if;
end $$;

-- 即時同步
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'works') then
    alter publication supabase_realtime add table public.works;
  end if;
end $$;

-- 讓 API 立刻認得新的資料表與函式
notify pgrst, 'reload schema';
