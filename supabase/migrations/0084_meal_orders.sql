-- 0084：活動點餐——菜單與價格、報名者點餐、費用統計，並放入激安の吉烹酒場的菜單
-- 在 0027、0057 之後，於 Supabase SQL Editor 執行（可重複執行）。不會更動現有的報名資料

-- 活動的點餐設定
alter table public.projects
  add column if not exists meal_open boolean not null default false,
  add column if not exists meal_deadline timestamptz,
  add column if not exists meal_note text,
  add column if not exists meal_offset boolean not null default false; -- 已付的報名費可以折抵餐費

-- 菜單：同一道菜有不同份量就是兩筆，名稱相同
create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  category text not null default '' check (char_length(category) <= 20),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  unit text not null default '' check (char_length(unit) <= 20),
  price integer not null check (price between 0 and 1000000),
  note text not null default '' check (char_length(note) <= 40),
  available boolean not null default true, -- false＝停止點餐，已經點的保留
  sort integer not null default 0,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists menu_items_project_idx on public.menu_items (project_id, sort);

-- 每筆報名的點餐：一筆備註＋多個品項
create table if not exists public.meal_orders (
  registration_id uuid primary key references public.registrations (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  note text not null default '' check (char_length(note) <= 200),
  updated_at timestamptz not null default now()
);
create index if not exists meal_orders_project_idx on public.meal_orders (project_id);
create table if not exists public.meal_order_items (
  registration_id uuid not null references public.meal_orders (registration_id) on delete cascade,
  item_id uuid not null references public.menu_items (id) on delete cascade, -- 有人點的品項由下面的觸發器擋下刪除
  qty integer not null check (qty between 1 and 99),
  primary key (registration_id, item_id)
);
create index if not exists meal_order_items_item_idx on public.meal_order_items (item_id);

alter table public.menu_items enable row level security;
alter table public.meal_orders enable row level security;
alter table public.meal_order_items enable row level security;
revoke all on public.menu_items, public.meal_orders, public.meal_order_items from anon, authenticated;
grant select, insert, update, delete on public.menu_items to authenticated;
-- 點餐只能透過下面的函式寫入
grant select on public.meal_orders, public.meal_order_items to authenticated;
drop policy if exists "members manage menu" on public.menu_items;
drop policy if exists "members read meal orders" on public.meal_orders;
drop policy if exists "members read meal order items" on public.meal_order_items;
create policy "members manage menu" on public.menu_items for all using (public.is_member()) with check (public.is_member());
create policy "members read meal orders" on public.meal_orders for select using (public.is_member());
create policy "members read meal order items" on public.meal_order_items for select using (public.is_member());

-- 已經有人點的品項不能刪除（整個活動一起刪除時不擋）
create or replace function public.menu_items_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.projects where id = old.project_id)
     and exists (select 1 from public.meal_order_items where item_id = old.id) then
    raise exception '「%」已經有人點了，不能刪除；可以改成停止點餐', old.name;
  end if;
  return old;
end $$;
revoke all on function public.menu_items_guard() from public, anon, authenticated;
drop trigger if exists menu_items_guard on public.menu_items;
create trigger menu_items_guard before delete on public.menu_items
  for each row execute function public.menu_items_guard();

-- 拿票券代碼看菜單和自己的點餐。還沒開放、也沒點過餐的回傳 null；夥伴隨時看得到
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
        and (m.available or exists (select 1 from public.meal_order_items i where i.item_id = m.id and i.registration_id = r.id))), '[]'::jsonb),
    'order', coalesce((select jsonb_object_agg(i.item_id, i.qty) from public.meal_order_items i where i.registration_id = r.id), '{}'::jsonb),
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

