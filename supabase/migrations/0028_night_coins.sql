-- 0028：夜幣（夜城專用點數）
-- 在 0025 之後，於 Supabase SQL Editor 執行（可重複執行，不會重複發放）
-- 預設：管理員 500、夥伴 100、一般成員 5。之後可在「成員管理」直接改，不用再跑 SQL

-- ===== 各身份的預設夜幣 =====
alter table public.app_settings add column if not exists coin_admin integer not null default 500 check (coin_admin between 0 and 1000000);
alter table public.app_settings add column if not exists coin_member integer not null default 100 check (coin_member between 0 and 1000000);
alter table public.app_settings add column if not exists coin_guest integer not null default 5 check (coin_guest between 0 and 1000000);

-- ===== 錢包與明細 =====
create table if not exists public.coin_wallets (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  -- 已經領過多少「身份預設夜幣」，避免身份改來改去時重複領
  base_granted integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.coin_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount integer not null check (amount <> 0),
  balance_after integer not null,
  kind text not null, -- base：身份預設、adjust：管理員增減；之後的功能（例如小遊戲）可加新的種類
  note text check (length(note) <= 200),
  actor_id uuid references public.profiles (id) on delete set null, -- null＝系統
  created_at timestamptz not null default now()
);
create index if not exists coin_ledger_user_idx on public.coin_ledger (user_id, id desc);

alter table public.coin_wallets enable row level security;
alter table public.coin_ledger enable row level security;
drop policy if exists "read own wallet" on public.coin_wallets;
drop policy if exists "read own coin ledger" on public.coin_ledger;
create policy "read own wallet" on public.coin_wallets for select using (user_id = auth.uid() or public.is_admin());
create policy "read own coin ledger" on public.coin_ledger for select using (user_id = auth.uid() or public.is_admin());
-- 只能讀；餘額一律由下面的函式異動，沒有人能直接改
revoke all on public.coin_wallets, public.coin_ledger from anon, authenticated;
grant select on public.coin_wallets, public.coin_ledger to authenticated;

-- ===== 異動夜幣（資料庫內部使用）=====
create or replace function public.coin_move(
  p_user uuid, p_amount integer, p_kind text, p_note text default null, p_actor uuid default null
)
returns integer language plpgsql security definer set search_path = public as $$
declare v_balance integer;
begin
  insert into public.coin_wallets (user_id) values (p_user) on conflict do nothing;
  select balance into v_balance from public.coin_wallets where user_id = p_user for update;
  if v_balance::bigint + p_amount < 0 then
    raise exception '夜幣不足：目前只有 % 夜幣', v_balance;
  end if;
  if v_balance::bigint + p_amount > 1000000000 then
    raise exception '夜幣超過上限';
  end if;
  update public.coin_wallets set balance = balance + p_amount, updated_at = now()
   where user_id = p_user returning balance into v_balance;
  insert into public.coin_ledger (user_id, amount, balance_after, kind, note, actor_id)
  values (p_user, p_amount, v_balance, p_kind, p_note, p_actor);
  return v_balance;
end $$;
revoke all on function public.coin_move(uuid, integer, text, text, uuid) from public, anon, authenticated;

-- 依目前身份補到預設額度：只補還沒領過的差額，降級或調低預設時不收回
create or replace function public.coin_grant_base(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_role public.app_role;
  v_base integer;
  v_got integer;
begin
  select role into v_role from public.profiles where id = p_user;
  if v_role is null or v_role = 'pending' then return; end if;
  select case v_role when 'admin' then coin_admin when 'member' then coin_member else coin_guest end
    into v_base from public.app_settings limit 1;
  insert into public.coin_wallets (user_id) values (p_user) on conflict do nothing;
  select base_granted into v_got from public.coin_wallets where user_id = p_user for update;
  if coalesce(v_base, 0) <= v_got then return; end if;
  update public.coin_wallets set base_granted = v_base where user_id = p_user;
  perform public.coin_move(p_user, v_base - v_got, 'base', public.role_label(v_role) || '預設夜幣');
end $$;
revoke all on function public.coin_grant_base(uuid) from public, anon, authenticated;

-- 開通或身份改變時自動發放
create or replace function public.coin_on_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.coin_grant_base(new.id);
  return new;
end $$;
revoke all on function public.coin_on_role() from public, anon, authenticated;
drop trigger if exists coin_on_role on public.profiles;
create trigger coin_on_role after insert or update of role on public.profiles
  for each row execute function public.coin_on_role();

-- ===== 管理員操作 =====
-- 增減某個人的夜幣，回傳新的餘額
create or replace function public.coin_adjust(p_user uuid, p_amount integer, p_note text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_balance integer;
begin
  if not public.is_admin() then raise exception '只有管理員可以調整夜幣'; end if;
  if p_amount is null or p_amount = 0 or p_amount not between -1000000 and 1000000 then
    raise exception '數量要在 1 到 1,000,000 之間';
  end if;
  if length(v_note) > 200 then raise exception '原因最多 200 字'; end if;
  if not exists (select 1 from public.profiles where id = p_user and role <> 'pending') then
    raise exception '這個帳號還沒開通';
  end if;
  v_balance := public.coin_move(p_user, p_amount, 'adjust', v_note, auth.uid());
  perform public.notify_inbox(array[p_user], 'coins',
    case when p_amount > 0 then '你收到 ' || to_char(p_amount, 'FM999,999,999') || ' 夜幣'
         else '你被扣除 ' || to_char(-p_amount, 'FM999,999,999') || ' 夜幣' end,
    coalesce(v_note || ' · ', '') || '目前 ' || to_char(v_balance, 'FM9,999,999,999') || ' 夜幣', 'me');
  return v_balance;
end $$;
revoke all on function public.coin_adjust(uuid, integer, text) from public, anon;
grant execute on function public.coin_adjust(uuid, integer, text) to authenticated;

-- 修改各身份的預設夜幣；調高時現有成員自動補差額
create or replace function public.coin_set_defaults(p_admin integer, p_member integer, p_guest integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception '只有管理員可以修改預設夜幣'; end if;
  update public.app_settings
     set coin_admin = p_admin, coin_member = p_member, coin_guest = p_guest, updated_at = now()
   where id = true;
  perform public.coin_grant_base(id) from public.profiles where role <> 'pending';
end $$;
revoke all on function public.coin_set_defaults(integer, integer, integer) from public, anon;
grant execute on function public.coin_set_defaults(integer, integer, integer) to authenticated;

-- 發給現有成員（領過的不會重複發）
do $$ begin
  perform public.coin_grant_base(id) from public.profiles where role <> 'pending';
end $$;

-- 即時同步
do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'coin_wallets') then
    alter publication supabase_realtime add table public.coin_wallets;
  end if;
end $$;
