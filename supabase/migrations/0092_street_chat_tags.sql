-- 0092：街道聊天可以 @ 成員、標記活動
-- 需要先執行過 0011、0016、0019、0060。可以重複執行。沒執行時聊天照常使用，只是不能標記。
--
-- 標記存成文字：@[名字](member:成員ID)、#[活動名稱](/e/報名網址) 或 #[活動名稱](/site/event/活動ID)。
-- 名字和活動都由資料庫核對，不能用標記冒充別人或放別的網址。
-- 被 @ 的人會收到站內通知；通知不附聊天內容，所以內容一樣只留 24 小時。

-- 標記裡有 ID，存起來比看到的長；看到的字數一樣最多 100 個，由 street_say() 檢查
alter table public.street_chat drop constraint if exists street_chat_body_check;
alter table public.street_chat add constraint street_chat_body_check check (char_length(body) between 1 and 1000);

-- 可以標記的活動：公開的活動；夥伴另外可以標記報名中、只給連結的活動。快到的在前，最近辦過的在後
create or replace function public.street_chat_events()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  staff boolean := coalesce(public.is_member(), false);
  today date := (now() at time zone 'Asia/Taipei')::date;
begin
  if auth.uid() is null or not coalesce(public.is_community(), false) then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('path', x.path, 'name', x.name, 'starts_on', x.starts_on, 'past', x.past)
      order by x.past, case when x.past then null else x.starts_on end nulls last, x.starts_on desc)
    from (
      select
        case when e.open then '/e/' || e.reg_slug else '/site/event/' || e.id end as path,
        left(btrim(regexp_replace(translate(e.name, '[]', ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 64) as name,
        e.starts_on, e.past
      from (
        select p.id, p.name, p.starts_on, p.reg_slug, p.is_public,
          coalesce(p.reg_enabled and p.reg_slug ~ '^[A-Za-z0-9_-]+$' and (p.reg_deadline is null or p.reg_deadline > now()), false) as open,
          (p.status = 'done' or coalesce(p.ends_on, p.starts_on, today) < today) as past
        from public.projects p where p.status <> 'archived'
      ) e
      where e.is_public or (staff and e.open and not e.past)
      order by e.past, abs(e.starts_on - today) nulls last
      limit 30
    ) x where x.name <> ''
  ), '[]'::jsonb);
end $$;
revoke all on function public.street_chat_events() from public, anon;
grant execute on function public.street_chat_events() to authenticated;

-- 說一句話，回傳存下來的那一筆（取代 0060 的版本，多了標記）
create or replace function public.street_say(p_text text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  words text := btrim(regexp_replace(coalesce(p_text, ''), '[[:space:][:cntrl:]]+', ' ', 'g'));
  member_re constant text := '@\[([^]]{1,64})\]\(member:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)';
  event_re constant text := '#\[([^]]{1,64})\]\((/[A-Za-z0-9_/-]{1,120})\)';
  banned boolean := false;
  events jsonb;
  m text[];
  who text;
  ids uuid[] := '{}';
  said jsonb;
begin
  if uid is null or not coalesce(public.is_community(), false) then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  if words = '' then raise exception '還沒有輸入內容'; end if;
  if char_length(words) > 1000
     or char_length(regexp_replace(regexp_replace(words, member_re, '@\1', 'g'), event_re, '#\1', 'g')) > 100 then
    raise exception '一次最多 100 個字';
  end if;
  if to_regclass('public.street_mutes') is not null then
    execute 'select exists (select 1 from public.street_mutes m where m.user_id = $1 and (m.until is null or m.until > now()))'
      into banned using uid;
    if banned and not coalesce(public.is_admin(), false) then raise exception '你目前被禁聲，不能聊天'; end if;
  end if;
  -- 同一個人同時送很多則時排隊檢查：10 秒內最多 5 則
  perform pg_advisory_xact_lock(hashtextextended('street_say:' || uid::text, 0));
  if (select count(*) from public.street_chat c where c.user_id = uid and c.created_at > now() - interval '10 seconds') >= 5 then
    raise exception '說太快了，休息幾秒再說';
  end if;

  -- 標記的成員：名字以資料庫為準
  for m in select distinct r from regexp_matches(words, member_re, 'g') r loop
    select left(btrim(translate(p.display_name, '[]' || chr(10), '')), 64) into who
      from public.profiles p where p.id = m[2]::uuid and p.role <> 'pending';
    if coalesce(who, '') = '' then raise exception '找不到你標記的人，請重新選一次'; end if;
    words := replace(words, '@[' || m[1] || '](member:' || m[2] || ')', '@[' || who || '](member:' || m[2] || ')');
    ids := ids || m[2]::uuid;
  end loop;
  if (select count(distinct x) from unnest(ids) x) > 5 then raise exception '一次最多標記 5 個人'; end if;
  -- 標記的活動：要在可以標記的清單裡
  if words ~ event_re then
    events := public.street_chat_events();
    for m in select distinct r from regexp_matches(words, event_re, 'g') r loop
      if not exists (select 1 from jsonb_array_elements(events) e where e ->> 'path' = m[2] and e ->> 'name' = m[1]) then
        raise exception '找不到你標記的活動，請重新選一次';
      end if;
    end loop;
  end if;

  delete from public.street_chat c where c.created_at < now() - interval '24 hours';
  with s as (insert into public.street_chat (user_id, body) values (uid, words) returning *)
  select jsonb_build_object('id', s.id, 'user_id', s.user_id, 'name', p.display_name, 'body', s.body, 'created_at', s.created_at)
    into said from s join public.profiles p on p.id = s.user_id;
  perform realtime.send(said, 'say', 'nc-street-chat', true);

  -- 通知被標記的人；同一個人 10 分鐘內只通知一次，連續聊天才不會洗版
  if cardinality(ids) > 0 then
    perform public.notify_inbox(
      array(
        select distinct x from unnest(ids) x
        where not exists (
          select 1 from public.notifications n
          where n.user_id = x and n.actor_id = uid and n.kind = 'mention' and n.path = 'street' and n.created_at > now() - interval '10 minutes'
        )
      ),
      'mention', coalesce(said ->> 'name', '有人') || ' 在夜城街道聊天中提到你', '到街道打開聊天就看得到，訊息只留 24 小時', 'street', uid);
  end if;
  return said;
end $$;
revoke all on function public.street_say(text) from public, anon;
grant execute on function public.street_say(text) to authenticated;

-- 工具人 AI 的街道說明補上標記（管理員改過、已經提到的不會動）
do $$
begin
  if to_regclass('public.ai_docs') is not null then
    update public.ai_docs
    set content = content || E'\n\n聊天標記：在街道聊天輸入 @ 可以標記夥伴，對方會收到站內通知；輸入 # 或按活動按鈕可以標記活動，點一下就前往活動頁；也可以插入表情符號。'
    where title = '夜城街道小遊戲' and content not like '%聊天標記：%';
  end if;
end $$;
