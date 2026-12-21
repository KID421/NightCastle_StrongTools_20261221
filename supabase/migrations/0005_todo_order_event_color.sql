-- 待辦拖曳排序、行程顏色
alter table public.todos
  add column if not exists position double precision not null default extract(epoch from now());

alter table public.calendar_events
  add column if not exists color text not null default 'violet';

create index if not exists todos_status_position_idx on public.todos (status, position);
