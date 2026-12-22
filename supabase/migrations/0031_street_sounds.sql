-- 0031：夜城街道語音（音效板）
-- 一般成員以上可以播放；只有管理員能新增、修改、刪除
-- 需要先執行過 0024、0029。不需要 0030。可以重複執行

create table if not exists public.street_sounds (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 20),
  path text not null, -- bucket street-sounds 裡的檔名；builtin: 開頭＝網站內建的檔案
  volume real not null default 1 check (volume between 0 and 1),
  active boolean not null default true,
  sort integer not null default 0,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.street_sounds enable row level security;
grant select, insert, update, delete on public.street_sounds to authenticated;

drop policy if exists "community read sounds" on public.street_sounds;
create policy "community read sounds" on public.street_sounds for select to authenticated
  using ((select public.is_community()));

drop policy if exists "admins manage sounds" on public.street_sounds;
create policy "admins manage sounds" on public.street_sounds for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- 第一個語音：「太棒了」（檔案跟著網站一起發布）
insert into public.street_sounds (name, path, created_by)
select '👏 太棒了', 'builtin:great.mp3', null
where not exists (select 1 from public.street_sounds);

-- 語音檔空間：私人 bucket，單檔 2 MB
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('street-sounds', 'street-sounds', false, 2097152,
        array['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/webm'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "street sounds read" on storage.objects;
create policy "street sounds read" on storage.objects for select to authenticated
  using (bucket_id = 'street-sounds' and public.is_community());

drop policy if exists "street sounds upload" on storage.objects;
create policy "street sounds upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'street-sounds' and public.is_admin());

drop policy if exists "street sounds delete" on storage.objects;
create policy "street sounds delete" on storage.objects for delete to authenticated
  using (bucket_id = 'street-sounds' and public.is_admin());

-- 編輯紀錄（0027）與即時同步
do $$
begin
  if to_regprocedure('public.write_activity_log()') is not null then
    drop trigger if exists zz_activity_street_sounds on public.street_sounds;
    create trigger zz_activity_street_sounds after insert or update or delete on public.street_sounds
      for each row execute function public.write_activity_log('skip', 'sort', '');
  end if;
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'street_sounds') then
    alter publication supabase_realtime add table public.street_sounds;
  end if;
end $$;
