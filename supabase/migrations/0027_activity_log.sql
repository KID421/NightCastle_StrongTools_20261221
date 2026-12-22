-- 0027：全站編輯紀錄（誰、什麼時候、做了什麼）
-- 沿用 0012 的 audit_log，把範圍從記帳擴大到待辦、行程、活動、文章、報名、器材、問卷、投票、成員、設定
-- 在 0025 之後執行即可，不需要 0026。可以重複執行
--
-- 不會記錄：投票投給誰、問卷填了什麼、評審分數、報名者的 Email／電話／退款帳號、Webhook 網址
-- 記帳四張表（收支、帳戶、還款、轉帳）維持 0012 的規則：每一次修改各一筆，不合併

alter table public.audit_log add column if not exists label text; -- 當時的名稱，刪除後仍看得懂
create index if not exists audit_log_actor_idx on public.audit_log (actor, at desc);

-- Discord 通知設定只有管理員看得到，它的紀錄也一樣
drop policy if exists "members read audit log" on public.audit_log;
create policy "members read audit log" on public.audit_log for select
  using (public.is_member() and (table_name <> 'notify_settings' or public.is_admin()));

-- 太長的內容（文章內文、問卷題目）不存進紀錄，只留下「有改過」，避免佔滿免費空間
create or replace function public.audit_compact(d jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select coalesce(jsonb_object_agg(key, case when length(value::text) > 300 then to_jsonb('__long__'::text) else value end), '{}'::jsonb)
  from jsonb_each(d) where value <> 'null'::jsonb
$$;

-- 觸發器參數：
--   1. 'skip'＝除了列出的欄位都記；'only'＝只記列出的欄位（有個資或機密的表用這個）
--   2. 欄位清單，逗號分隔
--   3. 遮蔽欄位：只記「有改過」，不存內容
create or replace function public.write_activity_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}'::jsonb end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}'::jsonb end;
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  cols text[] := string_to_array(tg_argv[1], ',');
  masked text[] := string_to_array(coalesce(tg_argv[2], ''), ',');
  keep text[];
  diff text[] := '{}';
  v_actor uuid := auth.uid();
  v_record uuid;
  v_label text;
  k text;
  prev public.audit_log;
