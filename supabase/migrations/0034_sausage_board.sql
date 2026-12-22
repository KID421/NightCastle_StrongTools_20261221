-- 香腸排行榜：平台與公開官網共用（訪客也讀得到）。請先執行 0033。可重複執行。
-- 只公開名次、名字與香腸數；不給成員編號、頭像網址（內含 Discord ID）與停留時間。

alter table public.street_stats add column if not exists board_hidden boolean not null default false;

create or replace function public.sausage_board()
returns jsonb language sql stable security definer set search_path = '' as $$
  with ranked as (
    select s.user_id, s.sausages, coalesce(p.display_name, '未命名') as name,
           rank() over (order by s.sausages desc) as rank,
           row_number() over (order by s.sausages desc, s.created_at, s.user_id) as n
    from public.street_stats s
    join public.profiles p on p.id = s.user_id
    where s.sausages > 0 and not s.board_hidden and p.role::text <> 'pending'
  )
  select jsonb_build_object(
    'top', coalesce((
      select jsonb_agg(jsonb_build_object('rank', r.rank, 'name', r.name, 'sausages', r.sausages,
        'me', coalesce(r.user_id = auth.uid(), false)) order by r.n)
      from ranked r where r.n <= 10
    ), '[]'::jsonb),
    -- 自己不在前十名時，另外告訴本人目前第幾名
    'mine', (
      select jsonb_build_object('rank', r.rank, 'name', r.name, 'sausages', r.sausages, 'me', true)
      from ranked r where r.user_id = auth.uid() and r.n > 10
    ),
    'hidden', coalesce((select s.board_hidden from public.street_stats s where s.user_id = auth.uid()), false)
  )
$$;
revoke all on function public.sausage_board() from public;
grant execute on function public.sausage_board() to anon, authenticated;

-- 本人決定要不要出現在排行榜
create or replace function public.set_sausage_board_hidden(p_hidden boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_community() then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  insert into public.street_stats (user_id, board_hidden) values (auth.uid(), coalesce(p_hidden, false))
  on conflict (user_id) do update set board_hidden = excluded.board_hidden;
end $$;
revoke all on function public.set_sausage_board_hidden(boolean) from public, anon;
grant execute on function public.set_sausage_board_hidden(boolean) to authenticated;
