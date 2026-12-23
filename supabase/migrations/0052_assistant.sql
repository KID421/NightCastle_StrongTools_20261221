-- 0052：工具人 AI（管理員餵資料，登入的人提問）
-- 需要先執行過 0027、0050。可以重複執行
--
-- 誰能問到什麼由這裡決定，不是靠提示詞請 AI 保密：
-- 問問題時，資料庫只挑出這個人的身份看得到的資料交給 AI，AI 根本拿不到其他內容。
-- ai_begin、ai_finish 只有 Edge Function（service role）能呼叫。

/* ---------- 資料 ---------- */

create table if not exists public.ai_docs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  content text not null check (char_length(btrim(content)) between 1 and 50000),
  -- community＝一般成員以上、staff＝夥伴以上、admin＝只有管理員
  audience text not null default 'admin' check (audience in ('community', 'staff', 'admin')),
  enabled boolean not null default true,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ai_docs enable row level security;
drop policy if exists "admins manage ai docs" on public.ai_docs;
create policy "admins manage ai docs" on public.ai_docs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.ai_docs from anon, authenticated;
grant select, insert, update, delete on public.ai_docs to authenticated;

-- 資料切成小段，提問時只送相關的幾段給 AI。自動產生，網站不能直接讀寫
create table if not exists public.ai_chunks (
  doc_id uuid not null references public.ai_docs (id) on delete cascade,
  seq integer not null,
  body text not null,
  primary key (doc_id, seq)
);
alter table public.ai_chunks enable row level security;
revoke all on public.ai_chunks from anon, authenticated;

create or replace function public.ai_split_doc()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  size constant integer := 450;
  line text;
  piece text;
  buf text := '';
  n integer := 0;
begin
  if tg_op = 'UPDATE' and new.content = old.content then return null; end if;
  delete from public.ai_chunks where doc_id = new.id;
  for line in select btrim(l, E' \t\r') from regexp_split_to_table(new.content, E'\n') l loop
    continue when line = '';
    -- 一行太長就硬切
    while line <> '' loop
      piece := left(line, size);
      line := substr(line, size + 1);
      if buf <> '' and char_length(buf) + char_length(piece) > size then
        n := n + 1;
        insert into public.ai_chunks values (new.id, n, buf);
        buf := '';
      end if;
      buf := case when buf = '' then piece else buf || E'\n' || piece end;
    end loop;
  end loop;
  if buf <> '' then insert into public.ai_chunks values (new.id, n + 1, buf); end if;
  return null;
end $$;
drop trigger if exists ai_docs_split on public.ai_docs;
create trigger ai_docs_split after insert or update on public.ai_docs
  for each row execute function public.ai_split_doc();

create or replace function public.ai_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists ai_docs_touch on public.ai_docs;
create trigger ai_docs_touch before update on public.ai_docs for each row execute function public.ai_touch();

/* ---------- 設定 ---------- */

create table if not exists public.ai_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  instructions text not null default '' check (char_length(instructions) <= 1000), -- 管理員補充的回答方式
  user_daily integer not null default 15 check (user_daily between 1 and 200), -- 每人每天幾題，管理員不受限
  total_daily integer not null default 120 check (total_daily between 1 and 10000) -- 全站每天幾題，含管理員
);
insert into public.ai_settings (id) values (true) on conflict do nothing;
alter table public.ai_settings enable row level security;
drop policy if exists "admins read ai settings" on public.ai_settings;
create policy "admins read ai settings" on public.ai_settings for select to authenticated using (public.is_admin());
drop policy if exists "admins update ai settings" on public.ai_settings;
create policy "admins update ai settings" on public.ai_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.ai_settings from anon, authenticated;
grant select, update on public.ai_settings to authenticated;

/* ---------- 提問紀錄與用量 ---------- */

