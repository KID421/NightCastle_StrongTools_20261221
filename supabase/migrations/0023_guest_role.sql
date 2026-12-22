-- 0023：新增「一般成員」角色（guest）
-- 新的角色值要先單獨執行並生效，下一個檔案（0024）才能使用，所以這個檔案只有一行。
-- 可以重複執行
alter type public.app_role add value if not exists 'guest' before 'member';
