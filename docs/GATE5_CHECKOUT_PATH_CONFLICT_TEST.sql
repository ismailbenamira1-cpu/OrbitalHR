begin;
alter table public.founding_reservations add column checkout_path text check(checkout_path in ('legacy','schedule'));
-- Existing bound attempts cannot safely be reclassified as schedule attempts.
update public.founding_reservations set checkout_path='legacy' where bound_customer_id is not null or checkout_origin is not null or stripe_session_id is not null;
create function public.guard_founding_checkout_path() returns trigger language plpgsql set search_path='' as $$
begin
 if old.checkout_path is not null and new.checkout_path is distinct from old.checkout_path then raise exception 'Checkout path immutable'; end if;
 return new;
end $$;
revoke all on function public.guard_founding_checkout_path() from public,anon,authenticated,service_role;
create trigger founding_checkout_path_guard before update on public.founding_reservations for each row execute function public.guard_founding_checkout_path();
CREATE OR REPLACE FUNCTION public.bind_founding_attempt(p_user uuid, p_attempt uuid, p_customer text, p_origin text, p_session text DEFAULT NULL::text)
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
 if r.checkout_path='schedule' then raise exception 'Schedule checkout required'; end if;
 if p_session is not null and (r.bound_customer_id is null or r.checkout_origin is null) then raise exception 'Persist attempt before session creation'; end if;
 update public.billing_accounts set stripe_customer_id=p_customer,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user and stripe_customer_id is null;
 update public.founding_reservations set checkout_path='legacy',bound_customer_id=p_customer,checkout_origin=p_origin,stripe_session_id=coalesce(p_session,stripe_session_id) where user_id=p_user returning * into r;
 return r;
end $function$
;
CREATE OR REPLACE FUNCTION public.register_founding_consent_test(p_user uuid, p_attempt uuid, p_version text, p_hash text, p_price text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
 if p_user is null or p_attempt is null then return false; end if;
 if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 if exists(select 1 from public.manual_account_closures where user_id=p_user) then return false; end if;
 perform 1 from public.billing_accounts where user_id=p_user and offered_plan='founding' and subscription_status='none' and stripe_subscription_id is null and not billing_hold for update;
 if not found then return false; end if;
 perform 1 from public.founding_reservations where user_id=p_user and attempt_id=p_attempt and state='reserved' and stripe_session_id is null for update;
 if not found then return false; end if;
 update public.founding_reservations set checkout_path='schedule' where attempt_id=p_attempt and user_id=p_user and (checkout_path='schedule' or (checkout_path is null and bound_customer_id is null and checkout_origin is null));
 if not found then return false; end if;
 insert into public.founding_recurring_consents(attempt_id,user_id,consent_version,consent_sha256,price_id) values(p_attempt,p_user,p_version,p_hash,p_price) on conflict(attempt_id) do nothing;
 return exists(select 1 from public.founding_recurring_consents where attempt_id=p_attempt and user_id=p_user and consent_version=p_version and consent_sha256=p_hash and price_id=p_price);
end $function$
;
CREATE OR REPLACE FUNCTION public.register_founding_setup_test(p_user uuid, p_attempt uuid, p_customer text, p_session text, p_intent text, p_method text, p_start timestamp with time zone, p_end timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if p_user is null or p_attempt is null or p_start is null or p_end is null then return false; end if;
 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
 if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 if exists(select 1 from public.manual_account_closures where user_id=p_user) then return false; end if;
 if extract(month from p_start at time zone 'UTC')=2 and extract(day from p_start at time zone 'UTC')=29 then return false; end if;
 if p_end at time zone 'UTC' <> (p_start at time zone 'UTC')+interval '12 months' then return false; end if;
 perform 1 from public.billing_accounts where user_id=p_user and offered_plan='founding' and subscription_status='none' and stripe_subscription_id is null and stripe_customer_id=p_customer and not billing_hold for update;
 if not found then return false; end if;
 perform 1 from public.founding_reservations where user_id=p_user and attempt_id=p_attempt and state='reserved' and checkout_path='schedule' and bound_customer_id=p_customer and stripe_session_id is null for update;
 if not found then return false; end if;
 insert into public.founding_schedule_bindings(attempt_id,user_id,customer_id,setup_session_id,setup_intent_id,payment_method_id,expected_start,expected_end,consent_version,consent_sha256,consent_at,price_id)
 select p_attempt,p_user,p_customer,p_session,p_intent,p_method,p_start,p_end,c.consent_version,c.consent_sha256,c.accepted_at,c.price_id from public.founding_recurring_consents c where c.attempt_id=p_attempt and c.user_id=p_user and c.accepted_at<=p_start
 on conflict(attempt_id) do nothing;
 return exists(select 1 from public.founding_schedule_bindings b join public.founding_recurring_consents c using(attempt_id) where b.attempt_id=p_attempt and b.user_id=p_user and c.user_id=p_user and b.customer_id=p_customer and b.setup_session_id=p_session and b.setup_intent_id=p_intent and b.payment_method_id=p_method and b.expected_start=p_start and b.expected_end=p_end and b.consent_version=c.consent_version and b.consent_sha256=c.consent_sha256 and b.price_id=c.price_id and b.consent_at=c.accepted_at);
end $function$
;

do $$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); s smallint; z smallint;
begin
 select min(i),max(i) into s,z from generate_series(1,10) i where not exists(select 1 from public.founding_reservations r where r.slot=i);
 insert into auth.users(id) values(u),(v);
 insert into public.billing_accounts(user_id,offered_plan) values(u,'founding'),(v,'founding') on conflict(user_id) do update set offered_plan='founding';
 insert into public.founding_reservations(slot,user_id,attempt_id,state) values(s,u,a,'reserved'),(z,v,b,'reserved');
 if public.register_founding_consent_test(u,a,'synthetic',repeat('a',64),'price_Test') is distinct from true then raise exception 'Consent failed'; end if;
 begin perform public.bind_founding_attempt(u,a,'cus_PathFixture','https://gate5-transactional-checkout.orbitalhr.pages.dev'); raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm<>'Schedule checkout required' then raise; end if; end;
 perform public.bind_founding_attempt(v,b,'cus_LegacyFixture','https://gate5-transactional-checkout.orbitalhr.pages.dev');
 if public.register_founding_consent_test(v,b,'synthetic',repeat('a',64),'price_Test') is distinct from false then raise exception 'Legacy consent accepted'; end if;
 if not exists(select 1 from public.founding_reservations where attempt_id=a and checkout_path='schedule') or not exists(select 1 from public.founding_reservations where attempt_id=b and checkout_path='legacy') then raise exception 'Path mismatch'; end if;
end $$;
select 'PASS' as integrated_path_conflict;
rollback;