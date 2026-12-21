-- 待辦優先度、記帳付款方式、即時同步
alter table public.todos
  add column if not exists priority smallint not null default 0 check (priority between 0 and 3);
  -- 0 無, 1 低, 2 中, 3 高

alter table public.transactions
  add column if not exists payment_method text;

-- 開啟 Supabase Realtime：別人新增或修改時，畫面自動更新
do $$
declare t text;
begin
  foreach t in array array['todos', 'calendar_events', 'transactions'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
