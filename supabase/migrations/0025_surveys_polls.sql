-- 0025：問卷（類 Google 表單）與投票
-- 請先執行 0023、0024。可以重複執行

-- ===================== 問卷 =====================
-- questions：[{ id, type, title, description?, required?, options?: string[], allow_other?,
--               min?, max?, min_label?, max_label? }]
-- type：short 簡答、long 詳答、single 單選、multiple 複選、dropdown 下拉、scale 線性刻度、
--       rating 星等、nps 推薦分數（0–10）、number 數字、date 日期、email、section 段落說明（不用回答）
create table if not exists public.surveys (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 200),
  description text,
  questions jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  -- public：拿到連結的任何人（不用登入）；community：登入的一般成員以上；staff：只有夥伴
  audience text not null default 'community' check (audience in ('public', 'community', 'staff')),
  anonymous boolean not null default false,
  one_response boolean not null default true,
  closes_at timestamptz,
  thank_you text,
  project_id uuid references public.projects (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists surveys_created_idx on public.surveys (created_at desc);

create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys (id) on delete cascade,
  respondent_id uuid references public.profiles (id) on delete set null,
  answers jsonb not null default '{}'::jsonb,
  duration_sec integer,
  created_at timestamptz not null default now()
);
create index if not exists survey_responses_survey_idx on public.survey_responses (survey_id, created_at);
-- 記名問卷：一人一份（匿名問卷不記錄填答者，改用 survey_respondents 防重複）
create table if not exists public.survey_respondents (
  survey_id uuid not null references public.surveys (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (survey_id, user_id)
);

create or replace function public.touch_survey()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'open' and (tg_op = 'INSERT' or old.status <> 'open') and new.opened_at is null then
    new.opened_at := now();
  end if;
  return new;
end $$;
drop trigger if exists touch_survey on public.surveys;
create trigger touch_survey before insert or update on public.surveys
  for each row execute function public.touch_survey();

alter table public.surveys enable row level security;
alter table public.survey_responses enable row level security;
alter table public.survey_respondents enable row level security;

drop policy if exists "staff manage surveys" on public.surveys;
drop policy if exists "community read open surveys" on public.surveys;
drop policy if exists "staff read responses" on public.survey_responses;
drop policy if exists "staff delete responses" on public.survey_responses;
drop policy if exists "own respondent rows" on public.survey_respondents;

create policy "staff manage surveys" on public.surveys for all using (public.is_member()) with check (public.is_member());
create policy "community read open surveys" on public.surveys for select
  using (public.is_community() and status <> 'draft' and audience in ('public', 'community'));
create policy "staff read responses" on public.survey_responses for select using (public.is_member());
create policy "staff delete responses" on public.survey_responses for delete using (public.is_admin());
create policy "own respondent rows" on public.survey_respondents for select
  using (user_id = auth.uid() or public.is_member());

revoke all on public.surveys, public.survey_responses, public.survey_respondents from anon;
grant select, insert, update, delete on public.surveys to authenticated;
grant select, delete on public.survey_responses to authenticated;
grant select on public.survey_respondents to authenticated;

-- 問卷可不可以填（給填答頁）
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
    'questions', s.questions,
    'anonymous', s.anonymous,
    'audience', s.audience,
    'closes_at', s.closes_at,
    'thank_you', s.thank_you
  );
end $$;
revoke all on function public.survey_form(uuid) from public;
grant execute on function public.survey_form(uuid) to anon, authenticated;

