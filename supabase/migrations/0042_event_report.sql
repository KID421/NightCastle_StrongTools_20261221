-- 0042：活動結算報告——活動結束隔天早上，通知管理員與活動負責人報告已整理好
-- 在 0025 之後，於 Supabase SQL Editor 執行（可重複執行）
-- 報告本身由網站即時計算，沒執行這個檔也看得到，只是不會自動通知

-- 已通知過的活動。日期也是鍵值：活動延期後，會在新的日期結束時再通知一次
create table if not exists public.project_report_notices (
  project_id uuid not null references public.projects (id) on delete cascade,
  ended_on date not null,
  sent_at timestamptz not null default now(),
  primary key (project_id, ended_on)
);
-- 只給排程用，網站不能讀寫
alter table public.project_report_notices enable row level security;
revoke all on public.project_report_notices from anon, authenticated;

-- 找出最近 7 天內結束、還沒通知過的活動，每場通知一次
create or replace function public.event_report_notices()
returns integer language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Taipei')::date;
  p record;
  who uuid[];
  regs integer;
  arrived integer;
  net bigint;
  money integer;
  answers integer;
  parts text[];
  n integer := 0;
begin
  for p in
    select id, name, lead_ids, coalesce(ends_on, starts_on) as ended_on
    from public.projects pr
    where coalesce(ends_on, starts_on) between today - 7 and today - 1
      and status <> 'archived'
      and not exists (select 1 from public.project_report_notices x
                      where x.project_id = pr.id and x.ended_on = coalesce(pr.ends_on, pr.starts_on))
  loop
    select count(*), count(checked_in_at) into regs, arrived
    from public.registrations where project_id = p.id and status in ('paid', 'free');
    select count(*), coalesce(sum(case when kind = 'income' then amount else -amount end), 0) into money, net
    from public.transactions where project_id = p.id;
    select count(*) into answers
    from public.survey_responses r join public.surveys s on s.id = r.survey_id where s.project_id = p.id;

    parts := '{}';
    if regs > 0 then parts := parts || format('報名 %s 位，報到 %s 位', regs, arrived); end if;
    if money > 0 then
      parts := parts || ('淨額 ' || case when net < 0 then '-' else '' end || 'NT$ ' || to_char(abs(net), 'FM999,999,999'));
    end if;
    if answers > 0 then parts := parts || format('問卷 %s 份', answers); end if;

    select array_agg(id) into who from public.profiles
    where role = 'admin' or (role = 'member' and id = any (coalesce(p.lead_ids, '{}')));

    insert into public.project_report_notices (project_id, ended_on) values (p.id, p.ended_on);
    perform public.notify_inbox(who, 'event_report', '📊 結算報告整理好了：' || p.name,
      coalesce(nullif(array_to_string(parts, '・'), ''), '目前還沒有報名、收支或問卷資料'),
      'projects/' || p.id || '?tab=report', null);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.event_report_notices() from public, anon, authenticated;

-- 每天早上 10 點（台灣時間）
do $$ begin
  perform cron.schedule('nightcastle-event-report', '0 2 * * *', 'select public.event_report_notices()');
exception when others then raise notice 'cron 排程略過：%', sqlerrm;
end $$;

-- 確認結果：應該顯示 0 2 * * *
select jobname, schedule from cron.job where jobname = 'nightcastle-event-report';
