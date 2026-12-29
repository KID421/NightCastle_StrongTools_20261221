-- 0075：活動圖片（菜單、場地照片等），顯示在報名頁與官網活動頁
-- 在 0056、0074 之後，於 Supabase SQL Editor 執行（可重複執行）
-- 執行後不要再跑 0063、0074，圖片會從公開頁面消失

-- 依顯示順序；一般是 project-photos 的檔案，「static:」開頭的是放在網站裡的圖片
alter table public.projects add column if not exists photos text[] not null default '{}';

-- 尾牙菜單：串燒、揚物與食事、炒物煮物與鍋物、清酒燒酎、綜合酒類與放題。已經有圖片時不會更動
update public.projects
set photos = array(select 'static:events/yearend-2027/menu-' || n || '.jpg' from generate_series(1, 5) n order by n)
where reg_slug = 'yearend-2027' and photos = '{}';

-- 公開報名頁（以 0074 為底）：多回傳活動圖片
create or replace function public.public_event(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', p.name,
    'starts_on', p.starts_on,
    'ends_on', p.ends_on,
    'location', p.location,
    'location_url', p.location_url,
    'intro', p.reg_intro,
    'photos', p.photos,
    'color', p.color,
    'deadline', p.reg_deadline,
    'open', p.reg_enabled and (p.reg_deadline is null or p.reg_deadline > now()),
    'waitlist', p.reg_waitlist,
    'questions', p.reg_questions,
    'refund_policy', p.reg_refund_policy,
    'offline_pay', p.reg_offline_pay,
    'pay_method', p.reg_pay_method,
    'pay_days', p.reg_offline_days,
    'transfer_info', case when p.reg_pay_method = 'transfer' and auth.uid() is not null then p.reg_transfer_info end,
    'invoice', p.reg_pay_method <> 'transfer' and coalesce((select invoice_enabled from public.app_settings limit 1), true),
    'has_codes', exists (select 1 from public.discount_codes d where d.project_id = p.id and d.active),
    'tickets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'name', t.name,
        'price', t.price,
        'description', t.description,
        'sale_starts_at', t.sale_starts_at,
        'sale_ends_at', t.sale_ends_at,
        'on_sale', (t.sale_starts_at is null or t.sale_starts_at <= now()) and (t.sale_ends_at is null or t.sale_ends_at > now()),
        'remaining', case when t.capacity is null then null
                          else greatest(t.capacity - public.ticket_taken(t.id), 0) end
      ) order by t.sort, t.price)
      from public.ticket_types t where t.project_id = p.id and t.active
    ), '[]'::jsonb)
  )
  from public.projects p
  where p.reg_slug = lower(p_slug) and p.reg_enabled
$$;

-- 官網活動頁（以 0063 為底）：多回傳活動圖片
create or replace function public.public_project(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
    'location', p.location, 'location_url', p.location_url, 'summary', p.public_summary, 'color', p.color, 'cover', p.cover,
    'photos', p.photos,
    'reg_slug', case when p.reg_enabled and (p.reg_deadline is null or p.reg_deadline > now()) then p.reg_slug end,
    'jam_theme', case when p.jam_enabled and p.jam_theme_revealed then p.jam_theme end,
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object('id', pp.id, 'title', pp.title, 'cover', pp.cover, 'happened_on', pp.happened_on,
        'tags', pp.tags, 'body', left(pp.body, 3000)) order by pp.happened_on desc, pp.created_at desc)
      from public.project_posts pp where pp.project_id = p.id and pp.is_public
    ), '[]'::jsonb),
    'games', case when p.jam_enabled and p.jam_results_public then coalesce((
      select jsonb_agg(g order by (g->>'rank')::int nulls last, g->>'team') from (
        select jsonb_build_object('team', t.name, 'title', t.game_title, 'description', t.description,
          'play_url', t.play_url, 'video_url', t.video_url, 'cover', t.cover,
          'rank', rank() over (order by avg_score desc nulls last)) g
        from public.jam_teams t
        left join lateral (
          select avg(v::numeric) avg_score from public.jam_scores s, jsonb_each_text(s.scores) e(k, v) where s.team_id = t.id
        ) sc on true
        where t.project_id = p.id and t.submitted_at is not null
      ) x
    ), '[]'::jsonb) end)
  from public.projects p
  where p.id = p_id and p.is_public
$$;

-- 訪客可以讀的照片（以 0019 為底）；縮圖由 0056 的規則一併處理
create or replace function public.is_public_photo(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.project_posts pp
    where pp.is_public and (p_name = pp.cover or p_name = any (pp.photos)
      or p_name like coalesce(pp.project_id::text, 'news') || '/' || pp.id || '/%')
  ) or exists (select 1 from public.projects p where p.is_public and p.cover = p_name)
    or exists (select 1 from public.jam_teams t join public.projects p on p.id = t.project_id
               where p.is_public and p.jam_results_public and t.cover = p_name)
    -- 活動圖片：公開到官網，或報名頁開著，訪客就看得到
    or exists (select 1 from public.projects p
               where (p.is_public or (p.reg_enabled and p.reg_slug is not null)) and p_name = any (p.photos))
$$;

-- 執行後應該看到尾牙有 5 張圖片
select name as 活動, cardinality(photos) as 圖片張數 from public.projects where reg_slug = 'yearend-2027';
