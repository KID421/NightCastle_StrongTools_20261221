-- 0039：每日簽到與任務、夜幣商店
-- 請先執行 0025（問卷與投票）、0027（編輯紀錄）、0028（夜幣）、0033（街道紀錄）。可以重複執行
--
-- 任務一律由資料庫依實際紀錄判斷（填過的問卷、投過的票、報到紀錄、街道香腸數），前端不能自己說完成
-- 沒有成員互相轉帳，也不能用真錢買夜幣

do $$ begin
  if to_regclass('public.survey_respondents') is null then raise exception '請先執行 0025_surveys_polls'; end if;
  if to_regprocedure('public.write_activity_log()') is null then raise exception '請先執行 0027_activity_log'; end if;
  if to_regclass('public.coin_wallets') is null then raise exception '請先執行 0028_night_coins'; end if;
  if to_regclass('public.street_stats') is null then raise exception '請先執行 0033_street_stats'; end if;
end $$;

-- ===================== 任務設定（只有一列，管理員可改） =====================
create table if not exists public.quest_settings (
  id boolean primary key default true check (id),
  checkin integer not null default 5 check (checkin between 1 and 10000),
  streak_bonus integer not null default 20 check (streak_bonus between 0 and 10000), -- 每連續 7 天多送
  survey integer not null default 10 check (survey between 0 and 10000), -- 0＝關閉這項任務
  poll integer not null default 3 check (poll between 0 and 10000),
  event integer not null default 30 check (event between 0 and 10000),
  sausage integer not null default 5 check (sausage between 0 and 10000),
  sausage_goal integer not null default 5 check (sausage_goal between 1 and 100),
  daily_cap integer not null default 50 check (daily_cap between 1 and 100000),
  updated_at timestamptz not null default now(),
  -- 上限要裝得下「簽到＋任何一項任務」，不然會有永遠領不到的獎勵
  constraint quest_cap_fits check (daily_cap >= checkin + greatest(streak_bonus, survey, poll, event, sausage))
);
insert into public.quest_settings (id) values (true) on conflict do nothing;

alter table public.quest_settings enable row level security;
drop policy if exists "community read quest settings" on public.quest_settings;
drop policy if exists "admins update quest settings" on public.quest_settings;
create policy "community read quest settings" on public.quest_settings for select to authenticated using (public.is_community());
create policy "admins update quest settings" on public.quest_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.quest_settings from anon, authenticated;
grant select, update on public.quest_settings to authenticated;

