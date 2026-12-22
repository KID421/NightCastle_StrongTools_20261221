-- 0024：一般成員（guest）權限
-- 一般成員：看得到最新消息、可以填問卷與投票、看得到夥伴的名字與頭像；看不到待辦、行事曆、記帳、活動專案、器材等內部工具
-- 請先執行 0023。可以重複執行

-- 一般成員以上（一般成員、夥伴、管理員）
create or replace function public.is_community()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_role_name() in ('guest', 'member', 'admin'), false)
$$;
grant execute on function public.is_community() to anon, authenticated;

-- 名字與頭像：一般成員也看得到（最新消息作者、投票發起人）
drop policy if exists "community read profiles" on public.profiles;
create policy "community read profiles" on public.profiles for select using (public.is_community());

-- 最新消息（不屬於任何活動的文章）：一般成員看得到
drop policy if exists "community read news" on public.project_posts;
create policy "community read news" on public.project_posts for select
  using (project_id is null and public.is_community());

-- 最新消息的圖片
drop policy if exists "community read news photos" on storage.objects;
create policy "community read news photos" on storage.objects for select to authenticated
  using (bucket_id = 'project-photos' and name like 'news/%' and public.is_community());

-- 新登入的人預設角色：pending（待審核，預設）或 guest（直接成為一般成員）
alter table public.app_settings add column if not exists default_role text not null default 'pending';
alter table public.app_settings drop constraint if exists app_settings_default_role_check;
alter table public.app_settings add constraint app_settings_default_role_check check (default_role in ('pending', 'guest'));

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  first_user boolean;
  v_default text;
begin
  select not exists (select 1 from public.profiles) into first_user;
  select coalesce((select default_role from public.app_settings limit 1), 'pending') into v_default;
  insert into public.profiles (id, display_name, avatar_url, discord_id, role)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data -> 'custom_claims' ->> 'global_name',
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    ),
    new.raw_user_meta_data ->> 'avatar_url',
    new.raw_user_meta_data ->> 'provider_id',
    (case when first_user then 'admin' else v_default end)::public.app_role
  );
  return new;
end $$;

-- 搜尋：成員清單只列夥伴與管理員，並標示一般成員
create or replace function public.role_label(r public.app_role)
returns text language sql immutable as $$
  select case r when 'admin' then '管理員' when 'member' then '夥伴' when 'guest' then '一般成員' else '待開通' end
$$;

-- 全站搜尋：成員只列夥伴與管理員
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
           public.role_label(m.role),
           'todos?who=' || m.id, m.created_at
    from public.profiles m
    where tag is null and m.role in ('member', 'admin') and m.display_name ilike pat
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
  );
end $$;
