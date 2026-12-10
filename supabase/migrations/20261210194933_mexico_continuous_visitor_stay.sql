begin;
set local lock_timeout = '3s';
alter table public.employee_rosters
  add column if not exists mexico_continuous_visitor_stay boolean not null default false;
commit;