-- ===================== 簽到與領取紀錄（只能由函式寫入） =====================
create table if not exists public.coin_checkins (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null, -- 台北時間
  streak integer not null check (streak > 0),
  sausages_base integer not null default 0, -- 簽到當下吃過幾根，用來算今天吃了幾根
  earned integer not null default 0 check (earned >= 0), -- 今天從任務領了多少（含簽到）
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
create table if not exists public.coin_claims (
  user_id uuid not null references public.profiles (id) on delete cascade,
  task text not null check (task in ('survey', 'poll', 'event', 'sausage')),
  ref text not null, -- 問卷、投票、報名的編號；街道香腸是日期
  amount integer not null,
  created_at timestamptz not null default now(),
  primary key (user_id, task, ref)
);
alter table public.coin_checkins enable row level security;
alter table public.coin_claims enable row level security;
drop policy if exists "read own checkins" on public.coin_checkins;
drop policy if exists "read own claims" on public.coin_claims;
create policy "read own checkins" on public.coin_checkins for select to authenticated using (user_id = auth.uid());
create policy "read own claims" on public.coin_claims for select to authenticated using (user_id = auth.uid());
revoke all on public.coin_checkins, public.coin_claims from anon, authenticated;
grant select on public.coin_checkins, public.coin_claims to authenticated;

create or replace function public.taipei_today()
returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Taipei')::date $$;

-- 還沒領的獎勵：30 天內做過、而且沒領過的。只看自己的
create or replace function public.quest_rewards()
returns table (task text, ref text, title text, amount integer, at timestamptz)
language sql stable security definer set search_path = public as $$
  with s as (select * from public.quest_settings where id),
  done as (
    select 'survey'::text as task, r.survey_id::text as ref, v.title, s.survey as amount, r.created_at as at
    from s, public.survey_respondents r join public.surveys v on v.id = r.survey_id
    where r.user_id = auth.uid()
    union all
    select 'poll', p.poll_id::text, v.title, s.poll, p.created_at
    from s, public.poll_votes p join public.polls v on v.id = p.poll_id
    where p.user_id = auth.uid()
    union all
    -- 報名時沒有登入，所以用 Discord 帳號驗證過的 Email 對照；同一個活動只算一次
    select 'event', g.project_id::text, max(j.name), max(s.event), min(g.checked_in_at)
    from s, auth.users u
      join public.registrations g on lower(btrim(g.email)) = lower(u.email)
      join public.projects j on j.id = g.project_id
    where u.id = auth.uid() and u.email_confirmed_at is not null
      and g.checked_in_at is not null and g.status in ('paid', 'free')
    group by g.project_id
    union all
    select 'sausage', c.day::text, '在街道吃香腸', s.sausage, c.created_at
    from s, public.coin_checkins c join public.street_stats t on t.user_id = c.user_id
    where c.user_id = auth.uid() and c.day = public.taipei_today()
      and t.sausages - c.sausages_base >= s.sausage_goal
  )
  select d.task, d.ref, d.title, d.amount, d.at from done d
  where d.amount > 0 and d.at > now() - interval '30 days'
    and not exists (select 1 from public.coin_claims k where k.user_id = auth.uid() and k.task = d.task and k.ref = d.ref)
$$;
revoke all on function public.quest_rewards() from public, anon, authenticated;

-- 任務頁需要的所有資料
create or replace function public.quest_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  d date := public.taipei_today();
  s public.quest_settings;
  c public.coin_checkins;
  v_last public.coin_checkins;
begin
  if me is null or not public.is_community() then raise exception '沒有權限' using errcode = '42501'; end if;
  select * into s from public.quest_settings where id;
  select * into c from public.coin_checkins where user_id = me and day = d;
  select * into v_last from public.coin_checkins where user_id = me and day < d order by day desc limit 1;
  return jsonb_build_object(
    'today', d,
    'checked', c.user_id is not null,
    -- 今天還沒簽到時，昨天有簽就還連著
    'streak', coalesce(c.streak, case when v_last.day = d - 1 then v_last.streak end, 0),
    'earned', coalesce(c.earned, 0),
    'settings', to_jsonb(s) - 'id' - 'updated_at',
    'sausages', case when c.user_id is not null then
      greatest(0, coalesce((select t.sausages from public.street_stats t where t.user_id = me), 0) - c.sausages_base) end,
    'sausage_claimed', exists (select 1 from public.coin_claims k where k.user_id = me and k.task = 'sausage' and k.ref = d::text),
    'rewards', coalesce((select jsonb_agg(to_jsonb(r) order by r.at) from public.quest_rewards() r), '[]'::jsonb),
    'surveys_todo', (
      select count(*) from public.surveys v
      where v.status = 'open' and (v.closes_at is null or v.closes_at > now())
        and (v.audience <> 'staff' or public.is_member())
        and not exists (select 1 from public.survey_respondents r where r.survey_id = v.id and r.user_id = me)),
    'polls_todo', (
      select count(*) from public.polls p
      where public.poll_open(p) and (p.audience = 'community' or public.is_member())
        and not exists (select 1 from public.poll_votes v where v.poll_id = p.id and v.user_id = me))
  );
end $$;
revoke all on function public.quest_status() from public, anon;
grant execute on function public.quest_status() to authenticated;

-- 每日簽到；今天簽過了就什麼都不做
create or replace function public.coin_checkin()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  d date := public.taipei_today();
  s public.quest_settings;
  v_streak integer;
  v_amount integer;
begin
  if me is null or not public.is_community() then raise exception '沒有權限' using errcode = '42501'; end if;
  select * into s from public.quest_settings where id;
  select streak + 1 into v_streak from public.coin_checkins where user_id = me and day = d - 1;
  v_streak := coalesce(v_streak, 1);
  v_amount := s.checkin + case when v_streak % 7 = 0 then s.streak_bonus else 0 end;
  insert into public.coin_checkins (user_id, day, streak, sausages_base, earned)
  values (me, d, v_streak, coalesce((select sausages from public.street_stats where user_id = me), 0), v_amount)
  on conflict do nothing;
  if found then
    perform public.coin_move(me, v_amount, 'checkin', '每日簽到（連續 ' || v_streak || ' 天）');
  end if;
  return public.quest_status();
end $$;
revoke all on function public.coin_checkin() from public, anon;
grant execute on function public.coin_checkin() to authenticated;

-- 領取一項獎勵。還沒簽到會先幫忙簽到；超過今天上限的留到明天領
create or replace function public.quest_claim(p_task text, p_ref text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  d date := public.taipei_today();
  v_earned integer;
  v_cap integer;
  r record;
begin
  perform public.coin_checkin(); -- 同時檢查權限
  -- 鎖住今天這一列，連點或開兩個視窗都不會重複領
  select earned into v_earned from public.coin_checkins where user_id = me and day = d for update;
  select * into r from public.quest_rewards() q where q.task = p_task and q.ref = p_ref;
  if r.task is null then raise exception '這個獎勵領過了，或是還沒完成'; end if;
  select daily_cap into v_cap from public.quest_settings where id;
  if v_earned + r.amount > v_cap then
    raise exception '今天最多領 % 夜幣，%', v_cap,
      case when r.task = 'sausage' then '香腸任務明天會重新開始' else '這個獎勵明天再來領' end;
  end if;
  insert into public.coin_claims (user_id, task, ref, amount) values (me, r.task, r.ref, r.amount);
  update public.coin_checkins set earned = earned + r.amount where user_id = me and day = d;
  -- 明細管理員也看得到，所以投票不寫是哪一個
  perform public.coin_move(me, r.amount, 'quest', case r.task
    when 'survey' then '填問卷'
    when 'poll' then '參加投票'
    when 'event' then left('參加活動：' || r.title, 200)
    else '在街道吃香腸' end);
  return public.quest_status();
end $$;
revoke all on function public.quest_claim(text, text) from public, anon;
grant execute on function public.quest_claim(text, text) to authenticated;

-- ===================== 商店 =====================
create table if not exists public.shop_items (
  id uuid primary key default gen_random_uuid(),
  -- skin：香腸人造型、decor：街道裝飾（這兩種的圖畫在網站程式裡，用 code 對應）
  -- title：稱號（顯示的文字就是名稱）、goods：實體周邊
  kind text not null check (kind in ('skin', 'title', 'decor', 'goods')),
  code text unique,
  name text not null check (length(btrim(name)) between 1 and 40),
  description text check (length(description) <= 500),
  photo text, -- 實體周邊的照片，放在 project-photos 的 shop/ 底下
  price integer not null check (price between 1 and 1000000),
  stock integer check (stock >= 0), -- 總共賣幾份，空白＝不限量
  per_person integer check (per_person >= 1), -- 實體周邊每人最多幾份，空白＝不限；其他種類固定一份
  sold integer not null default 0 check (sold >= 0), -- 由函式維護
  active boolean not null default true,
  sort integer not null default 0,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (kind not in ('skin', 'decor') or code is not null),
  check (kind <> 'title' or length(name) <= 12)
);

create table if not exists public.shop_orders (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.shop_items (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  name text not null, -- 購買當時的名稱與價格
  price integer not null,
  -- owned：虛擬商品，買了就有；pending：周邊待領取；done：已交給本人；cancelled：已取消並退回夜幣
  status text not null check (status in ('owned', 'pending', 'done', 'cancelled')),
  handled_by uuid references public.profiles (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists shop_orders_user_idx on public.shop_orders (user_id, created_at desc);
create index if not exists shop_orders_item_idx on public.shop_orders (item_id);
-- 虛擬商品一人一份
create unique index if not exists shop_orders_owned_key on public.shop_orders (user_id, item_id) where status = 'owned';

-- 目前裝備的外觀；其他人在街道看得到
create table if not exists public.member_looks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  skin_id uuid references public.shop_items (id) on delete set null,
  title_id uuid references public.shop_items (id) on delete set null,
  decor_id uuid references public.shop_items (id) on delete set null,
  decor_x integer,
  updated_at timestamptz not null default now()
);

alter table public.shop_items enable row level security;
alter table public.shop_orders enable row level security;
alter table public.member_looks enable row level security;
drop policy if exists "community read shop" on public.shop_items;
drop policy if exists "admins add shop" on public.shop_items;
drop policy if exists "admins edit shop" on public.shop_items;
drop policy if exists "admins delete shop" on public.shop_items;
drop policy if exists "read own orders" on public.shop_orders;
create policy "community read shop" on public.shop_items for select to authenticated using (public.is_community());
create policy "admins add shop" on public.shop_items for insert to authenticated with check (public.is_admin());
create policy "admins edit shop" on public.shop_items for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins delete shop" on public.shop_items for delete to authenticated using (public.is_admin());
create policy "read own orders" on public.shop_orders for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on public.shop_items, public.shop_orders, public.member_looks from anon, authenticated;
grant select, delete on public.shop_items to authenticated;
-- 種類、代碼與已售數量建立後不能改
grant insert (kind, name, description, photo, price, stock, per_person, active, sort) on public.shop_items to authenticated;
grant update (name, description, photo, price, stock, per_person, active, sort) on public.shop_items to authenticated;
grant select on public.shop_orders to authenticated;

-- 周邊照片：一般成員也看得到
drop policy if exists "community read shop photos" on storage.objects;
create policy "community read shop photos" on storage.objects for select to authenticated
  using (bucket_id = 'project-photos' and name like 'shop/%' and public.is_community());

-- 購買。p_price 是畫面上看到的價格，和現在不同就不成交
create or replace function public.shop_buy(p_item uuid, p_price integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  i public.shop_items;
  v_count integer;
  v_order uuid;
begin
  if me is null or not public.is_community() then raise exception '沒有權限' using errcode = '42501'; end if;
  select * into i from public.shop_items where id = p_item for update; -- 鎖住商品，避免超賣
  if i.id is null or not i.active then raise exception '這個商品已經下架了'; end if;
  if i.price is distinct from p_price then raise exception '價格剛剛改成 % 夜幣，請重新整理後再買', i.price; end if;
  if i.stock is not null and i.sold >= i.stock then raise exception '「%」賣完了', i.name; end if;
  select count(*) into v_count from public.shop_orders where item_id = i.id and user_id = me and status <> 'cancelled';
  if i.kind <> 'goods' and v_count > 0 then raise exception '你已經有「%」了', i.name; end if;
  if i.kind = 'goods' and i.per_person is not null and v_count >= i.per_person then
    raise exception '「%」每人最多換 % 份', i.name, i.per_person;
  end if;
  perform public.coin_move(me, -i.price, 'shop', left('夜幣商店：' || i.name, 200));
  insert into public.shop_orders (item_id, user_id, kind, name, price, status)
  values (i.id, me, i.kind, i.name, i.price, case when i.kind = 'goods' then 'pending' else 'owned' end)
  returning id into v_order;
  update public.shop_items set sold = sold + 1 where id = i.id;
  if i.kind = 'goods' then
    perform public.notify_inbox((select array_agg(id) from public.profiles where role = 'admin'), 'shop',
      coalesce((select display_name from public.profiles where id = me), '有人') || ' 兌換了「' || i.name || '」',
      '請把周邊交給對方，再到商店管理標記已領取', 'coins?tab=admin');
  end if;
  return v_order;
end $$;
revoke all on function public.shop_buy(uuid, integer) from public, anon;
grant execute on function public.shop_buy(uuid, integer) to authenticated;

-- 管理員處理周邊兌換：done＝已交給本人；cancelled＝取消，夜幣全額退回
create or replace function public.shop_handle(p_order uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare o public.shop_orders;
begin
  if not public.is_admin() then raise exception '只有管理員可以處理兌換' using errcode = '42501'; end if;
  if p_status is null or p_status not in ('done', 'cancelled') then raise exception '狀態不正確'; end if;
  -- 先鎖商品再鎖訂單，順序和購買一致
  perform 1 from public.shop_items where id = (select item_id from public.shop_orders where id = p_order) for update;
  select * into o from public.shop_orders where id = p_order for update;
  if o.id is null or o.status <> 'pending' then raise exception '這筆兌換已經處理過了'; end if;
  update public.shop_orders set status = p_status, handled_by = auth.uid(), handled_at = now() where id = o.id;
  if p_status = 'cancelled' then
    update public.shop_items set sold = sold - 1 where id = o.item_id;
    perform public.coin_move(o.user_id, o.price, 'refund', left('取消兌換：' || o.name, 200), auth.uid());
  end if;
  perform public.notify_inbox(array[o.user_id], 'shop',
    case when p_status = 'done' then '「' || o.name || '」已領取' else '「' || o.name || '」的兌換已取消' end,
    case when p_status = 'cancelled' then '已退回 ' || o.price || ' 夜幣' end, 'coins?tab=bag');
end $$;
revoke all on function public.shop_handle(uuid, text) from public, anon;
grant execute on function public.shop_handle(uuid, text) to authenticated;

-- 裝備買過的外觀；p_item 給 null＝卸下該種類
create or replace function public.shop_equip(p_kind text, p_item uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.is_community() then raise exception '沒有權限' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('skin', 'title', 'decor') then raise exception '這種商品不能裝備'; end if;
  if p_item is not null and not exists (
    select 1 from public.shop_orders where user_id = me and item_id = p_item and kind = p_kind and status = 'owned') then
    raise exception '你還沒有這個商品';
  end if;
  insert into public.member_looks (user_id) values (me) on conflict do nothing;
  update public.member_looks set
    skin_id = case when p_kind = 'skin' then p_item else skin_id end,
    title_id = case when p_kind = 'title' then p_item else title_id end,
    decor_id = case when p_kind = 'decor' then p_item else decor_id end,
    -- 第一次擺出來先放在大門到廣場之間，之後可以在街道上搬
    decor_x = case when p_kind = 'decor' and decor_x is null then 300 + floor(random() * 300)::integer else decor_x end,
    updated_at = now()
  where user_id = me;
end $$;
revoke all on function public.shop_equip(text, uuid) from public, anon;
grant execute on function public.shop_equip(text, uuid) to authenticated;

-- 把裝飾搬到街道上的某個位置
create or replace function public.shop_place_decor(p_x integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_community() then raise exception '沒有權限' using errcode = '42501'; end if;
  if p_x is null or p_x not between 20 and 4780 then raise exception '位置不正確'; end if;
  if p_x between 3640 and 3850 then raise exception '這裡要留給街道活動，換個地方擺吧'; end if;
  update public.member_looks set decor_x = p_x, updated_at = now() where user_id = auth.uid() and decor_id is not null;
  if not found then raise exception '你還沒有擺出街道裝飾'; end if;
end $$;
revoke all on function public.shop_place_decor(integer) from public, anon;
grant execute on function public.shop_place_decor(integer) to authenticated;

-- 所有人目前的外觀（街道、個人頁面用）
create or replace function public.street_looks()
returns table (user_id uuid, name text, skin text, title text, decor text, decor_x integer)
language sql stable security definer set search_path = public as $$
  select l.user_id, coalesce(p.display_name, '未命名'), s.code, t.name, d.code, l.decor_x
  from public.member_looks l
  join public.profiles p on p.id = l.user_id and p.role <> 'pending'
  left join public.shop_items s on s.id = l.skin_id
  left join public.shop_items t on t.id = l.title_id
  left join public.shop_items d on d.id = l.decor_id
  where public.is_community() and coalesce(l.skin_id, l.title_id, l.decor_id) is not null
$$;
revoke all on function public.street_looks() from public, anon;
grant execute on function public.street_looks() to authenticated;

-- 開幕商品。已經有的不會重複新增，也不會蓋掉改過的價格
insert into public.shop_items (kind, code, name, description, price, sort, created_by) values
  ('skin', 'pepper', '黑胡椒香腸', '炭烤焦香，灑滿黑胡椒粒', 60, 10, null),
  ('skin', 'cheese', '起司爆漿香腸', '頭頂融化的起司正在往下流', 120, 11, null),
  ('skin', 'octopus', '小章魚香腸', '便當裡的那一隻', 150, 12, null),
  ('skin', 'wrap', '大腸包小腸', '穿著糯米腸外套，夜市限定', 200, 13, null),
  ('skin', 'neon', '霓虹香腸', '會發光、會變色，整條街都看得到你', 300, 14, null),
  ('skin', 'gold', '黃金香腸', '傳說中的那一根', 800, 15, null),
  ('title', 'title-owl', '夜貓子', '名字上方的稱號', 30, 20, null),
  ('title', 'title-believer', '香腸信徒', '名字上方的稱號', 50, 21, null),
  ('title', 'title-boss', '攤位老闆', '名字上方的稱號', 100, 22, null),
  ('title', 'title-legend', '夜城傳說', '名字上方的稱號', 500, 23, null),
  ('decor', 'lantern', '紅燈籠', '擺在街上，會附上你的名字', 80, 30, null),
  ('decor', 'plant', '發財樹', '擺在街上，會附上你的名字', 80, 31, null),
  ('decor', 'cat', '招財貓', '會招手，擺在街上附上你的名字', 150, 32, null),
  ('decor', 'arcade', '大型電玩機台', '螢幕會閃，擺在街上附上你的名字', 250, 33, null),
  ('decor', 'statue', '香腸銅像', '鎮街之寶，擺在街上附上你的名字', 600, 34, null)
on conflict (code) do nothing;

-- ===================== 編輯紀錄 =====================
drop trigger if exists zz_activity_quest_settings on public.quest_settings;
create trigger zz_activity_quest_settings after update on public.quest_settings
  for each row execute function public.write_activity_log('skip', '', '');
drop trigger if exists zz_activity_shop_items on public.shop_items;
create trigger zz_activity_shop_items after insert or update or delete on public.shop_items
  for each row execute function public.write_activity_log('skip', 'sold,sort,code', '');
-- 誰買了什麼不記；只記管理員處理周邊兌換
drop trigger if exists zz_activity_shop_orders on public.shop_orders;
create trigger zz_activity_shop_orders after update on public.shop_orders
  for each row execute function public.write_activity_log('only', 'status', '');
