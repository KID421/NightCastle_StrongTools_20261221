-- 0063：活動地點可以加地圖連結——報名頁、票券、我的報名、官網活動頁點地點就能開地圖
-- 在 0062 之後，於 Supabase SQL Editor 執行（可重複執行）

alter table public.projects add column if not exists location_url text;
alter table public.projects drop constraint if exists projects_location_url_check;
alter table public.projects add constraint projects_location_url_check
  check (location_url is null or location_url ~ '^https?://');

-- 尾牙的 Google 地圖連結（已經填過就不改）
update public.projects set location_url = 'https://maps.app.goo.gl/StMZxwgeEfwK1s9i8'
 where reg_slug = 'yearend-2027' and location_url is null;

-- 公開報名頁（以 0062 為底）
create or replace function public.public_event(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', p.name,
    'starts_on', p.starts_on,
    'ends_on', p.ends_on,
    'location', p.location,
    'location_url', p.location_url,
    'intro', p.reg_intro,
    'color', p.color,
    'deadline', p.reg_deadline,
    'open', p.reg_enabled and (p.reg_deadline is null or p.reg_deadline > now()),
    'waitlist', p.reg_waitlist,
    'questions', p.reg_questions,
    'refund_policy', p.reg_refund_policy,
    'offline_pay', p.reg_offline_pay,
    'pay_method', p.reg_pay_method,
    'pay_days', p.reg_offline_days,
    'transfer_info', case when p.reg_pay_method = 'transfer' then p.reg_transfer_info end,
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

-- 票券頁與我的報名（以 0057 為底）
create or replace function public.registration_ticket(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', r.name,
    'ticket', r.ticket_name,
    'amount', r.amount,
    'discount', r.discount_amount,
    'status', case when r.status = 'pending' and not public.reg_holding(r) then 'expired' else r.status end,
    'pay_before', case when r.status = 'pending' then coalesce(r.hold_until, r.created_at + interval '30 minutes') end,
    'promoted', r.hold_until is not null and r.pay_info is null and r.pay_via <> 'transfer',
    'pay_info', case when r.status = 'pending' then r.pay_info end,
    -- 匯款帳戶只給拿到票券連結的報名者看，不放在公開報名頁
    'transfer', case when r.pay_via = 'transfer' and r.status = 'pending' then jsonb_build_object(
      'info', p.reg_transfer_info, 'last5', r.transfer_last5, 'reported_at', r.transfer_reported_at) end,
    'waitlist_position', case when r.status = 'waitlist' then (
      select count(*) from public.registrations w
      where w.project_id = r.project_id and w.ticket_type_id is not distinct from r.ticket_type_id
        and w.status = 'waitlist' and w.created_at <= r.created_at) end,
    'paid_at', r.paid_at,
    'refunded_at', r.refunded_at,
    'refund_amount', r.refund_amount,
    'refund_status', r.refund_status,
    'refund_method', r.refund_method,
    'checked_in_at', r.checked_in_at,
    'invoice_info', r.invoice,
    'invoice', (select jsonb_build_object('no', i.invoice_no, 'date', i.invoice_date, 'status', i.status,
                                          'random', i.random_number, 'allowance', i.allowance_total)
                from public.invoices i where i.registration_id = r.id and i.status in ('issued', 'void')
                order by i.created_at desc limit 1),
    'invoice_enabled', r.pay_via <> 'transfer' and coalesce((select invoice_enabled from public.app_settings limit 1), true),
    'event', p.name,
    'slug', p.reg_slug,
    'starts_on', p.starts_on,
    'ends_on', p.ends_on,
    'location', p.location,
    'location_url', p.location_url,
    'color', p.color,
    'refund_policy', p.reg_refund_policy
  )
  from public.registrations r join public.projects p on p.id = r.project_id
  where r.ticket_token = p_token
$$;

-- 官網活動頁（以 0019 為底）
create or replace function public.public_project(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
    'location', p.location, 'location_url', p.location_url, 'summary', p.public_summary, 'color', p.color, 'cover', p.cover,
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

-- 執行後會列出已經有地圖連結的活動
select name as 活動, location as 地點, location_url as 地圖連結 from public.projects where location_url is not null;
