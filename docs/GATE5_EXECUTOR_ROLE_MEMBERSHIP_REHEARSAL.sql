begin;
create role orbital_schedule_executor nologin nobypassrls;
grant orbital_schedule_executor to postgres with set true;
grant usage on schema billing_schedule_private,public to orbital_schedule_executor;
grant select on public.founding_recurring_consents to orbital_schedule_executor;
set local role orbital_schedule_executor;
select current_user as effective_role,count(*) as visible_consents from public.founding_recurring_consents;
reset role;
rollback;