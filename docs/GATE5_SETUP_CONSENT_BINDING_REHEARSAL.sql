begin;
create function public.register_founding_setup_test(p_user uuid,p_attempt uuid,p_customer text,p_session text,p_intent text,p_method text,p_start timestamptz,p_end timestamptz) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_user is null or p_attempt is null or p_start is null or p_end is null then return false; end if;
 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
 if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 if exists(select 1 from public.manual_account_closures where user_id=p_user) then return false; end if;
 if p_end at time zone 'UTC' <> (p_start at time zone 'UTC')+interval '12 months' then return false; end if;
 perform 1 from public.billing_accounts where user_id=p_user and offered_plan='founding' and subscription_status='none' and stripe_subscription_id is null and stripe_customer_id=p_customer and not billing_hold for update;
 if not found then return false; end if;
 perform 1 from public.founding_reservations where user_id=p_user and attempt_id=p_attempt and state='reserved' and bound_customer_id=p_customer and stripe_session_id is null for update;
 if not found then return false; end if;
 insert into public.founding_schedule_bindings(attempt_id,user_id,customer_id,setup_session_id,setup_intent_id,payment_method_id,expected_start,expected_end,consent_version,consent_sha256,consent_at,price_id)
 select p_attempt,p_user,p_customer,p_session,p_intent,p_method,p_start,p_end,c.consent_version,c.consent_sha256,c.accepted_at,c.price_id from public.founding_recurring_consents c where c.attempt_id=p_attempt and c.user_id=p_user and c.accepted_at<=p_start
 on conflict(attempt_id) do nothing;
 return exists(select 1 from public.founding_schedule_bindings b join public.founding_recurring_consents c using(attempt_id) where b.attempt_id=p_attempt and b.user_id=p_user and c.user_id=p_user and b.customer_id=p_customer and b.setup_session_id=p_session and b.setup_intent_id=p_intent and b.payment_method_id=p_method and b.expected_start=p_start and b.expected_end=p_end and b.consent_version=c.consent_version and b.consent_sha256=c.consent_sha256 and b.price_id=c.price_id and b.consent_at=c.accepted_at);
end $$;
revoke all on function public.register_founding_setup_test(uuid,uuid,text,text,text,text,timestamptz,timestamptz) from public,anon,authenticated,service_role;
do $$
declare u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); s smallint; t timestamptz:=now();
begin
 select i into s from generate_series(1,10) i where not exists(select 1 from public.founding_reservations r where r.slot=i) limit 1;
 insert into auth.users(id) values(u);
 insert into public.billing_accounts(user_id,offered_plan,stripe_customer_id) values(u,'founding','cus_SetupFixture') on conflict(user_id) do update set offered_plan='founding',stripe_customer_id='cus_SetupFixture';
 insert into public.founding_reservations(slot,user_id,attempt_id,state,bound_customer_id,checkout_origin) values(s,u,a,'reserved','cus_SetupFixture','https://gate5-transactional-checkout.orbitalhr.pages.dev');
 if public.register_founding_setup_test(u,a,'cus_SetupFixture','cs_test_SetupFixture','seti_SetupFixture','pm_SetupFixture',t,t+interval '12 months') is distinct from false then raise exception 'Missing consent accepted'; end if;
 if public.register_founding_consent_test(u,a,'synthetic',repeat('a',64),'price_Test') is distinct from true then raise exception 'Consent failed'; end if;
 if public.register_founding_setup_test(u,a,'cus_SetupFixture','cs_test_SetupFixture','seti_SetupFixture','pm_SetupFixture',t,t+interval '12 months') is distinct from true then raise exception 'Setup failed'; end if;
 if public.register_founding_setup_test(u,a,'cus_SetupFixture','cs_test_SetupFixture','seti_SetupFixture','pm_SetupFixture',t,t+interval '12 months') is distinct from true then raise exception 'Retry failed'; end if;
 if public.register_founding_setup_test(u,a,'cus_SetupFixture','cs_test_SetupFixture','seti_SetupFixture','pm_Other',t,t+interval '12 months') is distinct from false then raise exception 'Conflict accepted'; end if;
end $$;
select 'PASS' as setup_consent_binding;
rollback;