begin
  -- 由其他觸發器造成的變動不另外記；新成員加入是登入觸發的，要記
  if pg_trigger_depth() > 1 and tg_table_name <> 'profiles' then return null; end if;

  begin -- 紀錄寫入失敗只留警告，不能擋住原本的操作（例如付款入帳）
  select coalesce(array_agg(x), '{}') into keep from jsonb_object_keys(r) x
  where x not in ('id', 'created_at', 'updated_at', 'created_by')
    and case when tg_argv[0] = 'only' then x = any (cols) else x <> all (cols) end;

  if tg_op = 'UPDATE' then
    select coalesce(array_agg(x order by x), '{}') into diff from unnest(keep) x where (o -> x) is distinct from (n -> x);
    if cardinality(diff) = 0 then return null; end if;
    keep := diff;
  end if;

  -- 刪除活動或器材時，連帶刪除（或解除關聯）的資料不另外記，只留「刪除活動」一筆
  if tg_op <> 'INSERT' then
    if to_jsonb(old) ->> 'project_id' is not null and (tg_op = 'DELETE' or diff = '{project_id}')
       and not exists (select 1 from public.projects where id = (to_jsonb(old) ->> 'project_id')::uuid) then
      return null;
    end if;
    if tg_op = 'DELETE' and tg_table_name = 'equipment_loans'
       and not exists (select 1 from public.equipment where id = (r ->> 'equipment_id')::uuid) then
      return null;
    end if;
  end if;

  foreach k in array masked loop
    if o ? k and o -> k <> 'null'::jsonb then o := jsonb_set(o, array[k], '"__masked__"'); end if;
    if n ? k and n -> k <> 'null'::jsonb then n := jsonb_set(n, array[k], '"__masked__"'); end if;
  end loop;
  select coalesce(jsonb_object_agg(key, value), '{}') into o from jsonb_each(o) where key = any (keep);
  select coalesce(jsonb_object_agg(key, value), '{}') into n from jsonb_each(n) where key = any (keep);
  o := public.audit_compact(o);
  n := public.audit_compact(n);

  -- 是誰：刷退由伺服器代為執行，記在按下退費的人身上；新成員加入記在本人身上
  if tg_table_name = 'registrations' and tg_op = 'UPDATE' and v_actor is null
     and (to_jsonb(old) -> 'refund_by') is distinct from (r -> 'refund_by') then
    v_actor := (r ->> 'refund_by')::uuid;
  elsif tg_table_name = 'profiles' and tg_op = 'INSERT' then
    v_actor := (r ->> 'id')::uuid;
  end if;
  if v_actor is not null and not exists (select 1 from public.profiles where id = v_actor) then v_actor := null; end if;

  if r ->> 'id' ~ '^[0-9a-f]{8}-' then v_record := (r ->> 'id')::uuid; end if;

  v_label := case tg_table_name
    when 'project_budget_lines' then r ->> 'category'
    when 'discount_codes' then r ->> 'code'
    when 'profiles' then r ->> 'display_name'
    when 'invoices' then coalesce(r ->> 'invoice_no', r ->> 'relate_number')
    when 'registrations' then concat_ws(' · ', r ->> 'name', r ->> 'ticket_name')
    when 'equipment_loans' then (select e.name from public.equipment e where e.id = (r ->> 'equipment_id')::uuid)
    when 'notify_settings' then null
    when 'app_settings' then null
    else coalesce(r ->> 'title', r ->> 'name')
  end;
  v_label := left(v_label, 200);

  -- 連結與顯示活動名稱用
  if tg_op = 'UPDATE' then
    n := n || jsonb_strip_nulls(jsonb_build_object('project_id', r -> 'project_id', 'equipment_id', r -> 'equipment_id'));

    -- 自動儲存會連續送出很多次：同一人 10 分鐘內接著改同一筆的同樣欄位，併成一筆（狀態與角色變更不合併）
    if v_actor is not null and not (diff && array['status', 'role']) then
      select * into prev from public.audit_log a
      where a.table_name = tg_table_name and a.record_id is not distinct from v_record
      order by a.at desc, a.id desc limit 1;
      if prev.action = 'update' and prev.actor = v_actor and diff <@ prev.changed
         and not (prev.changed && array['status', 'role']) and prev.at > now() - interval '10 minutes' then
        -- 舊值保留第一次改之前的；被清空的欄位也要從新值拿掉
        update public.audit_log
        set at = now(), label = v_label, new_data = (coalesce(prev.new_data, '{}') - diff) || n
        where id = prev.id;
        return null;
      end if;
    end if;
  end if;

  insert into public.audit_log (table_name, record_id, action, actor, changed, old_data, new_data, label)
  values (tg_table_name, v_record, lower(tg_op), v_actor, diff,
          case when tg_op <> 'INSERT' then o end, case when tg_op <> 'DELETE' then n end, v_label);
  exception when others then
    raise warning 'write_activity_log failed on %: %', tg_table_name, sqlerrm;
  end;
  return null;
end $$;

revoke all on function public.write_activity_log(), public.audit_compact(jsonb) from public, anon, authenticated;

do $$
declare x record;
begin
  for x in
    select * from (values
      ('todos', 'skip', 'position,assignee_id,tags,mentions', ''),
      ('calendar_events', 'skip', 'tags,mentions', ''),
      ('projects', 'skip', 'lead_id,tags,mentions', ''),
      ('project_budget_lines', 'skip', 'sort', ''),
      ('project_posts', 'skip', 'tags,mentions,author_id', ''),
      ('ticket_types', 'skip', 'sort', ''),
      ('discount_codes', 'skip', '', ''),
      ('jam_themes', 'skip', '', ''),
      ('jam_teams', 'skip', '', ''),
      ('equipment', 'skip', '', ''),
      ('equipment_loans', 'skip', 'handled_by,out_at,returned_at', ''),
      ('surveys', 'skip', 'opened_at,tags,mentions', ''),
      ('polls', 'skip', 'vote_count,tags,mentions', ''),
      -- 以下有個資或機密，只記列出的欄位
      ('registrations', 'only', 'project_id,ticket_name,name,amount,status,checked_in_at,refund_amount,refund_method,refund_status', ''),
      ('invoices', 'only', 'project_id,amount,status,invoice_no,allowance_total,void_reason', ''),
      ('profiles', 'only', 'display_name,role', ''),
      ('app_settings', 'only', 'discord_guild_id,default_role,invoice_enabled,site_title,site_tagline,site_about,site_links', ''),
      ('notify_settings', 'only', 'enabled,events,digest_hour,site_url,webhook_url', 'webhook_url')
    ) as v (tbl, mode, cols, masked)
  loop
    if to_regclass('public.' || x.tbl) is null then continue; end if;
    execute format('drop trigger if exists zz_activity_%1$s on public.%1$I', x.tbl);
    execute format(
      'create trigger zz_activity_%1$s after insert or update or delete on public.%1$I for each row execute function public.write_activity_log(%2$L, %3$L, %4$L)',
      x.tbl, x.mode, x.cols, x.masked);
  end loop;
end $$;
