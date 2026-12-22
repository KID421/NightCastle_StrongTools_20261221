-- 0030：公開官網顯示問卷與投票
-- 請先執行 0026。可以重複執行，不需要 0027～0029
-- 只有勾選「公開到官網」的問卷與投票會出現；「只有夥伴」的即使勾了也不會出現

alter table public.surveys add column if not exists is_public boolean not null default false;
alter table public.polls add column if not exists is_public boolean not null default false;

-- 給訪客看的文字：@[名字](member:ID) 換成 @名字，不露出成員 ID
create or replace function public.public_text(t text)
returns text language sql immutable set search_path = public as $$
  select regexp_replace(t, '@\[([^\]\n]{1,64})\]\(member:[0-9a-f-]{36}\)', '@\1', 'g')
$$;
revoke all on function public.public_text(text) from public;

-- 官網首頁資料（以 0019 為底，多了 surveys 與 polls）
create or replace function public.public_site()
returns jsonb language sql stable security definer set search_path = public as $$
  with today as (select (now() at time zone 'Asia/Taipei')::date d)
  select jsonb_build_object(
    'title', s.site_title,
    'tagline', s.site_tagline,
    'about', s.site_about,
    'links', s.site_links,
    'upcoming', coalesce((
      select jsonb_agg(e order by e->>'starts_on' nulls last) from (
        select jsonb_build_object('id', p.id, 'name', p.name, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
          'location', p.location, 'summary', p.public_summary, 'color', p.color, 'cover', p.cover,
          'reg_slug', case when p.reg_enabled and (p.reg_deadline is null or p.reg_deadline > now()) then p.reg_slug end) e
        from public.projects p, today
        where p.is_public and p.status in ('planning', 'active') and coalesce(p.ends_on, p.starts_on, today.d) >= today.d
      ) x
    ), '[]'::jsonb),
    'past', coalesce((
      select jsonb_agg(e order by e->>'starts_on' desc nulls last) from (
        select jsonb_build_object('id', p.id, 'name', p.name, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
          'location', p.location, 'summary', p.public_summary, 'color', p.color, 'cover', p.cover,
          'posts', (select count(*) from public.project_posts pp where pp.project_id = p.id and pp.is_public)) e
        from public.projects p, today
        where p.is_public and p.status <> 'archived'
          and (p.status = 'done' or coalesce(p.ends_on, p.starts_on) < today.d)
        order by p.starts_on desc nulls last limit 12
      ) x
    ), '[]'::jsonb),
    'posts', coalesce((
      select jsonb_agg(x.j order by x.happened_on desc, x.created_at desc) from (
        select jsonb_build_object('id', pp.id, 'title', pp.title, 'cover', pp.cover, 'happened_on', pp.happened_on,
          'tags', pp.tags, 'pinned', pp.pinned, 'project_id', case when p.is_public then pp.project_id end,
          'project_name', case when p.is_public then p.name end,
          'body', left(pp.body, 3000)) j, pp.happened_on, pp.created_at
        from public.project_posts pp left join public.projects p on p.id = pp.project_id
        where pp.is_public
        order by pp.happened_on desc, pp.created_at desc limit 12
      ) x
    ), '[]'::jsonb),
    -- 開放填寫中的問卷；要登入才能填的也會列出，點進去會請對方登入
    'surveys', coalesce((
      select jsonb_agg(x.j order by x.opened desc) from (
        select jsonb_build_object('id', sv.id, 'title', sv.title, 'description', left(public.public_text(sv.description), 300),
          'cover', sv.cover, 'audience', sv.audience, 'anonymous', sv.anonymous, 'closes_at', sv.closes_at,
          'questions', (select count(*) from jsonb_array_elements(sv.questions) q where q ->> 'type' <> 'section')) j,
          coalesce(sv.opened_at, sv.created_at) opened
        from public.surveys sv
        where sv.is_public and sv.audience in ('public', 'community') and sv.status = 'open'
          and (sv.closes_at is null or sv.closes_at > now())
        order by coalesce(sv.opened_at, sv.created_at) desc limit 12
      ) x
    ), '[]'::jsonb),
    -- 進行中的投票，以及 30 天內結束的投票結果；只給票數，不給投票的人
    'polls', coalesce((
      select jsonb_agg(x.j order by x.open desc, x.pinned desc, x.created_at desc) from (
        select jsonb_build_object('id', po.id, 'title', po.title, 'description', left(public.public_text(po.description), 300),
          'open', o.open, 'multi', po.multi, 'max_choices', po.max_choices, 'anonymous', po.anonymous,
          'show_results', po.show_results, 'closes_at', po.closes_at, 'total', po.vote_count,
          'options', (
            select coalesce(jsonb_agg(jsonb_build_object('label', public.public_text(e.opt ->> 'label'),
              'count', case when po.show_results = 'always' or not o.open then (
                select count(*) from public.poll_votes v where v.poll_id = po.id and (e.opt ->> 'id') = any (v.option_ids)) end)
              order by e.n), '[]'::jsonb)
            from jsonb_array_elements(po.options) with ordinality e(opt, n))) j,
          o.open, po.pinned, po.created_at
        from public.polls po cross join lateral (select public.poll_open(po) as open) o
        where po.is_public and po.audience = 'community'
          and (o.open or coalesce(least(po.closes_at, case when po.closed then po.updated_at end), po.updated_at) > now() - interval '30 days')
        order by o.open desc, po.pinned desc, po.created_at desc limit 12
      ) x
    ), '[]'::jsonb)
  )
  from public.app_settings s where s.id
$$;
revoke all on function public.public_site() from public;
grant execute on function public.public_site() to anon, authenticated;

-- 問卷圖片（以 0026 為底）：公開到官網的問卷，訪客也看得到封面；題目圖片仍然跟著填寫權限
create or replace function public.can_see_survey_photo(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.surveys s
    where p_name like 'surveys/' || s.id || '/%' and s.status <> 'draft'
      and (s.audience = 'public' or (s.audience = 'community' and (public.is_community() or (s.is_public and p_name = s.cover))))
  )
$$;
revoke all on function public.can_see_survey_photo(text) from public;
grant execute on function public.can_see_survey_photo(text) to anon, authenticated;
