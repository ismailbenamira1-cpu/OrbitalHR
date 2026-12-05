begin;
create schema if not exists billing_schedule_private;
revoke all on schema billing_schedule_private from public,anon,authenticated,service_role;
alter function public.register_founding_consent_test(uuid,uuid,text,text,text) set schema billing_schedule_private;
alter function public.register_founding_setup_test(uuid,uuid,text,text,text,text,timestamptz,timestamptz) set schema billing_schedule_private;
alter function public.bind_founding_schedule_customer_test(uuid,uuid,text,text,text) set schema billing_schedule_private;
alter function public.bind_founding_schedule_test(uuid,text,text) set schema billing_schedule_private;
select count(*) as private_functions, bool_and(not has_function_privilege('authenticated',oid,'EXECUTE') and not has_function_privilege('service_role',oid,'EXECUTE')) as restricted from pg_proc where pronamespace='billing_schedule_private'::regnamespace;
rollback;