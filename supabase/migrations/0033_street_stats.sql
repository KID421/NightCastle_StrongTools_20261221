-- 夜城街道的個人紀錄：累計停留時間、吃過幾根香腸。可重複執行。
-- 0032 的流量統計只留一年、只有管理員看得到，所以個人的累計另外存在這裡。

create table if not exists public.street_stats (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  seconds bigint not null default 0 check (seconds >= 0),
  sausages integer not null default 0 check (sausages >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.street_stats enable row level security;
revoke all on public.street_stats from anon, authenticated;
grant select on public.street_stats to authenticated;

-- 只看得到自己的；寫入一律走 street_report()
drop policy if exists "street_stats_select_own" on public.street_stats;
create policy "street_stats_select_own" on public.street_stats
  for select to authenticated using (user_id = auth.uid() and public.is_community());

-- 回報「上次回報之後」多了幾秒、幾根，傳回最新累計。進街道時先用 0, 0 呼叫一次開始計時。
-- 增加的量不能超過距離上次回報的時間，所以同時開兩個視窗不會重複計時，也不能一次灌大數字。
create or replace function public.street_report(p_seconds integer, p_sausages integer)
returns table (seconds bigint, sausages integer)
language plpgsql security definer set search_path = ''
as $$
declare
  elapsed numeric;
  last_at timestamptz;
begin
  if auth.uid() is null or not public.is_community() then
    raise exception '沒有權限' using errcode = '42501';
  end if;

  insert into public.street_stats (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  select s.updated_at into last_at from public.street_stats s where s.user_id = auth.uid() for update;
  elapsed := greatest(0, extract(epoch from clock_timestamp() - last_at));

  return query
  update public.street_stats s set
    -- 多給 2 秒，吸收網路快慢的誤差
    seconds = s.seconds + least(greatest(coalesce(p_seconds, 0), 0), floor(elapsed)::bigint + 2),
    -- 街上有 8 根香腸，每根 30 秒後才會再烤好
    sausages = s.sausages + least(greatest(coalesce(p_sausages, 0), 0), 8 + floor(elapsed * 8 / 30)::bigint)::integer,
    updated_at = clock_timestamp()
  where s.user_id = auth.uid()
  returning s.seconds, s.sausages;
end $$;

revoke all on function public.street_report(integer, integer) from public, anon;
grant execute on function public.street_report(integer, integer) to authenticated;
