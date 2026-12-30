-- 0090：報名費只折抵餐點，不折抵酒水；餐點低消提醒
-- 需先執行 0084、0086，在 Supabase SQL Editor 執行（可重複執行）。執行後不要再跑 0084、0086
-- 不會更動大家點好的餐點；重跑時也不會蓋掉你自己改過的折抵與低消設定

-- 每人餐點低消，空白＝沒有；只提醒，不擋送出。尾牙第一次執行時設為 500
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'projects' and column_name = 'meal_min') then
    return;
  end if;
  alter table public.projects add column meal_min integer check (meal_min between 1 and 1000000);
  update public.projects set meal_min = 500 where reg_slug = 'yearend-2027';
end $$;

-- 每個餐點記錄報名費能不能折抵，也決定算不算進餐點低消。第一次執行時，把尾牙的飲料、酒類、暢飲，以及報名方案帶入的品項設為不折抵
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'menu_items' and column_name = 'offsettable') then
    return;
  end if;
  alter table public.menu_items add column offsettable boolean not null default true;
  -- 一次改好幾十筆，不逐筆寫進編輯紀錄
  alter table public.menu_items disable trigger zz_activity_menu_items;
  update public.menu_items m set offsettable = false
  where m.plan_question is not null
     or (m.project_id in (select id from public.projects where reg_slug = 'yearend-2027')
         and m.category in ('軟性飲料', '綜合酒類', '清酒', '日本燒酎', '大家一起喝', '放題暢飲'));
  alter table public.menu_items enable trigger zz_activity_menu_items;
end $$;

-- 菜單與自己的點餐（以 0086 為底）：每個品項多回傳能不能折抵
create or replace function public.meal_menu(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'open', p.meal_open and (p.meal_deadline is null or p.meal_deadline > now()),
    'deadline', p.meal_deadline,
    'note', p.meal_note,
    'minimum', p.meal_min,
    -- 可以折抵的金額：活動設定可折抵，而且真的有收到錢
    'credit', case when p.meal_offset and r.status = 'paid' then r.amount else 0 end,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'category', m.category, 'name', m.name, 'unit', m.unit,
                                          'price', m.price, 'note', m.note, 'available', m.available, 'offsettable', m.offsettable) order by m.sort, m.created_at, m.id)
      from public.menu_items m
      where m.project_id = p.id
        and (m.available or public.meal_in_plan(m, r)
             or exists (select 1 from public.meal_order_items i where i.item_id = m.id and i.registration_id = r.id))), '[]'::jsonb),
    'order', coalesce((
      select jsonb_object_agg(m.id, greatest(i.qty, case when public.meal_in_plan(m, r) then 1 end))
      from public.menu_items m
      left join public.meal_order_items i on i.item_id = m.id and i.registration_id = r.id
      where m.project_id = p.id and (i.qty is not null or public.meal_in_plan(m, r))), '{}'::jsonb),
    'plan', coalesce((select jsonb_agg(m.id) from public.menu_items m
                      where m.project_id = p.id and public.meal_in_plan(m, r)), '[]'::jsonb),
    'order_note', coalesce(o.note, ''),
    'updated_at', o.updated_at
  )
  from public.registrations r
  join public.projects p on p.id = r.project_id
  left join public.meal_orders o on o.registration_id = r.id
  where r.ticket_token = p_token
    and r.status in ('paid', 'free')
    and (p.meal_open or o.registration_id is not null or public.is_member())
$$;
revoke all on function public.meal_menu(uuid) from public;
grant execute on function public.meal_menu(uuid) to anon, authenticated;

-- 執行後列出尾牙各分類：報名費能不能折抵、各有幾個品項
select m.category as 分類, case when m.offsettable then '可以折抵' else '不折抵' end as 報名費, count(*) as 品項數
from public.menu_items m
join public.projects p on p.id = m.project_id and p.reg_slug = 'yearend-2027'
group by m.category, m.offsettable order by min(m.sort);
