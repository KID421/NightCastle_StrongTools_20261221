-- 0060：夜城街道聊天
-- 需要先執行過 0024、0029。0047（街道禁聲）已執行過的話，被禁聲的人不能發言。可以重複執行。
--
-- 發言一律經過 street_say()：由資料庫檢查身分、禁聲、字數與頻率，再廣播給街上的人，
-- 所以沒有人能冒用別人的名字說話。內容只留 24 小時。

create table if not exists public.street_chat (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 100),
  created_at timestamptz not null default now()
);
create index if not exists street_chat_created_idx on public.street_chat (created_at);
create index if not exists street_chat_user_idx on public.street_chat (user_id, created_at);

-- 只能透過下面的函式讀寫
alter table public.street_chat enable row level security;
revoke all on public.street_chat from anon, authenticated;

-- 聊天的廣播頻道：看得到街道的人可以收，沒有人可以直接送（只有資料庫會送）
drop policy if exists "community receive street chat" on realtime.messages;
create policy "community receive street chat" on realtime.messages for select to authenticated
  using (
    (select realtime.topic()) = 'nc-street-chat'
    and extension = 'broadcast'
    and (select public.is_community())
  );

-- 最近 24 小時的聊天，舊的在前
create or replace function public.street_chat_recent()
returns table (id bigint, user_id uuid, name text, body text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if auth.uid() is null or not coalesce(public.is_community(), false) then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  return query
  select x.id, x.user_id, x.display_name, x.body, x.created_at from (
    select c.id, c.user_id, p.display_name, c.body, c.created_at
    from public.street_chat c join public.profiles p on p.id = c.user_id
    where c.created_at > now() - interval '24 hours'
    order by c.id desc limit 50
  ) x order by x.id;
end $$;
revoke all on function public.street_chat_recent() from public, anon;
grant execute on function public.street_chat_recent() to authenticated;

-- 說一句話，回傳存下來的那一筆
create or replace function public.street_say(p_text text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  words text := btrim(regexp_replace(coalesce(p_text, ''), '[[:space:][:cntrl:]]+', ' ', 'g'));
  banned boolean := false;
  said jsonb;
begin
  if uid is null or not coalesce(public.is_community(), false) then
    raise exception '沒有權限' using errcode = '42501';
  end if;
  if words = '' then raise exception '還沒有輸入內容'; end if;
  if char_length(words) > 100 then raise exception '一次最多 100 個字'; end if;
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

  delete from public.street_chat c where c.created_at < now() - interval '24 hours';
  with s as (insert into public.street_chat (user_id, body) values (uid, words) returning *)
  select jsonb_build_object('id', s.id, 'user_id', s.user_id, 'name', p.display_name, 'body', s.body, 'created_at', s.created_at)
    into said from s join public.profiles p on p.id = s.user_id;
  perform realtime.send(said, 'say', 'nc-street-chat', true);
  return said;
end $$;
revoke all on function public.street_say(text) from public, anon;
grant execute on function public.street_say(text) to authenticated;

-- 收回：自己的，或管理員收回任何人的
create or replace function public.street_unsay(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.street_chat c
  where c.id = p_id and (c.user_id = auth.uid() or coalesce(public.is_admin(), false));
  if not found then raise exception '找不到這則訊息，或沒有權限收回'; end if;
  perform realtime.send(jsonb_build_object('id', p_id), 'unsay', 'nc-street-chat', true);
end $$;
revoke all on function public.street_unsay(bigint) from public, anon;
grant execute on function public.street_unsay(bigint) to authenticated;

-- 沒有人說話時，舊的內容也會準時刪掉
do $$
begin
  if to_regnamespace('cron') is not null then
    perform cron.schedule('nc-street-chat-clean', '17 * * * *',
      $job$delete from public.street_chat where created_at < now() - interval '24 hours'$job$);
  end if;
end $$;

-- 工具人 AI 的街道說明補上聊天（管理員改過、已經提到聊天的不會動）
do $$
begin
  if to_regclass('public.ai_docs') is not null then
    update public.ai_docs
    set content = content || E'\n\n街道聊天：電腦按 Enter 輸入，手機按聊天按鈕，街上的人都看得到，內容只留 24 小時。街上有 Discord 頻道的佈告欄，走近按 E（手機按「查看」）可以看介紹和相關資訊，再前往 Discord。'
    where title = '夜城街道小遊戲' and content not like '%街道聊天：%';
  end if;
end $$;