create table if not exists public.ai_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  conversation uuid not null,
  question text not null check (char_length(question) between 1 and 500),
  answer text,
  sources text[] not null default '{}', -- 用到的資料標題
  status text not null default 'pending' check (status in ('pending', 'answered', 'unanswered', 'failed')),
  audience text not null, -- 用哪個身份的資料回答
  feedback smallint check (feedback in (-1, 1)),
  created_at timestamptz not null default now()
);
create index if not exists ai_questions_user_idx on public.ai_questions (user_id, conversation, created_at);
create index if not exists ai_questions_at_idx on public.ai_questions (created_at desc);
alter table public.ai_questions enable row level security;
drop policy if exists "read own ai questions" on public.ai_questions;
create policy "read own ai questions" on public.ai_questions for select to authenticated using (user_id = auth.uid());
drop policy if exists "delete own ai questions" on public.ai_questions;
create policy "delete own ai questions" on public.ai_questions for delete to authenticated using (user_id = auth.uid());
revoke all on public.ai_questions from anon, authenticated;
grant select, delete on public.ai_questions to authenticated;

-- 用量另外記，刪掉對話也不會把次數加回來
create table if not exists public.ai_usage (
  day date not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  n integer not null default 0,
  primary key (day, user_id)
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create or replace function public.ai_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Taipei')::date
$$;

/* ---------- 找相關資料 ---------- */

-- 中文沒有空格，所以切成兩個字一組；英文與數字以整個字為單位
create or replace function public.ai_terms(t text)
returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct w), '{}') from (
    select m[1] w from regexp_matches(lower(t), '([a-z0-9]{2,})', 'g') m
    union all
    select case when char_length(m[1]) = 1 then m[1] else substr(m[1], i, 2) end
    from regexp_matches(t, '([\u3040-\u30ff\u3400-\u9fff]+)', 'g') m,
      generate_series(1, greatest(char_length(m[1]) - 1, 1)) i
  ) x
  where w <> all (array['什麼', '怎麼', '如何', '可以', '請問', '我們', '你們', '有沒', '沒有', '是否', '哪裡', '多少', '一下', '告訴', '訴我', '想問'])
$$;

-- 只看 p_audiences 裡的資料；全部加起來不長就整份給，太長才挑最相關的段落
create or replace function public.ai_find(p_question text, p_previous text, p_audiences text[], p_budget integer)
returns table (title text, body text)
language sql stable security definer set search_path = '' as $$
  with c as materialized (
    select d.id, d.title, k.seq, k.body, lower(d.title) t, lower(k.body) b
    from public.ai_docs d join public.ai_chunks k on k.doc_id = d.id
    where d.enabled and d.audience = any (p_audiences)
  ),
  terms as (
    select w, max(weight) weight from (
      select unnest(public.ai_terms(p_question)) w, 1.0 weight
      union all
      select unnest(public.ai_terms(coalesce(p_previous, ''))), 0.35 -- 「那費用呢」這種追問要靠上一題
    ) x group by w
  ),
  hits as (
    select c.id, c.seq, terms.w, terms.weight,
      (strpos(c.b, terms.w) > 0)::integer + 2 * (strpos(c.t, terms.w) > 0)::integer s
    from c cross join terms
    where strpos(c.b, terms.w) > 0 or strpos(c.t, terms.w) > 0
  ),
  -- 越少段落提到的詞越重要
  idf as (select w, ln(1 + (select count(*) from c)::numeric / count(*)) v from hits group by w),
  scored as (
    select c.*, coalesce((select sum(h.s * h.weight * idf.v) from hits h join idf using (w) where h.id = c.id and h.seq = c.seq), 0) score
    from c
  ),
  ranked as (
    select s.*, sum(char_length(s.body)) over (order by s.score desc, s.id, s.seq) used,
      sum(char_length(s.body)) over () total
    from scored s
  )
  select r.title, r.body from ranked r
  where r.total <= p_budget or (r.score > 0 and r.used <= p_budget)
  order by r.score desc, r.id, r.seq
