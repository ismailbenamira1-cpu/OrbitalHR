-- Dormant webhook identity. No login, memberships or payment execution grants.
begin;
create role orbital_webhook_caller nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
revoke all on schema billing_schedule_private from orbital_webhook_caller;
revoke all on all tables in schema billing_schedule_private from orbital_webhook_caller;
revoke all on all functions in schema billing_schedule_private from orbital_webhook_caller;
commit;