-- 送出問卷：檢查必填、選項、範圍
create or replace function public.submit_survey(p_id uuid, p_answers jsonb, p_duration integer default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  s public.surveys;
  q jsonb;
  qid text;
  qt text;
  v jsonb;
  clean jsonb := '{}'::jsonb;
  num numeric;
  opts jsonb;
  item text;
  rid uuid;
  uid uuid := auth.uid();
begin
  select * into s from public.surveys where id = p_id for share;
  if s.id is null or s.status <> 'open' then raise exception '這份問卷目前沒有開放填寫'; end if;
  if s.closes_at is not null and s.closes_at <= now() then raise exception '這份問卷已經截止'; end if;
  if s.audience = 'staff' and not public.is_member() then raise exception '這份問卷只開放夥伴填寫'; end if;
  if s.audience = 'community' and not public.is_community() then raise exception '請先登入再填寫'; end if;
  if uid is not null and s.one_response
     and exists (select 1 from public.survey_respondents r where r.survey_id = s.id and r.user_id = uid) then
    raise exception '你已經填過這份問卷了';
  end if;
  if octet_length(coalesce(p_answers, '{}')::text) > 200000 then raise exception '回答內容太長'; end if;

  for q in select * from jsonb_array_elements(s.questions) loop
    qid := q ->> 'id';
    qt := q ->> 'type';
    if qt = 'section' then continue; end if;
    v := p_answers -> qid;
    -- 空白視為未回答
    if v is null or v = 'null'::jsonb or v = '""'::jsonb or v = '[]'::jsonb
       or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}') = '') then
      if coalesce((q ->> 'required')::boolean, false) then
        raise exception '請回答「%」', q ->> 'title';
      end if;
      continue;
    end if;
    opts := coalesce(q -> 'options', '[]'::jsonb);
    if qt in ('short', 'long', 'email', 'date') then
      if jsonb_typeof(v) <> 'string' then raise exception '「%」的回答格式不正確', q ->> 'title'; end if;
      if length(v #>> '{}') > (case when qt = 'long' then 5000 else 500 end) then
        raise exception '「%」的回答太長', q ->> 'title';
      end if;
      if qt = 'email' and (v #>> '{}') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
        raise exception '「%」的 Email 格式不正確', q ->> 'title';
      end if;
      if qt = 'date' and (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '「%」的日期格式不正確', q ->> 'title'; end if;
      clean := clean || jsonb_build_object(qid, btrim(v #>> '{}'));
    elsif qt in ('single', 'dropdown') then
      if jsonb_typeof(v) <> 'string' then raise exception '「%」的回答格式不正確', q ->> 'title'; end if;
      item := v #>> '{}';
      if not opts ? item and not (coalesce((q ->> 'allow_other')::boolean, false) and item like '其他：%' and length(item) <= 200) then
        raise exception '「%」請從選項中選擇', q ->> 'title';
      end if;
      clean := clean || jsonb_build_object(qid, item);
    elsif qt = 'multiple' then
      if jsonb_typeof(v) <> 'array' then raise exception '「%」的回答格式不正確', q ->> 'title'; end if;
      for item in select jsonb_array_elements_text(v) loop
        if not opts ? item and not (coalesce((q ->> 'allow_other')::boolean, false) and item like '其他：%' and length(item) <= 200) then
          raise exception '「%」請從選項中選擇', q ->> 'title';
        end if;
      end loop;
      if (q ->> 'max') is not null and jsonb_array_length(v) > (q ->> 'max')::int then
        raise exception '「%」最多選 % 項', q ->> 'title', q ->> 'max';
      end if;
      clean := clean || jsonb_build_object(qid, (select jsonb_agg(distinct x) from jsonb_array_elements_text(v) x));
    elsif qt in ('scale', 'rating', 'nps', 'number') then
      begin
        num := (v #>> '{}')::numeric;
      exception when others then
        raise exception '「%」請填數字', q ->> 'title';
      end;
      if qt = 'nps' and (num < 0 or num > 10 or num <> trunc(num)) then raise exception '「%」請選 0 到 10', q ->> 'title'; end if;
      if qt = 'rating' and (num < 1 or num > coalesce((q ->> 'max')::int, 5) or num <> trunc(num)) then
        raise exception '「%」的分數不正確', q ->> 'title';
      end if;
      if qt = 'scale' and (num < coalesce((q ->> 'min')::int, 1) or num > coalesce((q ->> 'max')::int, 5) or num <> trunc(num)) then
        raise exception '「%」的分數不正確', q ->> 'title';
      end if;
      if qt = 'number' and ((q ->> 'min') is not null and num < (q ->> 'min')::numeric
                            or (q ->> 'max') is not null and num > (q ->> 'max')::numeric) then
        raise exception '「%」超出範圍', q ->> 'title';
      end if;
      clean := clean || jsonb_build_object(qid, num);
    end if;
  end loop;

  insert into public.survey_responses (survey_id, respondent_id, answers, duration_sec)
  values (s.id, case when s.anonymous then null else uid end, clean,
          case when p_duration between 0 and 86400 then p_duration end)
  returning id into rid;
  if uid is not null then
    insert into public.survey_respondents (survey_id, user_id) values (s.id, uid) on conflict do nothing;
  end if;
  return rid;
end $$;
revoke all on function public.submit_survey(uuid, jsonb, integer) from public;
grant execute on function public.submit_survey(uuid, jsonb, integer) to anon, authenticated;

-- 問卷統計：回覆數（清單用）
create or replace function public.survey_counts()
returns table (survey_id uuid, responses bigint, last_at timestamptz)
language sql stable security invoker set search_path = public as $$
  select survey_id, count(*), max(created_at) from public.survey_responses group by survey_id
$$;
grant execute on function public.survey_counts() to authenticated;

-- ===================== 投票 =====================
-- options：[{ id, label }]
create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 200),
  description text,
  options jsonb not null default '[]'::jsonb,
  multi boolean not null default false,
  max_choices integer check (max_choices is null or max_choices >= 1),
  anonymous boolean not null default false,
  -- always：隨時看得到結果；voted：投票後才看得到；closed：截止後才公布
  show_results text not null default 'voted' check (show_results in ('always', 'voted', 'closed')),
  audience text not null default 'community' check (audience in ('community', 'staff')),
  closes_at timestamptz,
  closed boolean not null default false,
  pinned boolean not null default false,
  project_id uuid references public.projects (id) on delete set null,
  vote_count integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists polls_created_idx on public.polls (created_at desc);

create table if not exists public.poll_votes (
  poll_id uuid not null references public.polls (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  option_ids text[] not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

alter table public.polls enable row level security;
alter table public.poll_votes enable row level security;

drop policy if exists "staff manage polls" on public.polls;
drop policy if exists "community read polls" on public.polls;
drop policy if exists "own votes" on public.poll_votes;

create policy "staff manage polls" on public.polls for all using (public.is_member()) with check (public.is_member());
create policy "community read polls" on public.polls for select using (public.is_community() and audience = 'community');
-- 投票內容只看得到自己的；結果用 poll_results()（會依匿名與公布設定處理）
create policy "own votes" on public.poll_votes for select using (user_id = auth.uid());

revoke all on public.polls, public.poll_votes from anon;
grant select, insert, update, delete on public.polls to authenticated;
grant select on public.poll_votes to authenticated;

create or replace function public.poll_open(p public.polls)
returns boolean language sql stable as $$
  select not p.closed and (p.closes_at is null or p.closes_at > now())
$$;

create or replace function public.can_see_poll(p public.polls)
returns boolean language sql stable security definer set search_path = public as $$
  select p.id is not null and (public.is_member() or (p.audience = 'community' and public.is_community()))
$$;

-- 投票（可以改票，截止前有效；傳空陣列＝收回）
create or replace function public.cast_vote(p_poll uuid, p_options text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  p public.polls;
  v_opts text[];
  n integer;
begin
  select * into p from public.polls where id = p_poll for update;
  if not public.can_see_poll(p) then raise exception '找不到這個投票'; end if;
  if not public.poll_open(p) then raise exception '投票已經截止'; end if;
  select array_agg(distinct o) into v_opts from unnest(coalesce(p_options, '{}')) o;
  n := coalesce(cardinality(v_opts), 0);
  if n = 0 then
    delete from public.poll_votes where poll_id = p.id and user_id = auth.uid();
  else
    if exists (select 1 from unnest(v_opts) o
               where not exists (select 1 from jsonb_array_elements(p.options) x where x ->> 'id' = o)) then
      raise exception '選項不存在';
    end if;
    if not p.multi and n > 1 then raise exception '這個投票只能選一項'; end if;
    if p.multi and p.max_choices is not null and n > p.max_choices then raise exception '最多選 % 項', p.max_choices; end if;
    insert into public.poll_votes (poll_id, user_id, option_ids) values (p.id, auth.uid(), v_opts)
    on conflict (poll_id, user_id) do update set option_ids = excluded.option_ids, updated_at = now();
  end if;
  update public.polls set vote_count = (select count(*) from public.poll_votes where poll_id = p.id), updated_at = now()
   where id = p.id;
  return public.poll_results(p.id);
end $$;

-- 投票結果：依公布設定；記名投票會列出誰投了什麼
create or replace function public.poll_results(p_poll uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  p public.polls;
  mine text[];
  visible boolean;
begin
  select * into p from public.polls where id = p_poll;
  if not public.can_see_poll(p) then return null; end if;
  select option_ids into mine from public.poll_votes where poll_id = p.id and user_id = auth.uid();
  visible := public.is_member() or p.show_results = 'always'
    or (p.show_results = 'voted' and (mine is not null or not public.poll_open(p)))
    or (p.show_results = 'closed' and not public.poll_open(p));
  return jsonb_build_object(
    'mine', to_jsonb(coalesce(mine, '{}')),
    'open', public.poll_open(p),
    'visible', visible,
    'total', (select count(*) from public.poll_votes where poll_id = p.id),
    'counts', case when visible then (
      select coalesce(jsonb_object_agg(o ->> 'id', (
        select count(*) from public.poll_votes v where v.poll_id = p.id and (o ->> 'id') = any (v.option_ids))), '{}')
      from jsonb_array_elements(p.options) o) end,
    'voters', case when visible and not p.anonymous then (
      select coalesce(jsonb_object_agg(o ->> 'id', (
        select coalesce(jsonb_agg(v.user_id order by v.created_at), '[]')
        from public.poll_votes v where v.poll_id = p.id and (o ->> 'id') = any (v.option_ids))), '{}')
      from jsonb_array_elements(p.options) o) end
  );
end $$;

revoke all on function public.cast_vote(uuid, text[]), public.poll_results(uuid), public.can_see_poll(public.polls) from public, anon;
grant execute on function public.cast_vote(uuid, text[]), public.poll_results(uuid) to authenticated;

-- ===================== 通知 =====================
-- 開放問卷、發起投票時，通知看得到的人（站內通知）
create or replace function public.inbox_survey_poll()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  who uuid[];
  aud text := new.audience;
begin
  if tg_table_name = 'surveys' then
    if not (new.status = 'open' and (tg_op = 'INSERT' or old.status = 'draft')) then return new; end if;
  elsif tg_op <> 'INSERT' then
    return new;
  end if;
  select array_agg(id) into who from public.profiles
   where role in ('member', 'admin') or (aud in ('public', 'community') and role = 'guest');
  perform public.notify_inbox(who,
    case when tg_table_name = 'surveys' then 'survey' else 'poll' end,
    case when tg_table_name = 'surveys' then '📝 新問卷：' else '🗳️ 新投票：' end || new.title,
    case when new.closes_at is not null
         then to_char(new.closes_at at time zone 'Asia/Taipei', 'FMMM/FMDD HH24:MI') || ' 截止' end,
    case when tg_table_name = 'surveys' then 's/' || new.id else 'polls?open=' || new.id end,
    new.created_by);
  return new;
end $$;
drop trigger if exists inbox_survey on public.surveys;
create trigger inbox_survey after insert or update of status on public.surveys
  for each row execute function public.inbox_survey_poll();
drop trigger if exists inbox_poll on public.polls;
create trigger inbox_poll after insert on public.polls
  for each row execute function public.inbox_survey_poll();

-- 即時同步
do $$
declare t text;
begin
  foreach t in array array['surveys', 'survey_responses', 'polls'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
