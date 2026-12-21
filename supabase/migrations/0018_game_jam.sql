-- 0018：Game Jam 工具——主題投票、組隊與作品提交、評審計分、倒數大螢幕
-- 在 0017 之後，於 Supabase SQL Editor 執行（可重複執行）

alter table public.projects add column if not exists jam_enabled boolean not null default false;
alter table public.projects add column if not exists jam_theme text;
alter table public.projects add column if not exists jam_starts_at timestamptz;
alter table public.projects add column if not exists jam_ends_at timestamptz;
alter table public.projects add column if not exists jam_criteria text[] not null default '{創意,趣味,美術,音效,主題契合}';
alter table public.projects add column if not exists jam_voting_open boolean not null default false;
alter table public.projects add column if not exists jam_theme_revealed boolean not null default false;
alter table public.projects add column if not exists jam_judging_open boolean not null default false;
alter table public.projects add column if not exists jam_results_public boolean not null default false;

-- 主題候選
create table if not exists public.jam_themes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 60),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists jam_themes_unique on public.jam_themes (project_id, lower(btrim(title)));

create table if not exists public.jam_theme_votes (
  theme_id uuid not null references public.jam_themes (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (theme_id, user_id)
);

-- 隊伍與作品
create table if not exists public.jam_teams (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  member_ids uuid[] not null default '{}',
  guests text check (length(guests) <= 300), -- 不是夥伴的隊員，直接寫名字
  game_title text check (length(game_title) <= 80),
  description text check (length(description) <= 3000),
  play_url text check (play_url is null or play_url ~ '^https?://'),
  repo_url text check (repo_url is null or repo_url ~ '^https?://'),
  video_url text check (video_url is null or video_url ~ '^https?://'),
  cover text,
  submitted_at timestamptz,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists jam_teams_project_idx on public.jam_teams (project_id, created_at);

-- 評審分數：每位評審對每隊一筆，scores = {"創意": 4, "趣味": 5, ...}（1–5 分）
create table if not exists public.jam_scores (
  team_id uuid not null references public.jam_teams (id) on delete cascade,
  judge_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  scores jsonb not null default '{}'::jsonb,
  comment text check (length(comment) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (team_id, judge_id)
);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists touch_jam_team on public.jam_teams;
create trigger touch_jam_team before update on public.jam_teams for each row execute function public.touch_updated_at();
drop trigger if exists touch_jam_score on public.jam_scores;
create trigger touch_jam_score before update on public.jam_scores for each row execute function public.touch_updated_at();

-- 分數只收 1–5 的整數，而且必須是活動設定的評分項目
create or replace function public.clean_jam_scores()
returns trigger language plpgsql set search_path = public as $$
declare crit text[];
begin
  select p.jam_criteria into crit from public.jam_teams t join public.projects p on p.id = t.project_id where t.id = new.team_id;
  new.scores := coalesce((
    select jsonb_object_agg(k, v::integer)
    from jsonb_each_text(new.scores) e(k, v)
    where k = any (crit) and v ~ '^[1-5]$'
  ), '{}'::jsonb);
  return new;
end $$;
drop trigger if exists clean_jam_scores on public.jam_scores;
create trigger clean_jam_scores before insert or update on public.jam_scores for each row execute function public.clean_jam_scores();

create or replace function public.jam_flag(p_theme uuid, p_flag text)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_flag when 'voting' then p.jam_voting_open when 'judging' then p.jam_judging_open end
  from public.jam_themes t join public.projects p on p.id = t.project_id where t.id = p_theme
$$;
create or replace function public.jam_judging_open(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p.jam_judging_open from public.jam_teams t join public.projects p on p.id = t.project_id where t.id = p_team
$$;

-- 權限：夥伴可以管理；投票、評分只能用自己的名義，而且要在開放期間
alter table public.jam_themes enable row level security;
alter table public.jam_theme_votes enable row level security;
alter table public.jam_teams enable row level security;
alter table public.jam_scores enable row level security;

drop policy if exists "members manage jam themes" on public.jam_themes;
create policy "members manage jam themes" on public.jam_themes
  for all using (public.is_member()) with check (public.is_member());

drop policy if exists "members read votes" on public.jam_theme_votes;
drop policy if exists "vote as self" on public.jam_theme_votes;
drop policy if exists "unvote own" on public.jam_theme_votes;
create policy "members read votes" on public.jam_theme_votes for select using (public.is_member());
create policy "vote as self" on public.jam_theme_votes for insert
  with check (public.is_member() and user_id = auth.uid() and public.jam_flag(theme_id, 'voting'));
create policy "unvote own" on public.jam_theme_votes for delete
  using (user_id = auth.uid() and public.jam_flag(theme_id, 'voting'));

drop policy if exists "members manage jam teams" on public.jam_teams;
create policy "members manage jam teams" on public.jam_teams
  for all using (public.is_member()) with check (public.is_member());

drop policy if exists "members read scores" on public.jam_scores;
drop policy if exists "judge own scores" on public.jam_scores;
drop policy if exists "judge update own scores" on public.jam_scores;
drop policy if exists "judge delete own scores" on public.jam_scores;
create policy "members read scores" on public.jam_scores for select using (public.is_member());
create policy "judge own scores" on public.jam_scores for insert
  with check (public.is_member() and judge_id = auth.uid() and public.jam_judging_open(team_id));
create policy "judge update own scores" on public.jam_scores for update
  using (judge_id = auth.uid() and public.jam_judging_open(team_id))
  with check (judge_id = auth.uid() and public.jam_judging_open(team_id));
create policy "judge delete own scores" on public.jam_scores for delete using (judge_id = auth.uid());

grant select, insert, update, delete on public.jam_themes, public.jam_teams to authenticated;
grant select, insert, delete on public.jam_theme_votes to authenticated;
grant select, insert, update, delete on public.jam_scores to authenticated;

-- 成員被刪除時從隊伍移除
create or replace function public.remove_profile_from_owners()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.todos set assignee_ids = array_remove(assignee_ids, old.id) where old.id = any (assignee_ids);
  update public.projects set lead_ids = array_remove(lead_ids, old.id) where old.id = any (lead_ids);
  update public.todos set mentions = array_remove(mentions, old.id) where old.id = any (mentions);
  update public.calendar_events set mentions = array_remove(mentions, old.id) where old.id = any (mentions);
  update public.projects set mentions = array_remove(mentions, old.id) where old.id = any (mentions);
  update public.jam_teams set member_ids = array_remove(member_ids, old.id) where old.id = any (member_ids);
  return old;
end $$;

-- 即時同步（投票、計分即時更新；大螢幕即時換主題）
do $$
declare t text;
begin
  foreach t in array array['jam_themes', 'jam_theme_votes', 'jam_teams', 'jam_scores'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
