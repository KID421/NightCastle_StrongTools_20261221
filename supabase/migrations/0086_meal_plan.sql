-- 0086：點餐自動帶入報名時選的方案（例如酒水暢飲）
-- 需先執行 0084，在 Supabase SQL Editor 執行（可重複執行）。執行後不要再跑 0084
-- 不會改動大家已經點好的餐點；方案是即時計算的，改了報名方案，餐費就跟著變

-- 這個餐點對應到報名表的哪一題、哪些選項；選了的人自動帶入一份
alter table public.menu_items
  add column if not exists plan_question text,
  add column if not exists plan_options text[] not null default '{}';

create or replace function public.meal_in_plan(m public.menu_items, r public.registrations)
returns boolean language sql immutable set search_path = public as $$
  select m.project_id = r.project_id and coalesce((r.answers ->> m.plan_question) = any (m.plan_options), false)
$$;
revoke all on function public.meal_in_plan(public.menu_items, public.registrations) from public, anon, authenticated;

-- 方案已經帶入的那一份不另外存，換方案時才不會留下舊的
create or replace function public.meal_plan_dedupe()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.meal_order_items i
  using public.menu_items m, public.registrations r
  where i.item_id = m.id and i.registration_id = r.id and i.qty <= 1
    and case when tg_table_name = 'menu_items' then m.id = new.id else r.id = new.id end
    and public.meal_in_plan(m, r);
  return null;
end $$;
revoke all on function public.meal_plan_dedupe() from public, anon, authenticated;
drop trigger if exists meal_plan_dedupe on public.menu_items;
create trigger meal_plan_dedupe after update of plan_question, plan_options on public.menu_items
  for each row execute function public.meal_plan_dedupe();
drop trigger if exists meal_plan_dedupe on public.registrations;
create trigger meal_plan_dedupe after update of answers on public.registrations
  for each row when (old.answers is distinct from new.answers) execute function public.meal_plan_dedupe();

-- 有人點了，或有人的報名方案會帶入的品項，不能刪除（以 0084 為底）
create or replace function public.menu_items_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.projects where id = old.project_id)
     and (exists (select 1 from public.meal_order_items where item_id = old.id)
          or exists (select 1 from public.registrations r where r.project_id = old.project_id
                       and r.status in ('paid', 'free') and public.meal_in_plan(old, r))) then
    raise exception '「%」已經有人點了，不能刪除；可以改成停止點餐', old.name;
  end if;
  return old;
end $$;

-- 菜單與自己的點餐（以 0084 為底）：order 含報名方案帶入的那一份，plan 是帶入的品項
create or replace function public.meal_menu(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'open', p.meal_open and (p.meal_deadline is null or p.meal_deadline > now()),
    'deadline', p.meal_deadline,
    'note', p.meal_note,
    -- 可以折抵的金額：活動設定可折抵，而且真的有收到錢
    'credit', case when p.meal_offset and r.status = 'paid' then r.amount else 0 end,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'category', m.category, 'name', m.name, 'unit', m.unit,
                                          'price', m.price, 'note', m.note, 'available', m.available) order by m.sort, m.created_at, m.id)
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

