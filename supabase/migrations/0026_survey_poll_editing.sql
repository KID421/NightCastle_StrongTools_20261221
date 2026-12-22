-- 0026：問卷與投票支援 @ 標記、# 標籤；問卷可以加圖片
-- 請先執行 0025。可以重複執行

alter table public.surveys add column if not exists cover text;
alter table public.surveys add column if not exists tags text[] not null default '{}';
alter table public.surveys add column if not exists mentions uuid[] not null default '{}';
alter table public.polls add column if not exists tags text[] not null default '{}';
alter table public.polls add column if not exists mentions uuid[] not null default '{}';
create index if not exists surveys_tags_idx on public.surveys using gin (tags);
create index if not exists polls_tags_idx on public.polls using gin (tags);

-- ===================== @ 與 # =====================
-- 問卷：從說明、每一題的題目與補充說明取出；投票：從說明與選項取出
create or replace function public.refresh_form_refs()
returns trigger language plpgsql set search_path = public as $$
declare txt text;
begin
  if tg_table_name = 'surveys' then
    select concat_ws(E'\n', new.description, string_agg(concat_ws(E'\n', q ->> 'title', q ->> 'description'), E'\n' order by o))
      into txt from jsonb_array_elements(new.questions) with ordinality x(q, o);
  else
    select concat_ws(E'\n', new.description, string_agg(q ->> 'label', E'\n' order by o))
      into txt from jsonb_array_elements(new.options) with ordinality x(q, o);
  end if;
  new.tags := public.text_tags(txt);
  new.mentions := coalesce((
    select array_agg(x) from unnest(public.text_mentions(txt)) x
    where exists (select 1 from public.profiles where id = x)
  ), '{}');
  return new;
end $$;
drop trigger if exists refresh_survey_refs on public.surveys;
create trigger refresh_survey_refs before insert or update of description, questions on public.surveys
  for each row execute function public.refresh_form_refs();
drop trigger if exists refresh_poll_refs on public.polls;
create trigger refresh_poll_refs before insert or update of description, options on public.polls
  for each row execute function public.refresh_form_refs();

-- 通知：開放問卷、發起投票時通知看得到的人；被 @ 到的人改收「提到你」（草稿不通知，開放後才通知）
create or replace function public.inbox_survey_poll()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  is_survey boolean := tg_table_name = 'surveys';
  label text := case when tg_table_name = 'surveys' then '問卷' else '投票' end;
  path text := case when tg_table_name = 'surveys' then 's/' else 'polls?open=' end || new.id;
  actor uuid := coalesce(auth.uid(), new.created_by);
  just_opened boolean;
  audience uuid[];
  mentioned uuid[];
  pinged uuid[];
begin
  if is_survey then
    if new.status <> 'open' then return new; end if;
    just_opened := tg_op = 'INSERT' or old.status = 'draft';
  else
    if new.closed then return new; end if;
    just_opened := tg_op = 'INSERT';
  end if;

  select array_agg(id) into audience from public.profiles
   where role in ('member', 'admin') or (new.audience in ('public', 'community') and role = 'guest');
  mentioned := case when just_opened then new.mentions else public.added_ids(new.mentions, old.mentions) end;
  -- 看不到這份問卷或投票的人不通知
  select coalesce(array_agg(x), '{}') into mentioned from unnest(mentioned) x where x = any (coalesce(audience, '{}'));

  if just_opened then
    perform public.notify_inbox(public.added_ids(audience, mentioned),
      case when is_survey then 'survey' else 'poll' end,
      case when is_survey then '📝 新問卷：' else '🗳️ 新投票：' end || new.title,
      case when new.closes_at is not null
           then to_char(new.closes_at at time zone 'Asia/Taipei', 'FMMM/FMDD HH24:MI') || ' 截止' end,
      path, new.created_by);
  end if;
  if cardinality(mentioned) > 0 then
    perform public.notify_inbox(mentioned, 'mention', public.discord_name(actor) || ' 在' || label || '中提到你',
      new.title, path, actor);
    pinged := array_remove(mentioned, actor);
    if cardinality(pinged) > 0 then
      perform public.discord_send('mention', '💬 你在' || label || '中被提到了',
        public.discord_mentions(pinged) || ' 被 ' || public.discord_name(actor) || ' 在「' || new.title || '」中提到',
        path, 5793266);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists inbox_survey on public.surveys;
