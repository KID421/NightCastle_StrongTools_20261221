-- 0079：夥伴核對報名時可以寫內部備註，支援表情符號、@ 標記夥伴、# 標籤
-- 在 0026 之後，於 Supabase SQL Editor 執行（可重複執行）。不會更動現有的報名資料
-- 執行後不要再跑 0026，備註的標籤會搜尋不到

-- 只有夥伴讀得到報名資料表（0011 的規則），報名者的「我的報名」不會回傳這些欄位
alter table public.registrations add column if not exists staff_note text not null default '';
alter table public.registrations add column if not exists tags text[] not null default '{}';
alter table public.registrations add column if not exists mentions uuid[] not null default '{}';
alter table public.registrations drop constraint if exists registrations_staff_note_len;
alter table public.registrations add constraint registrations_staff_note_len check (char_length(staff_note) <= 4000);
create index if not exists registrations_tags_idx on public.registrations using gin (tags);

-- 從備註取出標籤與標記的夥伴
create or replace function public.refresh_reg_note_refs()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.tags := public.text_tags(new.staff_note);
  new.mentions := coalesce((
    select array_agg(x) from unnest(public.text_mentions(new.staff_note)) x
    where exists (select 1 from public.profiles where id = x and role in ('member', 'admin'))
  ), '{}');
  return new;
end $$;
revoke all on function public.refresh_reg_note_refs() from public, anon, authenticated;
drop trigger if exists refresh_reg_note_refs on public.registrations;
create trigger refresh_reg_note_refs before update of staff_note on public.registrations
  for each row execute function public.refresh_reg_note_refs();

-- 被標記的夥伴收到站內通知與 Discord 通知；Discord 訊息只寫活動名稱，不寫報名者是誰
create or replace function public.notify_reg_note()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  added uuid[];
  event text;
  path text := 'projects/' || new.project_id || '?tab=reg&reg=' || new.id;
begin
  added := public.added_ids(new.mentions, old.mentions);
  added := coalesce((select array_agg(x) from unnest(added) x where x is distinct from auth.uid()), '{}');
  if cardinality(added) = 0 then return new; end if;
  select name into event from public.projects where id = new.project_id;
  perform public.notify_inbox(added, 'mention', public.discord_name(auth.uid()) || ' 在報名備註中提到你',
    event || '・' || new.name, path);
  perform public.discord_send('mention', '💬 你在報名備註中被提到了',
    public.discord_mentions(added) || ' 被 ' || public.discord_name(auth.uid()) || ' 在「' || event || '」的報名備註中提到',
    path, 5793266);
  return new;
end $$;
revoke all on function public.notify_reg_note() from public, anon, authenticated;
drop trigger if exists notify_reg_note on public.registrations;
create trigger notify_reg_note after update of staff_note on public.registrations
  for each row execute function public.notify_reg_note();

-- 標籤建議（以 0026 為底）：加上報名備註的標籤；看不到報名資料的人不會拿到
create or replace function public.all_tags()
returns table (tag text, uses bigint) language sql stable security invoker set search_path = public as $$
  select t, count(*) from (
    select unnest(tags) t from public.project_posts
    union all select unnest(tags) from public.todos
    union all select unnest(tags) from public.calendar_events
    union all select unnest(tags) from public.projects
    union all select unnest(tags) from public.surveys
    union all select unnest(tags) from public.polls
    union all select unnest(tags) from public.registrations
  ) s group by t order by count(*) desc, t limit 300
$$;
revoke all on function public.all_tags() from public, anon;
grant execute on function public.all_tags() to authenticated;

-- 全站搜尋（以 0026 為底）：報名可以用備註內容與標籤找
create or replace function public.search_all(q text, lim integer default 6)
returns table (kind text, id text, title text, subtitle text, path text, at timestamptz)
language plpgsql stable security invoker set search_path = public, extensions as $$
declare
  term text := btrim(coalesce(q, ''));
  tag text;
  pat text;
  n integer := greatest(1, least(coalesce(lim, 6), 20));
