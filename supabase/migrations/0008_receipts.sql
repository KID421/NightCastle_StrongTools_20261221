-- 記帳附件：收據、發票照片（存在 Supabase Storage 的私人空間 receipts）

alter table public.transactions
  add column if not exists attachments text[] not null default '{}';

-- 私人 bucket：單檔 5 MB 上限，只收圖片
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 權限：開通的夥伴可以看與上傳；只有上傳者本人或管理員可以刪除
drop policy if exists "receipts read" on storage.objects;
create policy "receipts read" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and public.is_member());

drop policy if exists "receipts upload" on storage.objects;
create policy "receipts upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'receipts' and public.is_member());

drop policy if exists "receipts delete" on storage.objects;
create policy "receipts delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'receipts' and (owner_id = auth.uid()::text or public.is_admin()));