$$;

/* ---------- 給 Edge Function 用 ---------- */

-- 檢查身份與次數、記下問題，回傳可以交給 AI 的內容
create or replace function public.ai_begin(p_user uuid, p_question text, p_conversation uuid, p_as text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
  v_aud text;
  v_question text := btrim(coalesce(p_question, ''));
  v_set public.ai_settings;
  v_mine integer;
  v_id uuid;
  v_history jsonb;
  v_previous text;
begin
  select p.role::text into v_role from public.profiles p where p.id = p_user;
  if v_role is null or v_role not in ('guest', 'member', 'admin') then
    raise exception '帳號開通後才能使用工具人 AI';
  end if;
  if v_question = '' then raise exception '請輸入問題'; end if;
  if char_length(v_question) > 500 then raise exception '問題太長了，最多 500 個字'; end if;

  v_aud := case v_role when 'admin' then 'admin' when 'member' then 'staff' else 'community' end;
  -- 管理員可以用較低的身份試問，確認別人會看到什麼
  if v_role = 'admin' and p_as in ('community', 'staff') then v_aud := p_as; end if;

  perform pg_advisory_xact_lock(hashtext('ai_begin'));
  select * into v_set from public.ai_settings where id;
  if not coalesce(v_set.enabled, false) then raise exception '工具人 AI 目前暫停使用'; end if;
  if (select coalesce(sum(u.n), 0) from public.ai_usage u where u.day = public.ai_today()) >= v_set.total_daily then
    raise exception '今天全站的提問次數用完了，明天再來問我';
  end if;
  insert into public.ai_usage as u (day, user_id, n) values (public.ai_today(), p_user, 1)
  on conflict (day, user_id) do update set n = u.n + 1 returning u.n into v_mine;
  if v_role <> 'admin' and v_mine > v_set.user_daily then
    raise exception '你今天的 % 題已經問完了，明天再來問我', v_set.user_daily;
  end if;

  delete from public.ai_questions q where q.created_at < now() - interval '90 days';
  delete from public.ai_usage u where u.day < public.ai_today() - 90;

  -- 同一段對話的前兩題。身份換了就不沿用，避免把看不到的內容帶過來
  select coalesce(jsonb_agg(jsonb_build_object('question', h.question, 'answer', left(h.answer, 300)) order by h.created_at), '[]'),
    (array_agg(h.question order by h.created_at desc))[1]
  into v_history, v_previous
  from (
    select q.question, q.answer, q.created_at from public.ai_questions q
    where q.user_id = p_user and q.conversation = p_conversation and q.audience = v_aud
      and q.status in ('answered', 'unanswered')
    order by q.created_at desc limit 2
  ) h;

  insert into public.ai_questions (user_id, conversation, question, audience)
  values (p_user, p_conversation, v_question, v_aud) returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'role', v_role,
    'instructions', v_set.instructions,
    'history', v_history,
    'docs', (select coalesce(jsonb_agg(jsonb_build_object('title', f.title, 'body', f.body)), '[]')
      from public.ai_find(v_question, v_previous,
        case v_aud when 'admin' then array['community', 'staff', 'admin'] when 'staff' then array['community', 'staff'] else array['community'] end,
        2400) f),
    -- 已經公開在官網的近期活動，不用另外餵。從 Discord 同步來的活動不放進來（Discord 條款）
    'events', (select coalesce(jsonb_agg(e.j), '[]') from (
      select jsonb_build_object('name', p.name, 'starts_on', p.starts_on, 'ends_on', p.ends_on, 'location', p.location,
        'summary', left(p.public_summary, 200),
        'reg_slug', case when p.reg_enabled and (p.reg_deadline is null or p.reg_deadline > now()) then p.reg_slug end) j
      from public.projects p
      where p.is_public and p.status in ('planning', 'active')
        and coalesce(p.ends_on, p.starts_on, public.ai_today()) >= public.ai_today()
      order by p.starts_on nulls last limit 5) e)
  );
