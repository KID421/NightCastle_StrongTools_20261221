-- 0056：圖片縮圖（檔名是「原檔名.thumb」，和原圖放在同一個資料夾）
-- 需要先執行過 0008、0013、0019、0041、0048。可以重複執行
--
-- 1. 看得到原圖的人也看得到縮圖；還沒執行時訪客會看到原圖，不會壞掉
-- 2. 通知設定的「補縮圖」要用的清單（只有管理員）
-- 3. 刪除自己的圖片時，管理員幫忙補的縮圖也能一起刪

create or replace function public.photo_base(p_name text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(p_name, '\.thumb$', '')
$$;
revoke all on function public.photo_base(text) from public;
grant execute on function public.photo_base(text) to anon, authenticated;

/* ---------- 讀取：縮圖跟著原圖的權限 ---------- */

drop policy if exists "public photos read" on storage.objects;
create policy "public photos read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'project-photos' and public.is_public_photo(public.photo_base(name)));

drop policy if exists "work photos public read" on storage.objects;
create policy "work photos public read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'project-photos' and public.is_public_work_photo(public.photo_base(name)));

drop policy if exists "site photos public read" on storage.objects;
create policy "site photos public read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'project-photos' and public.is_public_site_photo(public.photo_base(name)));

/* ---------- 投稿：縮圖不佔 150 張的名額，但一樣不能在審核後偷換 ---------- */

create or replace function public.can_upload_work_photo(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_community() and starts_with(p_name, 'works/' || auth.uid() || '/')
    and not exists (select 1 from public.works w
                    where w.cover = public.photo_base(p_name) or public.photo_base(p_name) = any (w.photos))
    and (select count(*) from storage.objects o
         where o.bucket_id = 'project-photos' and starts_with(o.name, 'works/' || auth.uid() || '/')
           and (o.name like '%.thumb') = (p_name like '%.thumb')) < 150
$$;
revoke all on function public.can_upload_work_photo(text) from public, anon;
grant execute on function public.can_upload_work_photo(text) to authenticated;

/* ---------- 刪除：原圖是自己的，縮圖就能刪 ---------- */

create or replace function public.owns_photo_of_thumb(p_bucket text, p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_name like '%.thumb' and exists (
    select 1 from storage.objects o
    where o.bucket_id = p_bucket and o.name = public.photo_base(p_name) and o.owner_id = auth.uid()::text)
$$;
revoke all on function public.owns_photo_of_thumb(text, text) from public, anon;
grant execute on function public.owns_photo_of_thumb(text, text) to authenticated;

drop policy if exists "thumbs delete with photo" on storage.objects;
create policy "thumbs delete with photo" on storage.objects for delete to authenticated
  using (bucket_id in ('project-photos', 'receipts') and public.owns_photo_of_thumb(bucket_id, name));

/* ---------- 補縮圖清單 ---------- */

-- 白板圖片不會用在列表；GIF 會失去動畫；60 KB 以下本來就很小，都不用補
create or replace function public.photos_without_thumb()
returns table (bucket text, name text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '只有管理員可以補縮圖'; end if;
  return query
    select o.bucket_id::text, o.name::text from storage.objects o
    where o.bucket_id in ('project-photos', 'receipts')
      and o.name not like '%.thumb' and o.name not like 'boards/%'
      and coalesce(o.metadata ->> 'mimetype', '') in ('image/jpeg', 'image/png', 'image/webp')
      and coalesce((o.metadata ->> 'size')::bigint, 0) > 60000
      and not exists (select 1 from storage.objects t where t.bucket_id = o.bucket_id and t.name = o.name || '.thumb')
    order by o.created_at desc
    limit 1000;
end $$;
revoke all on function public.photos_without_thumb() from public, anon;
grant execute on function public.photos_without_thumb() to authenticated;