-- 送出點餐：整份取代。p_items＝[{id, qty}]；p_total 是畫面上的總額，跟目前價格不同就擋下來重看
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

  select count(*), coalesce(sum(m.price::bigint * n.value::integer), 0) into v_count, v_total
  from jsonb_each_text(v_new) n join public.menu_items m on m.id = n.key::uuid and m.project_id = r.project_id;
  if v_count <> (select count(*) from jsonb_object_keys(v_new)) then raise exception '有餐點已經從菜單移除，請重新整理後再點'; end if;

  -- 停止點餐的品項可以維持或減少，不能多點
  select m.name into v_bad
  from jsonb_each_text(v_new) n join public.menu_items m on m.id = n.key::uuid
  left join public.meal_order_items i on i.item_id = m.id and i.registration_id = r.id
  where not m.available and n.value::integer > coalesce(i.qty, 0) limit 1;
  if v_bad is not null then raise exception '「%」已經停止點餐', v_bad; end if;
  if v_total is distinct from p_total then raise exception '菜單價格有更新，請確認新的金額後再送出'; end if;

  delete from public.meal_order_items where registration_id = r.id;
  if v_count = 0 then
    delete from public.meal_orders where registration_id = r.id;
  else
    insert into public.meal_orders (registration_id, project_id, note, updated_at)
    values (r.id, r.project_id, btrim(coalesce(p_note, '')), now())
    on conflict (registration_id) do update set note = excluded.note, updated_at = excluded.updated_at;
    insert into public.meal_order_items (registration_id, item_id, qty) select r.id, n.key::uuid, n.value::integer from jsonb_each_text(v_new) n;
  end if;
  return public.meal_menu(p_token);
end $$;

revoke all on function public.meal_menu(uuid), public.place_meal_order(uuid, jsonb, text, bigint) from public;
grant execute on function public.meal_menu(uuid), public.place_meal_order(uuid, jsonb, text, bigint) to anon, authenticated;

