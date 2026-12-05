begin;
CREATE OR REPLACE FUNCTION public.bind_founding_schedule_customer_test(p_user uuid, p_attempt uuid, p_customer text, p_origin text, p_session text DEFAULT NULL::text)
 RETURNS founding_reservations
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.billing_accounts; r public.founding_reservations;
begin
 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
 if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 if p_session is null and exists(select 1 from public.manual_account_closures where user_id=p_user) then raise exception 'Account closed'; end if;
 if p_customer is null or p_customer !~ '^cus_[A-Za-z0-9]+$' or p_origin is null or p_origin !~ '^https://[a-zA-Z0-9.-]+$' or (p_session is not null and p_session !~ '^cs_test_[A-Za-z0-9]+$') then raise exception 'Invalid binding'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or a.subscription_status<>'none' or a.stripe_subscription_id is not null or (a.stripe_customer_id is not null and a.stripe_customer_id<>p_customer) then raise exception 'Account not eligible'; end if;
 select * into r from public.founding_reservations where user_id=p_user and attempt_id=p_attempt for update;
 if not found or r.state<>'reserved' or (r.bound_customer_id is not null and r.bound_customer_id<>p_customer) or (r.checkout_origin is not null and r.checkout_origin<>p_origin) or (r.stripe_session_id is not null and r.stripe_session_id is distinct from p_session) then raise exception 'Attempt mismatch'; end if;
 if r.checkout_path is distinct from 'schedule' or p_session is not null or not exists(select 1 from public.founding_recurring_consents where attempt_id=p_attempt and user_id=p_user) then raise exception 'Schedule consent required'; end if;
 if p_session is not null and (r.bound_customer_id is null or r.checkout_origin is null) then raise exception 'Persist attempt before session creation'; end if;
 update public.billing_accounts set stripe_customer_id=p_customer,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user and stripe_customer_id is null;
 update public.founding_reservations set checkout_path='schedule',bound_customer_id=p_customer,checkout_origin=p_origin,stripe_session_id=coalesce(p_session,stripe_session_id) where user_id=p_user returning * into r;
 return r;
end $function$
;
revoke all on function public.bind_founding_schedule_customer_test(uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
do $$
declare u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); s smallint; r public.founding_reservations;
begin
 select i into s from generate_series(1,10) i where not exists(select 1 from public.founding_reservations f where f.slot=i) limit 1;
 insert into auth.users(id) values(u);
 insert into public.billing_accounts(user_id,offered_plan) values(u,'founding') on conflict(user_id) do update set offered_plan='founding';
 insert into public.founding_reservations(slot,user_id,attempt_id,state) values(s,u,a,'reserved');
 begin perform public.bind_founding_schedule_customer_test(u,a,'cus_ScheduleFixture','https://gate5-transactional-checkout.orbitalhr.pages.dev'); raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm<>'Schedule consent required' then raise; end if; end;
 if public.register_founding_consent_test(u,a,'synthetic',repeat('a',64),'price_Test') is distinct from true then raise exception 'Consent failed'; end if;
 r:=public.bind_founding_schedule_customer_test(u,a,'cus_ScheduleFixture','https://gate5-transactional-checkout.orbitalhr.pages.dev');
 if r.bound_customer_id is distinct from 'cus_ScheduleFixture' or r.checkout_path is distinct from 'schedule' then raise exception 'Binding failed'; end if;
 r:=public.bind_founding_schedule_customer_test(u,a,'cus_ScheduleFixture','https://gate5-transactional-checkout.orbitalhr.pages.dev');
 if r.bound_customer_id is distinct from 'cus_ScheduleFixture' then raise exception 'Retry failed'; end if;
end $$;
select 'PASS' as schedule_customer_binding;
rollback;