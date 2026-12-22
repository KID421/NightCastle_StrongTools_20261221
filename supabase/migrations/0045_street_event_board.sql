-- 0045：在平台首頁與公開官網顯示夜城街道限時活動（訪客也讀得到）。請先執行 0040。可重複執行
-- 只給名稱、時間、變裝與巨大香腸進度，不給參加的人

create or replace function public.street_event_board()
returns jsonb language sql stable security definer set search_path = '' as $$
  with running as (
    -- 同時有兩場時，以比較晚開始的為準（和 street_event_sync 一致）
    select e.* from public.street_events e
    where e.starts_at <= now() and e.ends_at > now()
    order by e.starts_at desc, e.created_at desc limit 1
  ), coming as (
    select e.* from public.street_events e where e.starts_at > now() order by e.starts_at, e.created_at limit 3
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', x.id, 'name', x.name, 'costume', x.costume, 'goal', x.goal,
    'total', least(x.goal, (select coalesce(sum(p.turns), 0) from public.street_event_people p where p.event_id = x.id)),
    'starts_at', x.starts_at, 'ends_at', x.ends_at, 'live', x.starts_at <= now(),
    -- 幾毫秒後要更新畫面（開始或結束），不受訪客的電腦時鐘影響
    'change_ms', floor(extract(epoch from (case when x.starts_at > now() then x.starts_at else x.ends_at end) - now()) * 1000)
  ) order by x.starts_at), '[]'::jsonb)
  from (select * from running union all select * from coming) x
$$;
revoke all on function public.street_event_board() from public;
grant execute on function public.street_event_board() to anon, authenticated;
