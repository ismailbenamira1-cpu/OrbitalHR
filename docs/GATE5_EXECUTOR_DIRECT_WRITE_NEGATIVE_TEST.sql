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
grant execute on function billing_schedule_private.bind_founding_schedule_customer_test(uuid,uuid,text,text,text),billing_schedule_private.register_founding_setup_test(uuid,uuid,text,text,text,text,timestamptz,timestamptz),billing_schedule_private.bind_founding_schedule_test(uuid,text,text) to orbital_schedule_executor;
grant update(stripe_customer_id,reconciliation_version) on public.billing_accounts to orbital_schedule_executor;
grant update(bound_customer_id,checkout_origin,stripe_session_id) on public.founding_reservations to orbital_schedule_executor;
grant select,insert on public.founding_schedule_bindings to orbital_schedule_executor;
grant update(schedule_id,subscription_id) on public.founding_schedule_bindings to orbital_schedule_executor;
create policy executor_binding_read on public.founding_schedule_bindings for select to orbital_schedule_executor using(user_id=auth.uid());
create policy executor_binding_insert on public.founding_schedule_bindings for insert to orbital_schedule_executor with check(user_id=auth.uid() and exists(select 1 from public.founding_reservations r where r.attempt_id=founding_schedule_bindings.attempt_id and r.user_id=founding_schedule_bindings.user_id and r.checkout_path='schedule' and r.bound_customer_id=founding_schedule_bindings.customer_id));
create policy executor_binding_update on public.founding_schedule_bindings for update to orbital_schedule_executor using(user_id=auth.uid()) with check(user_id=auth.uid());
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
set local role orbital_schedule_executor;
do $$ begin
 if billing_schedule_private.register_founding_consent_test(current_setting('request.jwt.claim.sub')::uuid,current_setting('test.own_attempt')::uuid,'synthetic',repeat('a',64),'price_Test') is distinct from true then raise exception 'Function failed'; end if;
 update public.billing_accounts set stripe_customer_id='cus_BypassFixture' where user_id::text=current_setting('request.jwt.claim.sub');
 if not exists(select 1 from public.billing_accounts where stripe_customer_id='cus_BypassFixture') then raise exception 'Bypass not reproduced'; end if;
  if (select count(*) from public.founding_recurring_consents)<>1 then raise exception 'Own write failed'; end if;
 begin
 insert into public.founding_recurring_consents(attempt_id,user_id,consent_version,consent_sha256,price_id) values(current_setting('test.other_attempt')::uuid,current_setting('test.other_user')::uuid,'synthetic',repeat('b',64),'price_Test');
 raise exception 'Cross account write accepted';
 exception when insufficient_privilege then null;
 end;
 begin
 insert into public.founding_recurring_consents(attempt_id,user_id,consent_version,consent_sha256,price_id) values(current_setting('test.other_attempt')::uuid,current_setting('request.jwt.claim.sub')::uuid,'synthetic',repeat('c',64),'price_Test');
 raise exception 'Mismatched reservation accepted';
 exception when insufficient_privilege then null;
 end;
end $$;
select 'DIRECT_WRITE_BYPASS_REPRODUCED' as finding;
reset role;
rollback;