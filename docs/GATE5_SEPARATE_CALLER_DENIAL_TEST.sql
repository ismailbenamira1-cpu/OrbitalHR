begin;
create role orbital_schedule_caller nologin nobypassrls;
grant orbital_schedule_caller to postgres with set true;
grant usage on schema public,billing_schedule_private to orbital_schedule_caller;
set local role orbital_schedule_caller;
do $$ begin
 begin
 update public.billing_accounts set stripe_customer_id='cus_DeniedFixture' where false;
 raise exception 'Direct account update permitted';
 exception when insufficient_privilege then null;
 end;
 begin
 insert into public.founding_recurring_consents(attempt_id,user_id,consent_version,consent_sha256,price_id) values(gen_random_uuid(),gen_random_uuid(),'synthetic',repeat('a',64),'price_Test');
 raise exception 'Direct consent insert permitted';
 exception when insufficient_privilege then null;
 end;
 begin
 update public.founding_schedule_bindings set subscription_id='sub_DeniedFixture' where false;
 raise exception 'Direct schedule update permitted';
 exception when insufficient_privilege then null;
 end;
end $$;
select 'PASS' as caller_direct_write_denial;
reset role;
rollback;