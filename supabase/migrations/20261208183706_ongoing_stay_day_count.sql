-- An existing roster row remains a fixed total unless the owner enables counting.
alter table public.employee_rosters add column if not exists stay_days_as_of date;