-- 送出點餐（以 0084 為底）：總額含方案帶入的那一份，但那一份不存進點餐
create or replace function public.place_meal_order(p_token uuid, p_items jsonb, p_note text, p_total bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  p public.projects;
  v_staff boolean := coalesce(public.is_member(), false);
  v_new jsonb;
  v_bad text;
  v_count integer;
  v_total bigint;
begin
  -- 鎖住這筆報名，同一個人用兩台裝置同時送出時依序處理
  select * into r from public.registrations where ticket_token = p_token for update;
  if r.id is null then raise exception '找不到這筆報名'; end if;
  if r.status not in ('paid', 'free') then raise exception '報名成功後才能點餐'; end if;
  select * into p from public.projects where id = r.project_id;
  if not v_staff then
    if not p.meal_open then raise exception '目前沒有開放點餐'; end if;
    if p.meal_deadline <= now() then raise exception '點餐已經截止，要更改請聯絡主辦單位'; end if;
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 300 then raise exception '點餐內容格式不正確'; end if;
  if char_length(coalesce(p_note, '')) > 200 then raise exception '備註最多 200 個字'; end if;

  select coalesce(jsonb_object_agg(t.id, t.qty), '{}'::jsonb) into v_new
  from (select x.id, sum(x.qty) as qty from jsonb_to_recordset(p_items) as x(id uuid, qty integer)
        where x.id is not null and x.qty <> 0 group by x.id) t;
  if exists (select 1 from jsonb_each_text(v_new) n where n.value::numeric not between 1 and 99) then raise exception '每個品項最多 99 份'; end if;

  select count(*) into v_count
  from jsonb_object_keys(v_new) k join public.menu_items m on m.id = k::uuid and m.project_id = r.project_id;
  if v_count <> (select count(*) from jsonb_object_keys(v_new)) then raise exception '有餐點已經從菜單移除，請重新整理後再點'; end if;

  -- 停止點餐的品項可以維持或減少，不能多點；報名方案帶入的那一份不算多點
  select m.name into v_bad
  from jsonb_each_text(v_new) n join public.menu_items m on m.id = n.key::uuid
  left join public.meal_order_items i on i.item_id = m.id and i.registration_id = r.id
  where not m.available
    and n.value::integer > greatest(i.qty, case when public.meal_in_plan(m, r) then 1 else 0 end) limit 1;
  if v_bad is not null then raise exception '「%」已經停止點餐', v_bad; end if;

  select coalesce(sum(m.price::bigint * greatest((v_new ->> m.id::text)::integer, case when public.meal_in_plan(m, r) then 1 else 0 end)), 0) into v_total
  from public.menu_items m
  where m.project_id = r.project_id and (v_new ? m.id::text or public.meal_in_plan(m, r));
  if v_total is distinct from p_total then raise exception '菜單價格或報名方案有更新，請確認新的金額後再送出'; end if;

  -- 方案帶入的那一份即時計算，不存
  select coalesce(jsonb_object_agg(n.key, n.value::integer), '{}'::jsonb) into v_new
  from jsonb_each_text(v_new) n join public.menu_items m on m.id = n.key::uuid
  where n.value::integer > case when public.meal_in_plan(m, r) then 1 else 0 end;

  delete from public.meal_order_items where registration_id = r.id;
  if v_new = '{}'::jsonb and btrim(coalesce(p_note, '')) = '' then
    delete from public.meal_orders where registration_id = r.id;
  else
    insert into public.meal_orders (registration_id, project_id, note, updated_at)
    values (r.id, r.project_id, btrim(coalesce(p_note, '')), now())
    on conflict (registration_id) do update set note = excluded.note, updated_at = excluded.updated_at;
    insert into public.meal_order_items (registration_id, item_id, qty)
    select r.id, n.key::uuid, n.value::integer from jsonb_each_text(v_new) n;
  end if;
  return public.meal_menu(p_token);
end $$;

revoke all on function public.meal_menu(uuid), public.place_meal_order(uuid, jsonb, text, bigint) from public;
grant execute on function public.meal_menu(uuid), public.place_meal_order(uuid, jsonb, text, bigint) to anon, authenticated;

drop trigger if exists zz_activity_menu_items on public.menu_items;
create trigger zz_activity_menu_items after insert or update or delete on public.menu_items
  for each row execute function public.write_activity_log('skip', 'sort,plan_question', '');

-- 尾牙：選項裡寫 598、398 的，對應到每位 598、398 的暢飲。已經報名的人選過的舊選項文字也算
-- 已經設定過對應的品項不動
with ev as (
  select id, reg_questions from public.projects where reg_slug = 'yearend-2027'
), opts as (
  select ev.id as project_id, q ->> 'id' as question, o as answer
  from ev, jsonb_array_elements(ev.reg_questions) q, jsonb_array_elements_text(q -> 'options') o
  where q ->> 'type' = 'select'
  union
  select ev.id, q ->> 'id', r.answers ->> (q ->> 'id')
  from ev, jsonb_array_elements(ev.reg_questions) q
  join public.registrations r on true
  where q ->> 'type' = 'select' and r.project_id = ev.id and coalesce(r.answers ->> (q ->> 'id'), '') <> ''
), hit as (
  select m.id, min(opts.question) as question, array_agg(distinct opts.answer) as answers
  from public.menu_items m
  join opts on opts.project_id = m.project_id and opts.answer ~ ('(^|[^0-9])' || m.price || '([^0-9]|$)')
  where m.price in (398, 598) and m.unit = '位' and m.plan_question is null
  group by m.id having count(distinct opts.question) = 1
)
update public.menu_items m set plan_question = hit.question, plan_options = hit.answers from hit where hit.id = m.id;

update public.projects set meal_note = '酒水方案已經照報名時選的加好了，要換方案請聯絡主辦單位。'
where reg_slug = 'yearend-2027' and meal_note = '酒水暢飲方案已經在報名時選好，這裡不用再點。';

-- 執行後列出尾牙會自動帶入的餐點、對應的報名選項、目前有幾位
select m.name as 餐點, m.price as 價格, array_to_string(m.plan_options, '、') as 報名時選了, count(r.id) as 目前人數
from public.menu_items m
join public.projects p on p.id = m.project_id and p.reg_slug = 'yearend-2027'
left join public.registrations r on r.project_id = p.id and r.status in ('paid', 'free') and (r.answers ->> m.plan_question) = any (m.plan_options)
where m.plan_question is not null
group by m.id order by m.price desc;
