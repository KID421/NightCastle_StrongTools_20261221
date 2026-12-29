-- 0077：「我的報名」與票券頁顯示活動圖片（例如尾牙菜單）
-- 在 0073、0075 之後，於 Supabase SQL Editor 執行（可重複執行）。不會更動任何資料
-- 執行後不要再跑 0073、0075

-- 票券（以 0073 為底）：多回傳活動圖片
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
    'starts_time', to_char(p.starts_time, 'HH24:MI'),
    'ends_time', to_char(p.ends_time, 'HH24:MI'),
    'location', p.location,
    'location_url', p.location_url,
    'notice', p.reg_notice,
    'photos', p.photos,
    'event_page', p.reg_enabled and p.reg_slug is not null, -- 報名頁關閉時不給連結
    'answers', coalesce((
      select jsonb_agg(jsonb_build_object('label', q ->> 'label', 'value', r.answers ->> (q ->> 'id')) order by n)
      from jsonb_array_elements(p.reg_questions) with ordinality as x(q, n)
      where coalesce(r.answers ->> (q ->> 'id'), '') <> ''), '[]'::jsonb),
    'color', p.color,
    'refund_policy', p.reg_refund_policy
  )
  from public.registrations r join public.projects p on p.id = r.project_id
  where r.ticket_token = p_token
$$;

-- 可以讀的照片（以 0075 為底）：報名關閉後，報名的人還是看得到活動圖片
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
    -- 報名關閉後，自己有有效報名的人還是看得到
    or exists (select 1 from public.registrations r join public.projects p on p.id = r.project_id
               where r.user_id = auth.uid() and r.status in ('paid', 'free', 'pending', 'waitlist')
                 and p_name = any (p.photos))
$$;

-- 執行後應該是 true
select pg_get_functiondef('public.registration_ticket(uuid)'::regprocedure) like '%p.photos%' as 票券會顯示活動圖片;
