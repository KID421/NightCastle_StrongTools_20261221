-- 0091：尾牙只有暢飲方案（放題）不折抵、不計入低消；單點的酒類與軟性飲料改成可以折抵、計入低消
-- 需先執行 0090，在 Supabase SQL Editor 執行（可重複執行；重跑會把尾牙菜單的折抵設定恢復成這個規則）
-- 只改尾牙菜單的設定，不會更動價格和大家點好的餐點

do $$
declare v_project uuid;
begin
  select id into v_project from public.projects where reg_slug = 'yearend-2027';
  if v_project is null then
    raise exception '找不到尾牙活動（reg_slug = yearend-2027）';
  end if;

  -- 一次改好幾十筆，不逐筆寫進編輯紀錄
  alter table public.menu_items disable trigger zz_activity_menu_items;

  -- 「麒麟一番搾 六送一」是整組買瓶裝啤酒，不是暢飲，移到「大家一起喝」
  update public.menu_items set category = '大家一起喝'
  where project_id = v_project and category = '放題暢飲' and name like '麒麟一番搾 六送一%';

  update public.menu_items set offsettable = (plan_question is null and category <> '放題暢飲')
  where project_id = v_project
    and offsettable is distinct from (plan_question is null and category <> '放題暢飲');

  alter table public.menu_items enable trigger zz_activity_menu_items;
end $$;

-- 執行後列出尾牙各分類：只有「放題暢飲」應該是不折抵
select m.category as 分類, case when m.offsettable then '可折抵、計入低消' else '不折抵、不計入低消' end as 報名費與低消, count(*) as 品項數
from public.menu_items m
join public.projects p on p.id = m.project_id and p.reg_slug = 'yearend-2027'
group by m.category, m.offsettable order by min(m.sort);
