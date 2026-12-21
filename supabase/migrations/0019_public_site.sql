-- 0019：公開官網——未登入的訪客可以看到夜城介紹、即將舉辦的活動、活動回顧與公開文章
-- 在 0018 之後，於 Supabase SQL Editor 執行（可重複執行）
-- 只有勾選「公開」的活動與文章會出現在官網；其他資料仍然只有夥伴看得到

-- 官網文字與連結（管理員在設定頁編輯）
alter table public.app_settings add column if not exists site_title text not null default '夜城';
alter table public.app_settings add column if not exists site_tagline text;
alter table public.app_settings add column if not exists site_about text;
alter table public.app_settings add column if not exists site_links jsonb not null default '{}'::jsonb;

-- 活動：是否公開、官網上的簡介與封面
alter table public.projects add column if not exists is_public boolean not null default false;
alter table public.projects add column if not exists public_summary text;
alter table public.projects add column if not exists cover text;

-- 文章（最新消息、活動日誌）：是否公開
alter table public.project_posts add column if not exists is_public boolean not null default false;
create index if not exists project_posts_public_idx on public.project_posts (happened_on desc) where is_public;

-- 官網首頁資料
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
    ), '[]'::jsonb)
  )
  from public.app_settings s where s.id
$$;

-- 單篇公開文章
create or replace function public.public_post(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', pp.id, 'title', pp.title, 'body', pp.body, 'cover', pp.cover, 'photos', pp.photos,
    'happened_on', pp.happened_on, 'tags', pp.tags, 'project_id', pp.project_id,
    'project_name', case when p.is_public then p.name end,
    'author', (select display_name from public.profiles where id = pp.author_id))
  from public.project_posts pp left join public.projects p on p.id = pp.project_id
  where pp.id = p_id and pp.is_public
$$;

-- 單一公開活動：介紹、報名連結、公開的回顧文章、Game Jam 作品
create or replace function public.public_project(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
    'location', p.location, 'summary', p.public_summary, 'color', p.color, 'cover', p.cover,
    'reg_slug', case when p.reg_enabled and (p.reg_deadline is null or p.reg_deadline > now()) then p.reg_slug end,
    'jam_theme', case when p.jam_enabled and p.jam_theme_revealed then p.jam_theme end,
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object('id', pp.id, 'title', pp.title, 'cover', pp.cover, 'happened_on', pp.happened_on,
        'tags', pp.tags, 'body', left(pp.body, 3000)) order by pp.happened_on desc, pp.created_at desc)
      from public.project_posts pp where pp.project_id = p.id and pp.is_public
    ), '[]'::jsonb),
    'games', case when p.jam_enabled and p.jam_results_public then coalesce((
      select jsonb_agg(g order by (g->>'rank')::int nulls last, g->>'team') from (
        select jsonb_build_object('team', t.name, 'title', t.game_title, 'description', t.description,
          'play_url', t.play_url, 'video_url', t.video_url, 'cover', t.cover,
          'rank', rank() over (order by avg_score desc nulls last)) g
        from public.jam_teams t
        left join lateral (
          select avg(v::numeric) avg_score from public.jam_scores s, jsonb_each_text(s.scores) e(k, v) where s.team_id = t.id
        ) sc on true
        where t.project_id = p.id and t.submitted_at is not null
      ) x
    ), '[]'::jsonb) end)
  from public.projects p
  where p.id = p_id and p.is_public
$$;

-- 公開文章、公開活動、公開作品用到的照片，訪客也能讀
create or replace function public.is_public_photo(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.project_posts pp
    where pp.is_public and (p_name = pp.cover or p_name = any (pp.photos)
      or p_name like coalesce(pp.project_id::text, 'news') || '/' || pp.id || '/%')
  ) or exists (select 1 from public.projects p where p.is_public and p.cover = p_name)
    or exists (select 1 from public.jam_teams t join public.projects p on p.id = t.project_id
               where p.is_public and p.jam_results_public and t.cover = p_name)
$$;

drop policy if exists "public photos read" on storage.objects;
create policy "public photos read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'project-photos' and public.is_public_photo(name));

revoke all on function public.public_site(), public.public_post(uuid), public.public_project(uuid), public.is_public_photo(text) from public;
grant execute on function public.public_site(), public.public_post(uuid), public.public_project(uuid), public.is_public_photo(text) to anon, authenticated;
