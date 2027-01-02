-- 0098：申請通過後，由機器人建立樓層頻道（需先執行 0097）
-- 可以重複執行。

alter table public.bot_applications add column if not exists floor_ids jsonb not null default '{}';   -- {category, text, voice}，建好一個記一個
alter table public.bot_applications add column if not exists floor_done boolean not null default false;
alter table public.bot_applications add column if not exists floor_claimed_at timestamptz;            -- 正在建立，避免兩個人同時按

-- 開始建立。同一張申請單一次只有一個人能建立；中斷超過 3 分鐘可以重試，會接著建剩下的
create or replace function public.bot_floor_claim(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.bot_applications;
begin
  update public.bot_applications set floor_claimed_at = now()
  where id = p_id and status = 'approved' and not floor_done
    and (floor_claimed_at is null or floor_claimed_at < now() - interval '3 minutes')
  returning * into a;
  if not found then return jsonb_build_object('error', '這張申請單還沒通過、樓層已經建好，或有人正在建立，請重新整理。'); end if;
  return to_jsonb(a);
end $$;
revoke all on function public.bot_floor_claim(uuid) from public, anon, authenticated;
grant execute on function public.bot_floor_claim(uuid) to service_role;

notify pgrst, 'reload schema';
