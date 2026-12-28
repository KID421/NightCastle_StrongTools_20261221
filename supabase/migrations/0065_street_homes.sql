-- 0065：夜城街道的個人大樓
-- 需要先執行過 0061。可以重複執行。
--
-- 大樓和四個區一樣放佈告欄，zone 用大樓的代號（例如 maomao）。改成只檢查格式，之後多蓋幾棟都不用再改資料庫。
-- Discord 的頻道名稱要完全一樣才對得到連結，所以名稱放寬到 40 個字。
alter table public.street_spots drop constraint if exists street_spots_zone_check;
alter table public.street_spots add constraint street_spots_zone_check check (zone ~ '^[a-z][a-z0-9_]{1,19}$');
alter table public.street_spots drop constraint if exists street_spots_name_check;
alter table public.street_spots add constraint street_spots_name_check check (char_length(name) between 1 and 40);
