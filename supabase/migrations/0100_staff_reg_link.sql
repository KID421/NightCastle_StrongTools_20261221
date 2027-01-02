-- 0100：夥伴幫成員產生專用報名連結，可以用 LINE 等方式傳給手機上不能用 Discord 的人
-- 需先執行 0099。可以重複執行。不用重新部署 discord-bot

do $$ begin
  if to_regclass('public.bot_reg_links') is null then
    raise exception '請先執行 0099_reg_links，再執行這份。沒有修改任何資料';
  end if;
end $$;

-- 和成員自己按「報名與點餐」拿到的是同一個連結：只能用他的名義報名這一場，24 小時內有效，報名成功就失效。
-- 已經報名的人回傳票券連結。full：名額已滿，要有人取消或開放候補才能報名
create or replace function public.staff_reg_link(p_project uuid, p_discord text, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  p public.projects;
  r public.registrations;
  l public.bot_reg_links;
  v_uid uuid;
begin
  if not coalesce(public.is_member(), false) then raise exception '只有夥伴可以操作' using errcode = '42501'; end if;
  if coalesce(p_discord, '') !~ '^\d{5,25}$' or btrim(coalesce(p_name, '')) = '' then raise exception '請先選擇成員'; end if;
  select * into p from public.projects where id = p_project;
  if p.id is null then raise exception '找不到這個活動'; end if;

  select i.user_id into v_uid from auth.identities i where i.provider = 'discord' and i.provider_id = p_discord;
  select * into r from public.registrations x
   where x.project_id = p.id
     and (x.discord_id = p_discord or x.user_id = v_uid or lower(x.email) = any (public.verified_emails(v_uid)))
     and (x.status in ('paid', 'free', 'waitlist') or public.reg_holding(x))
   order by x.created_at desc limit 1;
  if r.id is not null then return jsonb_build_object('registered', true, 'token', r.ticket_token); end if;

  if not p.reg_enabled or p.reg_slug is null then raise exception '報名頁還沒開放，請先在報名設定打開'; end if;
  if p.reg_deadline is not null and p.reg_deadline <= now() then raise exception '報名已經截止，要先延後截止時間'; end if;

  insert into public.bot_reg_links as k (discord_id, project_id, name, expires_at)
  values (p_discord, p.id, left(btrim(p_name), 64), now() + interval '24 hours')
  on conflict (discord_id, project_id) do update set name = excluded.name, expires_at = excluded.expires_at,
    token = case when k.expires_at > now() then k.token else gen_random_uuid() end
  returning * into l;
  return jsonb_build_object('registered', false, 'token', l.token, 'slug', p.reg_slug, 'expires_at', l.expires_at,
    'waitlist', p.reg_waitlist,
    'full', not exists (select 1 from public.ticket_types t where t.project_id = p.id and t.active
                        and (t.capacity is null or public.ticket_taken(t.id) < t.capacity)));
end $$;
revoke all on function public.staff_reg_link(uuid, text, text) from public, anon;
grant execute on function public.staff_reg_link(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';

-- 執行後應該是 true
select to_regprocedure('public.staff_reg_link(uuid, text, text)') is not null as 可以產生連結;
