-- 0064：「我的報名」與票券頁顯示活動重要資訊、自己填的回答，以及回到報名頁的連結
-- 在 0063 之後，於 Supabase SQL Editor 執行（可重複執行）

alter table public.projects add column if not exists reg_notice text;

-- 尾牙的重要資訊（已經填過就不改）
update public.projects set reg_notice = $t$時間：2027 年 1 月 16 日（六）18:00 – 20:30，用餐限時 2.5 小時，請準時到場
地址：台北市大安區敦化南路一段 160 巷 47 號 1 樓
報名費 500 元，當天到場可全額折抵用餐費用
報名成功後恕不退費，臨時無法出席也不退費
酒水費用另計$t$
 where reg_slug = 'yearend-2027' and reg_notice is null;

-- 票券頁與我的報名（以 0063 為底）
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
    'notice', p.reg_notice,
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

-- 執行後會列出已經填好重要資訊的活動
select name as 活動, reg_enabled as 已開放報名, reg_notice as 重要資訊 from public.projects where reg_notice is not null;