end $$;

-- 存下回答；失敗的不算次數
create or replace function public.ai_finish(p_id uuid, p_status text, p_answer text, p_sources text[])
returns void language plpgsql security definer set search_path = '' as $$
declare v public.ai_questions;
begin
  update public.ai_questions q set status = p_status, answer = left(p_answer, 6000), sources = coalesce(p_sources, '{}')
  where q.id = p_id and q.status = 'pending' returning * into v;
  if v.id is not null and p_status = 'failed' then
    update public.ai_usage u set n = greatest(u.n - 1, 0)
    where u.user_id = v.user_id and u.day = (v.created_at at time zone 'Asia/Taipei')::date;
  end if;
end $$;

/* ---------- 給網站用 ---------- */

create or replace function public.ai_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.is_community(), false) then raise exception '沒有權限' using errcode = '42501'; end if;
  return (select jsonb_build_object(
    'enabled', s.enabled,
    'limit', case when public.is_admin() then null else s.user_daily end,
    'used', (select coalesce(sum(u.n), 0) from public.ai_usage u where u.day = public.ai_today() and u.user_id = auth.uid()),
    'total_used', case when public.is_admin() then (select coalesce(sum(u.n), 0) from public.ai_usage u where u.day = public.ai_today()) end)
    from public.ai_settings s where s.id);
end $$;

create or replace function public.ai_rate(p_id uuid, p_value smallint)
returns void language sql security definer set search_path = '' as $$
  update public.ai_questions q set feedback = p_value where q.id = p_id and q.user_id = auth.uid()
$$;

-- 管理員看大家問了什麼，用來補資料；不顯示是誰問的
create or replace function public.ai_question_log(p_only_unanswered boolean default false)
returns table (id uuid, question text, answer text, sources text[], status text, audience text, feedback smallint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not coalesce(public.is_admin(), false) then raise exception '只有管理員可以看' using errcode = '42501'; end if;
  return query
  select q.id, q.question, q.answer, q.sources, q.status, q.audience, q.feedback, q.created_at
  from public.ai_questions q
  where not p_only_unanswered or q.status = 'unanswered' or q.feedback = -1
  order by q.created_at desc limit 100;
end $$;

revoke all on function public.ai_split_doc(), public.ai_touch(), public.ai_today(), public.ai_terms(text),
  public.ai_find(text, text, text[], integer), public.ai_begin(uuid, text, uuid, text),
  public.ai_finish(uuid, text, text, text[]), public.ai_status(), public.ai_rate(uuid, smallint),
  public.ai_question_log(boolean) from public, anon, authenticated;
grant execute on function public.ai_begin(uuid, text, uuid, text), public.ai_finish(uuid, text, text, text[]) to service_role;
grant execute on function public.ai_status(), public.ai_rate(uuid, smallint), public.ai_question_log(boolean) to authenticated;

/* ---------- 編輯紀錄 ---------- */

-- 內文只記「有改過」。標題可能透露只給管理員的內容，所以整類紀錄只有管理員看得到
drop trigger if exists zz_activity_ai_docs on public.ai_docs;
create trigger zz_activity_ai_docs after insert or update or delete on public.ai_docs
  for each row execute function public.write_activity_log('only', 'title,content,audience,enabled', 'content');
drop trigger if exists zz_activity_ai_settings on public.ai_settings;
create trigger zz_activity_ai_settings after update on public.ai_settings
  for each row execute function public.write_activity_log('only', 'enabled,instructions,user_daily,total_daily', '');
drop policy if exists "members read audit log" on public.audit_log;
create policy "members read audit log" on public.audit_log for select
  using (public.is_member() and (table_name not in ('notify_settings', 'resource_links', 'ai_docs', 'ai_settings') or public.is_admin()));
