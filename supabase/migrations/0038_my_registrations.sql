-- 0038：報名者專區「我的報名」——把自己的報名集中在一頁（狀態、付款、入場 QR Code）
-- 在 Supabase SQL Editor 執行（可重複執行）

-- 報名屬於哪個登入帳號：登入後報名會自動帶入；用票券連結也能加到自己的帳號
alter table public.registrations add column if not exists user_id uuid references public.profiles (id) on delete set null;
create index if not exists registrations_user_idx on public.registrations (user_id) where user_id is not null;
create index if not exists registrations_email_idx on public.registrations (lower(email));

create or replace function public.set_registration_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is null then
    select id into new.user_id from public.profiles where id = auth.uid();
  end if;
  return new;
end $$;
revoke all on function public.set_registration_user() from public, anon, authenticated;
drop trigger if exists registrations_set_user on public.registrations;
create trigger registrations_set_user before insert on public.registrations
  for each row execute function public.set_registration_user();

-- 自己在 Discord 驗證過的 Email（auth.identities 由 Discord 登入寫入，使用者改不到）
create or replace function public.my_verified_emails()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(lower(i.identity_data ->> 'email')), '{}')
  from auth.identities i
  where i.user_id = auth.uid() and i.provider = 'discord'
    and i.identity_data ->> 'email' <> ''
    and i.identity_data ->> 'email_verified' = 'true'
$$;
revoke all on function public.my_verified_emails() from public, anon, authenticated;

-- 我的報名：自己帳號的、Email 相同的，加上憑票券代碼（這台裝置存的）查到的
-- 沒登入時只能憑票券代碼；代碼本身就等同票券，和直接打開票券連結一樣
create or replace function public.my_registrations(p_tokens uuid[] default '{}')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_emails text[] := '{}';
begin
  if cardinality(coalesce(p_tokens, '{}')) > 50 then raise exception '一次最多查 50 張票'; end if;
  if v_uid is not null then v_emails := public.my_verified_emails(); end if;
  return coalesce((
    select jsonb_agg(
      public.registration_ticket(r.ticket_token) || jsonb_build_object(
        'token', r.ticket_token,
        'project_id', r.project_id,
        'created_at', r.created_at,
        'mine', coalesce(r.user_id = v_uid, false) or lower(r.email) = any (v_emails)
      ) order by r.created_at desc)
    from (
      select * from public.registrations x
      where x.user_id = v_uid
         or lower(x.email) = any (v_emails)
         or x.ticket_token = any (coalesce(p_tokens, '{}'))
      order by x.created_at desc limit 100
    ) r
  ), '[]'::jsonb);
end $$;
revoke all on function public.my_registrations(uuid[]) from public;
grant execute on function public.my_registrations(uuid[]) to anon, authenticated;

-- 把票券加到自己的帳號（已屬於別人的不能搶）
create or replace function public.claim_registration(p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.registrations;
begin
  if not exists (select 1 from public.profiles where id = auth.uid()) then raise exception '請先登入'; end if;
  select * into r from public.registrations where ticket_token = p_token for update;
  if r.id is null then raise exception '找不到這張票'; end if;
  if r.user_id = auth.uid() then return; end if;
  if r.user_id is not null then raise exception '這張票已經在別的帳號裡，如果有誤請聯絡主辦單位'; end if;
  update public.registrations set user_id = auth.uid() where id = r.id;
end $$;
revoke all on function public.claim_registration(uuid) from public, anon;
grant execute on function public.claim_registration(uuid) to authenticated;
