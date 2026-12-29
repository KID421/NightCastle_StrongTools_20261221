-- 0082：夥伴可以修改報名者的單選題回答（例如酒水方案）
-- 需先執行 0027、0080；可以重複執行。執行後不要再跑 0080，會多出一個重複的函式。

drop function if exists public.update_registration(uuid, text, integer);
create or replace function public.update_registration(p_id uuid, p_name text default null, p_amount integer default null, p_answers jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  p public.projects;
  v_name text := btrim(coalesce(p_name, ''));
  txn uuid;
  q jsonb;
  ans text;
  v_answers jsonb;
  v_from text[] := '{}';
  v_to text[] := '{}';
begin
  if not public.is_member() then raise exception '只有夥伴可以修改報名資料'; end if;
  select * into r from public.registrations where id = p_id for update;
  if r.id is null then raise exception '找不到這筆報名'; end if;

  if p_name is not null and v_name <> r.name then
    if char_length(v_name) not between 1 and 50 then raise exception '暱稱請填 1 到 50 個字'; end if;
    update public.registrations set name = v_name where id = r.id;
    -- 記帳的備註開頭是報名者的名稱，一起改；自己改寫過備註的不動
    update public.transactions
       set note = v_name || substr(note, char_length(r.name) + 1)
     where id = r.txn_id and starts_with(note, r.name || ' ');
    r.name := v_name;
  end if;

  if p_amount is not null and p_amount <> r.amount then
    if p_amount not between 0 and 1000000 then raise exception '實收金額要在 0 到 1,000,000 之間'; end if;
    if r.status not in ('pending', 'waitlist', 'paid', 'free') then
      raise exception '已取消或已退款的報名不能改金額';
    end if;
    if r.payment is not null or (r.status = 'pending' and r.pay_via <> 'transfer') then
      raise exception '線上付款的金額以綠界為準，不能修改；要退錢請用「退費」';
    end if;
    if exists (select 1 from public.invoices i where i.registration_id = r.id and i.status in ('pending', 'issued')) then
      raise exception '這筆已經開立發票，不能改金額；要退錢請用「退費」';
    end if;

    if r.status in ('paid', 'free') then
      txn := r.txn_id;
      if p_amount = 0 then
        delete from public.transactions where id = txn;
        txn := null;
      elsif txn is not null then
        update public.transactions set amount = p_amount where id = txn;
      else
        select * into p from public.projects where id = r.project_id;
        insert into public.transactions (kind, amount, category, project_id, note, account_id, payment_method, created_by, occurred_on)
        values ('income', p_amount, '報名費', p.id, r.name || ' 報名（' || r.ticket_name || '）',
                coalesce(p.reg_account_id, (select id from public.accounts where not archived order by sort, created_at limit 1)),
                case when r.pay_via = 'transfer' then '轉帳' else '其他' end,
                auth.uid(), (now() at time zone 'Asia/Taipei')::date)
        returning id into txn;
      end if;
      update public.registrations
         set amount = p_amount, txn_id = txn,
             status = case when p_amount = 0 then 'free' else 'paid' end,
             paid_at = case when p_amount = 0 then null else coalesce(paid_at, now()) end
       where id = r.id;
    else
      update public.registrations set amount = p_amount where id = r.id;
    end if;
  end if;

  -- 單選題的回答（例如酒水方案）：只改有送來的題目，選項以活動目前的設定為準
  if p_answers is not null and p_answers <> '{}'::jsonb then
    if jsonb_typeof(p_answers) <> 'object' then raise exception '回答的格式不正確'; end if;
    select * into p from public.projects where id = r.project_id;
    v_answers := coalesce(r.answers, '{}'::jsonb);
    for q in select * from jsonb_array_elements(coalesce(p.reg_questions, '[]'::jsonb)) loop
      if q ->> 'type' is distinct from 'select' or not p_answers ? (q ->> 'id') then continue; end if;
      ans := coalesce(p_answers ->> (q ->> 'id'), '');
      if ans = coalesce(v_answers ->> (q ->> 'id'), '') then continue; end if;
      if ans = '' and coalesce((q ->> 'required')::boolean, false) then raise exception '請選擇「%」', q ->> 'label'; end if;
      if ans <> '' and not exists (select 1 from jsonb_array_elements_text(q -> 'options') o where o = ans) then
        raise exception '「%」沒有這個選項，可能剛改過，請重新整理', q ->> 'label';
      end if;
      v_from := v_from || coalesce(nullif(v_answers ->> (q ->> 'id'), ''), '未填');
      v_to := v_to || coalesce(nullif(ans, ''), '未填');
      v_answers := case when ans = '' then v_answers - (q ->> 'id')
                        else v_answers || jsonb_build_object(q ->> 'id', ans) end;
    end loop;
    if cardinality(v_to) > 0 then
      update public.registrations set answers = v_answers where id = r.id;
      -- 自動的編輯紀錄不記回答（其他題可能有飲食禁忌等個資），這裡只記改到的選項
      insert into public.audit_log (table_name, record_id, action, actor, changed, old_data, new_data, label)
      values ('registrations', r.id, 'update', auth.uid(), '{answers}',
              jsonb_build_object('answers', array_to_string(v_from, '、')),
              jsonb_build_object('answers', array_to_string(v_to, '、'), 'project_id', r.project_id),
              left(r.name || ' · ' || r.ticket_name, 200));
    end if;
  end if;

  select * into r from public.registrations where id = p_id;
  return jsonb_build_object('name', r.name, 'amount', r.amount, 'status', r.status);
end $$;
revoke all on function public.update_registration(uuid, text, integer, jsonb) from public, anon;
grant execute on function public.update_registration(uuid, text, integer, jsonb) to authenticated;