create trigger inbox_survey after insert or update of status, description, questions on public.surveys
  for each row execute function public.inbox_survey_poll();
drop trigger if exists inbox_poll on public.polls;
create trigger inbox_poll after insert or update of description, options on public.polls
  for each row execute function public.inbox_survey_poll();

-- ===================== 圖片 =====================
-- 封面存在 surveys.cover，題目圖片存在 questions[].image，檔案放 project-photos/surveys/問卷ID/
-- 看得到問卷的人才看得到圖片（草稿只有夥伴）
create or replace function public.can_see_survey_photo(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.surveys s
    where p_name like 'surveys/' || s.id || '/%' and s.status <> 'draft'
      and (s.audience = 'public' or (s.audience = 'community' and public.is_community()))
  )
$$;
revoke all on function public.can_see_survey_photo(text) from public;
grant execute on function public.can_see_survey_photo(text) to anon, authenticated;
drop policy if exists "survey photos read" on storage.objects;
create policy "survey photos read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'project-photos' and public.can_see_survey_photo(name));

-- 填答頁多回傳封面
create or replace function public.survey_form(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  s public.surveys;
  v_state text;
begin
  select * into s from public.surveys where id = p_id;
  if s.id is null or s.status = 'draft' and not public.is_member() then
    return null;
  end if;
  if s.audience = 'staff' and not public.is_member() then return jsonb_build_object('state', 'forbidden', 'title', s.title); end if;
  if s.audience = 'community' and not public.is_community() then
    return jsonb_build_object('state', case when auth.uid() is null then 'login' else 'forbidden' end, 'title', s.title);
  end if;
  v_state := case
    when s.status = 'draft' then 'draft'
    when s.status = 'closed' or (s.closes_at is not null and s.closes_at <= now()) then 'closed'
    when s.one_response and auth.uid() is not null
         and exists (select 1 from public.survey_respondents r where r.survey_id = s.id and r.user_id = auth.uid()) then 'done'
    else 'open' end;
  return jsonb_build_object(
    'state', v_state,
    'id', s.id,
    'title', s.title,
    'description', s.description,
    'cover', s.cover,
    'questions', s.questions,
    'anonymous', s.anonymous,
    'audience', s.audience,
    'closes_at', s.closes_at,
    'thank_you', s.thank_you
  );
end $$;
revoke all on function public.survey_form(uuid) from public;
grant execute on function public.survey_form(uuid) to anon, authenticated;

-- ===================== 標籤建議與搜尋 =====================
create or replace function public.all_tags()
returns table (tag text, uses bigint) language sql stable security invoker set search_path = public as $$
  select t, count(*) from (
    select unnest(tags) t from public.project_posts
    union all select unnest(tags) from public.todos
    union all select unnest(tags) from public.calendar_events
    union all select unnest(tags) from public.projects
    union all select unnest(tags) from public.surveys
    union all select unnest(tags) from public.polls
  ) s group by t order by count(*) desc, t limit 300
$$;
revoke all on function public.all_tags() from public, anon;
grant execute on function public.all_tags() to authenticated;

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
    where tag is null and (r.name ilike pat or r.email ilike pat or r.phone ilike pat or r.discord ilike pat)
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


-- 既有內容補上標籤（不會發通知）
update public.surveys set description = description where description like '%#%' or questions::text like '%#%';
update public.polls set description = description where description like '%#%' or options::text like '%#%';