-- 尾牙的菜單（照店家菜單圖片輸入）。已經有菜單就不再放入
do $$
declare v uuid;
begin
  select id into v from public.projects where reg_slug = 'yearend-2027';
  if v is null then
    raise notice '找不到尾牙活動（報名網址 yearend-2027），沒有放入菜單';
  elsif not exists (select 1 from public.menu_items where project_id = v) then
    insert into public.menu_items (project_id, sort, category, name, unit, price, note, available)
    select v, t.* from (values
      (1, '串燒', '鹽烤櫛瓜', '1 串', 58, '可素', true),
      (2, '串燒', '鹽烤櫛瓜', '3 串', 138, '可素', true),
      (3, '串燒', '醬燒中菇串', '1 串', 68, '可素', true),
      (4, '串燒', '醬燒中菇串', '3 串', 188, '可素', true),
      (5, '串燒', '塩烤雞軟骨', '1 串', 58, '', true),
      (6, '串燒', '塩烤雞軟骨', '3 串', 138, '', true),
      (7, '串燒', '塩烤雞腿肉', '1 串', 68, '', true),
      (8, '串燒', '塩烤雞腿肉', '3 串', 188, '', true),
      (9, '串燒', '醬燒雞軟骨', '1 串', 68, '', true),
      (10, '串燒', '醬燒雞軟骨', '3 串', 188, '', true),
      (11, '串燒', '醬燒雞の心', '1 串', 68, '', true),
      (12, '串燒', '醬燒雞の心', '3 串', 188, '', true),
      (13, '串燒', '醬燒雞尾椎', '1 串', 68, '', true),
      (14, '串燒', '醬燒雞尾椎', '3 串', 188, '', true),
      (15, '串燒', '明太子雞肉', '1 串', 68, '', true),
      (16, '串燒', '明太子雞肉', '3 串', 198, '', true),
      (17, '串燒', '醬燒雞腿肉', '1 串', 68, '', true),
      (18, '串燒', '醬燒雞腿肉', '3 串', 198, '', true),
      (19, '串燒', '蜂蜜芥末雞腿肉', '1 串', 78, '', true),
      (20, '串燒', '蜂蜜芥末雞腿肉', '3 串', 218, '', true),
      (21, '串燒', '蔥塩雞腿肉', '1 串', 78, '', true),
      (22, '串燒', '蔥塩雞腿肉', '3 串', 218, '', true),
      (23, '串燒', '泡菜松阪豬', '1 串', 78, '', true),
      (24, '串燒', '泡菜松阪豬', '3 串', 218, '', true),
      (25, '串燒', '豚五花大蔥串', '1 串', 78, '', true),
      (26, '串燒', '豚五花大蔥串', '3 串', 218, '', true),
      (27, '串燒', '培根干貝卷', '1 串', 88, '', true),
      (28, '串燒', '培根干貝卷', '3 串', 238, '', true),
      (29, '串燒', '塩烤牛肋條', '2 串', 168, '牛', true),
      (30, '串燒', '醬燒牛肋條', '2 串', 188, '牛', true),
      (31, '串燒', '和牛橫隔膜串', '2 串', 398, '牛・限定', true),
      (32, '揚物', '揚出豆腐', '份', 98, '可素', true),
      (33, '揚物', '酥炸香絲脆', '份', 158, '', true),
      (34, '揚物', '吉烹龍田の雞唐揚', '份', 158, '', true),
      (35, '揚物', '綜合雞軟骨唐揚', '份', 158, '', true),
      (36, '揚物', '牛蒡天婦羅', '份', 178, '', true),
      (37, '揚物', '松露起司脆薯', '份', 198, '可素', true),
      (38, '揚物', '今日炸三小', '份', 358, '', true),
      (39, '揚物', '名古屋夢幻手羽先（椒鹽）', '小份', 168, '限定', true),
      (40, '揚物', '名古屋夢幻手羽先（椒鹽）', '巨塔', 358, '限定', true),
      (41, '食事', '粉紅烏龍麵', '份', 168, '', true),
      (42, '食事', '火炒豚肉方便麵', '份', 168, '', true),
      (43, '食事', '櫻花蝦炒飯', '份', 188, '', true),
      (44, '食事', '北海道鮭魚炒飯', '份', 188, '', true),
      (45, '炒物、煮物', '塔香烘蛋', '份', 128, '可素', true),
      (46, '炒物、煮物', '沖繩山苦瓜', '份', 158, '', true),
      (47, '炒物、煮物', '松阪豚爆水蓮', '份', 158, '可素', true),
      (48, '炒物、煮物', '櫻花蝦高麗菜', '份', 158, '可素', true),
      (49, '炒物、煮物', '老皮嫩肉', '份', 158, '', true),
      (50, '炒物、煮物', '泡菜豚五花', '份', 168, '', true),
      (51, '炒物、煮物', '今日滷三小', '份', 178, '', true),
      (52, '炒物、煮物', '酒蒸蛤蜊', '份', 228, '', true),
      (53, '炒物、煮物', '蘆筍爆中卷', '份', 288, '', true),
      (54, '鍋物', '石狩味噌鍋', '鍋', 528, '', true),
      (55, '鍋物', '日式相撲鍋', '鍋', 588, '', true),
      (56, '軟性飲料', '可樂', '杯', 50, '', true),
      (57, '軟性飲料', '雪碧', '杯', 50, '', true),
      (58, '軟性飲料', '氣泡水', '杯', 60, '', true),
      (59, '軟性飲料', '可爾必思', '杯', 70, '', true),
      (60, '軟性飲料', '激渴茶－梔香烏龍', '冷', 80, '', true),
      (61, '軟性飲料', '激渴茶－梔香烏龍', '熱', 90, '', true),
      (62, '軟性飲料', '激渴茶－小葉覓紅', '冷', 80, '', true),
      (63, '軟性飲料', '激渴茶－小葉覓紅', '熱', 90, '', true),
      (64, '綜合酒類', '激安のHigh Ball', '原味', 120, '', true),
      (65, '綜合酒類', '激安のHigh Ball', '加厚', 180, '', true),
      (66, '綜合酒類', 'CHOYA 本格梅酒', '杯', 220, '', true),
      (67, '綜合酒類', '梅乃宿白桃酒', '杯', 220, '', true),
      (68, '綜合酒類', '梅乃宿柚子酒', '杯', 220, '', true),
      (69, '綜合酒類', '麒麟一番搾', '瓶', 160, '', true),
      (70, '綜合酒類', '麒麟生啤', '杯', 150, '', true),
      (71, '綜合酒類', '麒麟BAR Beer', '瓶', 120, '', true),
      (72, '綜合酒類', '水蜜桃沙瓦', '杯', 120, '', true),
      (73, '綜合酒類', '葡萄沙瓦', '杯', 120, '', true),
      (74, '清酒', '黑松白鹿', '盅', 200, '溫／冰', true),
      (75, '清酒', '雅乃詩本釀造', '盅', 220, '冰', true),
      (76, '清酒', '慶祝金箔清酒', '盅', 220, '冰', true),
      (77, '日本燒酎', '博多之華燒酎', '杯', 180, '', true),
      (78, '日本燒酎', '天孫降臨燒酎', '杯', 200, '', true),
      (79, '大家一起喝', '黃櫻 櫻花純米吟釀', '300ml', 580, '', true),
      (80, '大家一起喝', '甲子純米吟釀', '300ml', 880, '', true),
      (81, '大家一起喝', '甲子純米吟釀', '720ml', 1880, '', true),
      (82, '大家一起喝', '花之舞吟釀', '720ml', 1680, '', true),
      (83, '大家一起喝', '花之舞吟釀', '1800ml', 3880, '', true),
      (84, '大家一起喝', '久保田 千壽 吟釀', '720ml', 1980, '', true),
      (85, '大家一起喝', '獺祭三割九 純米大吟釀', '720ml', 3680, '', true),
      (86, '大家一起喝', '獺祭二割三 純米大吟釀', '720ml', 4980, '', true),
      (87, '大家一起喝', '百富12年', '700ml', 2400, '', true),
      (88, '大家一起喝', '蘇格登13年', '700ml', 2500, '', true),
      (89, '大家一起喝', '大摩12年', '700ml', 2600, '', true),
      (90, '大家一起喝', '梅乃宿綠茶梅酒', '720ml', 1800, '', true),
      (91, '大家一起喝', '梅乃宿白桃酒', '720ml', 2500, '', true),
      (92, '大家一起喝', '梅乃宿柚子酒', '720ml', 2500, '', true),
      (93, '放題暢飲', '598直走到底喝到飽', '位', 598, '限定 2 小時', false),
      (94, '放題暢飲', 'BAR啤酒暢飲', '位', 398, '限定 18:00～20:00', false),
      (95, '放題暢飲', '軟性飲料暢飲', '位', 299, '限定 2 小時', true),
      (96, '放題暢飲', '麒麟一番搾 六送一（6+1 瓶）', '組', 960, '', true)
    ) as t (sort, category, name, unit, price, note, available);
    update public.projects set
      meal_offset = true, -- 訂金到場可折抵餐費
      meal_note = coalesce(meal_note, '酒水暢飲方案已經在報名時選好，這裡不用再點。')
    where id = v;
  end if;
end $$;

-- 編輯紀錄：記菜單的變動，不記每個人點了什麼（放在匯入菜單之後，匯入時才不會寫入上百筆）
drop trigger if exists zz_activity_menu_items on public.menu_items;
create trigger zz_activity_menu_items after insert or update or delete on public.menu_items
  for each row execute function public.write_activity_log('skip', 'sort', '');

do $$
declare t text;
begin
  foreach t in array array['menu_items', 'meal_orders'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
exception when undefined_object then null;
end $$;

-- 執行後會列出尾牙各分類的品項數
select m.category as 分類, count(*) as 品項數 from public.menu_items m
join public.projects p on p.id = m.project_id where p.reg_slug = 'yearend-2027'
group by m.category order by min(m.sort);
