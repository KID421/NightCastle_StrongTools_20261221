-- 0029：夜城街道小遊戲（在線成員與走動同步）
-- 只新增 Supabase Realtime 私人頻道的權限，不會新增資料表，也不會動到既有資料
-- 需要先執行過 0024（is_community）。可以重複執行
--
-- nc-online：誰正在使用平台；nc-street：誰在街上、走到哪裡
-- 一般成員、夥伴、管理員可以使用；待審核帳號與訪客不行

drop policy if exists "community receive street" on realtime.messages;
create policy "community receive street" on realtime.messages for select to authenticated
  using (
    (select realtime.topic()) in ('nc-online', 'nc-street')
    and extension in ('broadcast', 'presence')
    and (select public.is_community())
  );

drop policy if exists "community send street" on realtime.messages;
create policy "community send street" on realtime.messages for insert to authenticated
  with check (
    (select realtime.topic()) in ('nc-online', 'nc-street')
    and extension in ('broadcast', 'presence')
    and (select public.is_community())
  );
