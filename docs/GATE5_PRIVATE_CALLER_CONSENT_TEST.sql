begin;
create role orbital_schedule_executor nologin nobypassrls;
grant orbital_schedule_executor to postgres with set true;
grant usage on schema public,billing_schedule_private to orbital_schedule_executor;
grant select,insert on public.founding_recurring_consents to orbital_schedule_executor;
create policy executor_read on public.founding_recurring_consents for select to orbital_schedule_executor using(user_id=auth.uid());
grant select on public.founding_reservations to orbital_schedule_executor;
create policy executor_reservation_read on public.founding_reservations for select to orbital_schedule_executor using(user_id=auth.uid());
create policy executor_insert on public.founding_recurring_consents for insert to orbital_schedule_executor with check(user_id=auth.uid() and exists(select 1 from public.founding_reservations r where r.attempt_id=founding_recurring_consents.attempt_id and r.user_id=founding_recurring_consents.user_id and r.checkout_path='schedule' and r.state='reserved'));
grant execute on function billing_schedule_private.register_founding_consent_test(uuid,uuid,text,text,text) to orbital_schedule_executor;
grant select on public.billing_accounts,public.manual_account_closures to orbital_schedule_executor;
grant update(updated_at) on public.billing_accounts to orbital_schedule_executor;
grant update(checkout_path) on public.founding_reservations to orbital_schedule_executor;
create policy executor_account_read on public.billing_accounts for select to orbital_schedule_executor using(user_id=auth.uid());
create policy executor_account_lock on public.billing_accounts for update to orbital_schedule_executor using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy executor_closure_read on public.manual_account_closures for select to orbital_schedule_executor using(user_id=auth.uid());
create policy executor_reservation_update on public.founding_reservations for update to orbital_schedule_executor using(user_id=auth.uid()) with check(user_id=auth.uid());
do $$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); s int; z int;
begin
 select min(i),max(i) into s,z from generate_series(1,10) i where not exists(select 1 from public.founding_reservations f where f.slot=i);
 insert into auth.users(id) values(u),(v);
 insert into public.billing_accounts(user_id,offered_plan) values(u,'founding'),(v,'founding') on conflict(user_id) do update set offered_plan='founding';
 insert into public.founding_reservations(slot,user_id,attempt_id,state,checkout_path) values(s,u,a,'reserved','schedule'),(z,v,b,'reserved','schedule');
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform set_config('request.jwt.claims',json_build_object('sub',u,'role','orbital_schedule_executor')::text,true);
 perform set_config('test.own_attempt',a::text,true);
 perform set_config('test.other_attempt',b::text,true);
 perform set_config('test.other_user',v::text,true);
end $$;
create role orbital_schedule_caller nologin nobypassrls;
grant orbital_schedule_caller to postgres with set true;
grant usage on schema billing_schedule_private to orbital_schedule_caller;
grant create on schema billing_schedule_private to orbital_schedule_executor;
create function billing_schedule_private.executor_identity() returns uuid language sql security invoker set search_path='' return auth.uid();
revoke all on function billing_schedule_private.executor_identity() from public,anon,authenticated,service_role;
grant execute on function billing_schedule_private.executor_identity() to orbital_schedule_executor;
create function billing_schedule_private.caller_consent(p_user uuid,p_attempt uuid,p_version text,p_hash text,p_price text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if billing_schedule_private.executor_identity() is null or billing_schedule_private.executor_identity() is distinct from p_user then return false; end if;
 return billing_schedule_private.register_founding_consent_test(p_user,p_attempt,p_version,p_hash,p_price);
end $$;
alter function billing_schedule_private.caller_consent(uuid,uuid,text,text,text) owner to orbital_schedule_executor;
revoke all on function billing_schedule_private.caller_consent(uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function billing_schedule_private.caller_consent(uuid,uuid,text,text,text) to orbital_schedule_caller;
revoke create on schema billing_schedule_private from orbital_schedule_executor;
set local role orbital_schedule_caller;
do $$ begin
 if billing_schedule_private.caller_consent(current_setting('request.jwt.claim.sub')::uuid,current_setting('test.own_attempt')::uuid,'synthetic',repeat('a',64),'price_Test') is distinct from true then raise exception 'Authorized call failed'; end if;
 if billing_schedule_private.caller_consent(current_setting('test.other_user')::uuid,current_setting('test.other_attempt')::uuid,'synthetic',repeat('b',64),'price_Test') is distinct from false then raise exception 'Cross account call accepted'; end if;
 begin
 update public.billing_accounts set stripe_customer_id='cus_Bypass' where false;
 raise exception 'Direct write accepted';
 exception when insufficient_privilege then null;
 end;
end $$;
select 'PASS' as caller_function_test;
reset role;
rollback;