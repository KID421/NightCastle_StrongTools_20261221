-- 0078：夥伴核對報名時，可以上傳匯款紀錄
-- 在 0008、0056、0057 之後，於 Supabase SQL Editor 執行（可重複執行）。不會更動現有的報名資料

-- 圖片放在私人空間 receipts 的 registrations/報名編號/，和記帳收據一樣只有夥伴能看與上傳（0008 的規則）
alter table public.registrations add column if not exists transfer_proofs text[] not null default '{}';

-- 別的夥伴上傳的匯款紀錄也能移除，檔案才不會留著佔空間
drop policy if exists "transfer proofs delete" on storage.objects;
create policy "transfer proofs delete" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and name like 'registrations/%' and public.is_member());

-- 執行後應該是 true
select exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'registrations' and column_name = 'transfer_proofs') as 可以上傳匯款紀錄;
