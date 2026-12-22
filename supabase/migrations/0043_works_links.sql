-- 0043：作品牆不限 Game Jam——一件作品可以放多個平台連結（itch.io、Steam、App Store、Google Play…）
-- 請先執行 0041。可以重複執行，不需要 0042

-- 主要連結仍放在 play_url，其他平台放在 links
alter table public.works add column if not exists links text[] not null default '{}';
alter table public.works drop constraint if exists works_links_check;
alter table public.works add constraint works_links_check check (cardinality(links) <= 5);
grant insert (links), update (links) on public.works to authenticated;

-- 以 0041 為底：檢查 links 的網址，並且改連結也要重新審核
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
  if exists (select 1 from unnest(new.links) x where x is null or x !~ '^https?://\S+$' or length(x) > 500) then
    raise exception '平台連結的網址格式不正確';
  end if;

  if auth.uid() is null then return new; end if; -- 在 SQL Editor 直接操作

  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('works:' || new.author_id, 0));
    if (select count(*) from public.works where author_id = new.author_id and status = 'pending') >= 10 then
      raise exception '你有 10 件作品還在等審核，等審核完再投稿';
    end if;
  elsif new.status = old.status and old.status <> 'pending' and not public.can_review_work(old.author_id)
    and (old.status = 'rejected'
      or (new.title, new.tagline, new.description, new.credits, new.event_name, new.play_url, new.links, new.video_url, new.repo_url, new.cover, new.photos)
         is distinct from
         (old.title, old.tagline, old.description, old.credits, old.event_name, old.play_url, old.links, old.video_url, old.repo_url, old.cover, old.photos)
      -- 活動被刪除時 project_id 會變成空白，不算作者修改
      or (new.project_id is not null and new.project_id is distinct from old.project_id)) then
    new.status := 'pending';
    new.review_note := null;
    new.reviewed_by := null;
    new.reviewed_at := null;
  end if;
  return new;
end $$;

-- 官網清單也回傳連結，用來顯示平台與篩選
create or replace function public.public_work_json(w public.works)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', w.id, 'title', w.title, 'tagline', w.tagline, 'credits', w.credits, 'cover', w.cover,
    'author', (select display_name from public.profiles where id = w.author_id),
    'event', coalesce(p.name, w.event_name), 'event_id', p.id, 'play_url', w.play_url, 'links', w.links)
  from (select 1) one left join public.projects p on p.id = w.project_id and p.is_public
$$;

notify pgrst, 'reload schema';
