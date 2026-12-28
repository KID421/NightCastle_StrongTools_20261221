-- 0074：收緊沒登入的人能取得的資料與功能
-- 在 0063 之後，於 Supabase SQL Editor 執行（可重複執行）。不會更動任何資料

-- 每日摘要只由排程（cron）和管理員的「立即傳送」（discord_digest_now）呼叫，其他人不能直接叫用
revoke all on function public.discord_daily_digest(boolean) from public, anon, authenticated;

-- 把帳號編號換成名字或 Discord ID 的內部函式，只給其他資料庫函式使用
revoke all on function public.discord_name(uuid) from public, anon, authenticated;
revoke all on function public.discord_mention(uuid) from public, anon, authenticated;

-- 公開報名頁（以 0063 為底）：匯款帳戶登入後才給，和網頁一致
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

-- 執行後三欄都應該是 false
select has_function_privilege('anon', 'public.discord_daily_digest(boolean)', 'execute') as 沒登入可叫用每日摘要,
       has_function_privilege('anon', 'public.discord_name(uuid)', 'execute') as 沒登入可查名字,
       has_function_privilege('anon', 'public.discord_mention(uuid)', 'execute') as 沒登入可查編號;
