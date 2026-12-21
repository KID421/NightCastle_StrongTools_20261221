-- 0015：最新消息、日誌標籤（#）與標記夥伴（@）
-- 最新消息和活動日誌共用 project_posts：project_id 為空 = 最新消息

alter table public.project_posts alter column project_id drop not null;
alter table public.project_posts add column if not exists pinned boolean not null default false;
alter table public.project_posts add column if not exists tags text[] not null default '{}';
alter table public.project_posts add column if not exists mentions uuid[] not null default '{}';

create index if not exists project_posts_tags_idx on public.project_posts using gin (tags);
create index if not exists project_posts_news_idx on public.project_posts (pinned desc, happened_on desc, created_at desc)
  where project_id is null;

-- 標籤統一：去掉 #、前後空白、重複
create or replace function public.clean_post_tags()
returns trigger language plpgsql as $$
begin
  new.tags := coalesce((
    select array_agg(t order by o)
    from (
      select t, min(o) as o
      from unnest(new.tags) with ordinality u(raw, o),
           lateral (select left(btrim(regexp_replace(raw, '^#+', '')), 40) as t) x
      where t <> ''
      group by t
    ) s
  ), '{}');
  new.mentions := public.clean_uuid_array(new.mentions);
  -- 只有管理員能置頂
  if (tg_op = 'INSERT' and new.pinned) or (tg_op = 'UPDATE' and new.pinned is distinct from old.pinned) then
    if not public.is_admin() then
      raise exception '只有管理員可以置頂消息';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists clean_post_tags on public.project_posts;
create trigger clean_post_tags before insert or update on public.project_posts
  for each row execute function public.clean_post_tags();

-- ===== Discord 通知 =====
update public.notify_settings
   set events = events || '{"news": true, "post_mention": true}'::jsonb
 where not (events ? 'news') or not (events ? 'post_mention');

create or replace function public.notify_post()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  added uuid[];
  proj text;
  path text;
  tag_line text;
begin
  path := case when new.project_id is null then 'news?post=' || new.id
               else 'projects/' || new.project_id || '?tab=posts&post=' || new.id end;
  select name into proj from public.projects where id = new.project_id;
  tag_line := case when cardinality(new.tags) > 0
                   then E'\n' || (select string_agg('#' || t, ' ') from unnest(new.tags) t) else '' end;

  -- 發布最新消息
  if tg_op = 'INSERT' and new.project_id is null then
    perform public.discord_send(
      'news',
      '📢 ' || new.title,
      public.discord_name(new.author_id) || ' 發布了最新消息' || tag_line
        || case when cardinality(new.mentions) > 0 then E'\n' || public.discord_mentions(new.mentions) else '' end,
      path,
      9141247
    );
    return new;
  end if;

  -- 日誌裡新標記到的人（自己標自己不通知）
  select coalesce(array_agg(x), '{}') into added
  from unnest(new.mentions) x
  where x is distinct from new.author_id
    and x is distinct from auth.uid()
    and (tg_op = 'INSERT' or not (x = any (old.mentions)));
  if cardinality(added) = 0 then return new; end if;

  perform public.discord_send(
    'post_mention',
    '💬 你在日誌中被提到了',
    public.discord_mentions(added) || ' 被 ' || public.discord_name(coalesce(auth.uid(), new.author_id))
      || ' 在「' || new.title || '」中提到' || coalesce(E'\n活動：' || proj, '') || tag_line,
    path,
    5793266
  );
  return new;
end $$;

drop trigger if exists notify_post on public.project_posts;
create trigger notify_post after insert or update of mentions on public.project_posts
  for each row execute function public.notify_post();
