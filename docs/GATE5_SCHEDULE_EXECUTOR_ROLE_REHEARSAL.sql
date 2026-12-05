begin;
create role orbital_schedule_executor nologin nobypassrls;
grant usage on schema billing_schedule_private to orbital_schedule_executor;
grant execute on all functions in schema billing_schedule_private to orbital_schedule_executor;
select has_schema_privilege('orbital_schedule_executor','billing_schedule_private','USAGE') as executor_usage, bool_and(has_function_privilege('orbital_schedule_executor',oid,'EXECUTE')) as executor_functions,bool_and(not has_function_privilege('service_role',oid,'EXECUTE') and not has_function_privilege('authenticated',oid,'EXECUTE')) as existing_roles_denied from pg_proc where pronamespace='billing_schedule_private'::regnamespace;
rollback;