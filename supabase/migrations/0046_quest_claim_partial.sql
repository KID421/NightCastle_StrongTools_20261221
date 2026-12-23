-- 0046：任務獎勵接近每日上限時，可以領到剛好滿（例如今天已領 48／50，5 夜幣的獎勵會領到 2）
-- 請先執行 0039。可以重複執行

-- 領取一項獎勵。還沒簽到會先幫忙簽到；剩下的額度不夠時，領到今天的上限為止，這個獎勵就算領過了
create or replace function public.quest_claim(p_task text, p_ref text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  d date := public.taipei_today();
  v_earned integer;
  v_cap integer;
  v_amount integer;
  r record;
begin
  perform public.coin_checkin(); -- 同時檢查權限
  -- 鎖住今天這一列，連點或開兩個視窗都不會重複領
  select earned into v_earned from public.coin_checkins where user_id = me and day = d for update;
  select * into r from public.quest_rewards() q where q.task = p_task and q.ref = p_ref;
  if r.task is null then raise exception '這個獎勵領過了，或是還沒完成'; end if;
  select daily_cap into v_cap from public.quest_settings where id;
  v_amount := least(r.amount, v_cap - v_earned);
  if v_amount <= 0 then
    raise exception '今天已經領到上限 % 夜幣，%', v_cap,
      case when r.task = 'sausage' then '香腸任務明天會重新開始' else '這個獎勵明天再來領' end;
  end if;
  insert into public.coin_claims (user_id, task, ref, amount) values (me, r.task, r.ref, v_amount);
  update public.coin_checkins set earned = earned + v_amount where user_id = me and day = d;
  -- 明細管理員也看得到，所以投票不寫是哪一個
  perform public.coin_move(me, v_amount, 'quest', case r.task
    when 'survey' then '填問卷'
    when 'poll' then '參加投票'
    when 'event' then left('參加活動：' || r.title, 200)
    else '在街道吃香腸' end);
  return public.quest_status();
end $$;
revoke all on function public.quest_claim(text, text) from public, anon;
grant execute on function public.quest_claim(text, text) to authenticated;