begin
  if term = '' then return; end if;
  if term ~ '^#' then
    tag := lower(btrim(substr(term, 2)));
    if tag = '' then return; end if;
  else
    pat := '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query (
    select 'project'::text, p.id::text, p.name,
           concat_ws(' · ', case p.status when 'planning' then '籌備中' when 'active' then '進行中' when 'done' then '已結束' else '封存' end,
                     to_char(p.starts_on, 'YYYY/MM/DD'), p.location),
           'projects/' || p.id, p.created_at
    from public.projects p
    where case when tag is not null then exists (select 1 from unnest(p.tags) t where lower(t) = tag)
               else p.name ilike pat or p.description ilike pat or p.location ilike pat end
    order by (p.status = 'archived'), p.starts_on desc nulls last limit n
  ) union all (
    select 'todo', t.id::text, t.title,
           concat_ws(' · ', case t.status when 'todo' then '待處理' when 'doing' then '進行中' else '已完成' end,
                     case when t.due_date is not null then to_char(t.due_date, 'MM/DD') || ' 截止' end),
           'todos?open=' || t.id, t.created_at
    from public.todos t
    where case when tag is not null then exists (select 1 from unnest(t.tags) x where lower(x) = tag)
               else t.title ilike pat or t.description ilike pat end
    order by (t.status = 'done'), t.created_at desc limit n
  ) union all (
    select 'event', e.id::text, e.title,
           concat_ws(' · ', to_char(e.starts_at at time zone 'Asia/Taipei', case when e.all_day then 'YYYY/MM/DD' else 'YYYY/MM/DD HH24:MI' end), e.location),
           'calendar?open=' || e.id, e.starts_at
    from public.calendar_events e
    where case when tag is not null then exists (select 1 from unnest(e.tags) x where lower(x) = tag)
               else e.title ilike pat or e.description ilike pat or e.location ilike pat end
    order by e.starts_at desc limit n
  ) union all (
    select 'post', pp.id::text, pp.title,
           concat_ws(' · ', coalesce(pr.name, '最新消息'), to_char(pp.happened_on, 'YYYY/MM/DD')),
           case when pp.project_id is null then 'news?post=' || pp.id
                else 'projects/' || pp.project_id || '?tab=posts&post=' || pp.id end,
           pp.created_at
    from public.project_posts pp left join public.projects pr on pr.id = pp.project_id
    where case when tag is not null then exists (select 1 from unnest(pp.tags) x where lower(x) = tag)
               else pp.title ilike pat or regexp_replace(pp.body, '<[^>]+>', ' ', 'g') ilike pat end
    order by pp.happened_on desc limit n
  ) union all (
    select 'txn', x.id::text, x.category || ' ' || case when x.kind = 'income' then '+' else '-' end || to_char(x.amount, 'FM999,999,999'),
           concat_ws(' · ', to_char(x.occurred_on, 'YYYY/MM/DD'), x.note),
           'ledger?txn=' || x.id, x.created_at
    from public.transactions x
    where tag is null and (x.category ilike pat or x.note ilike pat or x.project ilike pat)
    order by x.occurred_on desc limit n
  ) union all (
    select 'member', m.id::text, coalesce(m.display_name, '未命名'),
           case m.role when 'admin' then '管理員' when 'member' then '夥伴' when 'guest' then '一般成員' else '待開通' end,
           'todos?who=' || m.id, m.created_at
    from public.profiles m
    where tag is null and m.role <> 'pending' and m.display_name ilike pat
    order by m.display_name limit n
  ) union all (
    select 'equipment', eq.id::text, eq.name,
           concat_ws(' · ', eq.category, eq.code, eq.location,
                     case eq.status when 'maintenance' then '送修中' when 'retired' then '已報廢' end),
           'equipment?item=' || eq.id, eq.created_at
    from public.equipment eq
    where tag is null and (eq.name ilike pat or eq.code ilike pat or eq.category ilike pat or eq.notes ilike pat)
    order by (eq.status = 'retired'), eq.name limit n
  ) union all (
    select 'team', jt.id::text, coalesce(nullif(jt.game_title, ''), jt.name),
           concat_ws(' · ', jt.name, pr.name),
           'projects/' || jt.project_id || '?tab=jam', jt.created_at
    from public.jam_teams jt join public.projects pr on pr.id = jt.project_id
    where tag is null and (jt.name ilike pat or jt.game_title ilike pat or jt.description ilike pat or jt.guests ilike pat)
    order by jt.created_at desc limit n
  ) union all (
    select 'registration', r.id::text, r.name,
           concat_ws(' · ', pr.name, r.ticket_name, r.email),
           'projects/' || r.project_id || '?tab=reg&reg=' || r.id, r.created_at
    from public.registrations r join public.projects pr on pr.id = r.project_id
    where case when tag is not null then exists (select 1 from unnest(r.tags) x where lower(x) = tag)
               else r.name ilike pat or r.email ilike pat or r.phone ilike pat or r.discord ilike pat or r.staff_note ilike pat end
    order by r.created_at desc limit n
  ) union all (
    select 'survey', s.id::text, s.title,
           concat_ws(' · ', case s.status when 'draft' then '草稿' when 'open' then '開放填寫' else '已結束' end,
                     case when s.closes_at is not null then to_char(s.closes_at at time zone 'Asia/Taipei', 'MM/DD HH24:MI') || ' 截止' end),
           case when public.is_member() then 'surveys/' else 's/' end || s.id, s.created_at
    from public.surveys s
    where case when tag is not null then exists (select 1 from unnest(s.tags) x where lower(x) = tag)
               else s.title ilike pat or s.description ilike pat end
    order by s.created_at desc limit n
  ) union all (
    select 'poll', po.id::text, po.title,
           case when public.poll_open(po) then '投票中' else '已截止' end,
           'polls?open=' || po.id, po.created_at
    from public.polls po
    where case when tag is not null then exists (select 1 from unnest(po.tags) x where lower(x) = tag)
               else po.title ilike pat or po.description ilike pat end
    order by po.created_at desc limit n
  );
end $$;
revoke all on function public.search_all(text, integer) from public, anon;
grant execute on function public.search_all(text, integer) to authenticated;

-- 執行後應該是 true
select exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'registrations' and column_name = 'staff_note') as 可以寫報名備註;
