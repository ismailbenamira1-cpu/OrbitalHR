begin;
create role orbital_schedule_server nologin noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
grant orbital_schedule_server to postgres with set true;
grant orbital_schedule_caller to orbital_schedule_server with inherit false,set true;
set local role orbital_schedule_server;
select current_user as server_role,pg_has_role(current_user,'orbital_schedule_executor','MEMBER') as executor_member,has_column_privilege(current_user,'public.billing_accounts','stripe_customer_id','update') as direct_write;
set local role orbital_schedule_caller;
do $$ begin
if pg_has_role(session_user,'orbital_schedule_executor','MEMBER') is null then raise exception 'Unexpected membership result'; end if;
if has_column_privilege(current_user,'public.billing_accounts','stripe_customer_id','update') then raise exception 'Direct write allowed'; end if;
if not has_function_privilege(current_user,'billing_schedule_private.caller_consent(uuid,uuid,text,text,text)','execute') then raise exception 'Gateway unavailable'; end if;
end $$;
select 'PASS' as caller_switch,pg_has_role('orbital_schedule_server','orbital_schedule_executor','MEMBER') as executor_member,has_column_privilege('orbital_schedule_server','public.billing_accounts','stripe_customer_id','update') as server_direct_write;
reset role;
rollback;