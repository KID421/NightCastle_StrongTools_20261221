-- 0088：夜城名片的頭銜
-- 管理員在「個人頁面」設定自己的頭銜，顯示在夜城名片上。可以重複執行。
-- 只多一個欄位，權限沿用原本的規則（只有管理員能修改 profiles）。沒執行時名片照常使用，頭銜顯示「管理員」。
alter table public.profiles
  add column if not exists card_title text check (card_title is null or length(card_title) between 1 and 24);

notify pgrst, 'reload schema';
