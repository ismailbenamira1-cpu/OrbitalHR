-- Draft; rollback-only compilation verified. Behavioral and lock ordering tests pending.
BEGIN;
CREATE OR REPLACE FUNCTION public.allocate_billing_plan(p_user uuid)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.billing_accounts; n integer;
begin

 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
 if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 if exists(select 1 from public.manual_account_closures where user_id=p_user) then raise exception 'Account closed'; end if;
 perform pg_catalog.pg_advisory_xact_lock(8675309);
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or a.subscription_status<>'none' or a.stripe_subscription_id is not null then raise exception 'Account not eligible'; end if;
 if a.offered_plan is not null then return a.offered_plan; end if;
 select count(*) into n from public.founding_reservations where state='paid';
 if n=10 then
 update public.billing_accounts set offered_plan='standard',reconciliation_version=reconciliation_version+1 where user_id=p_user;
 return 'standard';
 end if;
 if exists(select 1 from public.founding_reservations where user_id=p_user) or (select count(*) from public.founding_reservations)<10 then
 perform public.reserve_founding_slot(p_user);
 update public.billing_accounts set offered_plan='founding',reconciliation_version=reconciliation_version+1 where user_id=p_user;
 return 'founding';
 end if;
 return 'waitlist';
end $function$
;
CREATE OR REPLACE FUNCTION public.prepare_allocated_attempt(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare p text; r public.founding_reservations; s public.standard_checkout_attempts;
begin

 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
 if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 if exists(select 1 from public.manual_account_closures where user_id=p_user) then raise exception 'Account closed'; end if;
 p:=public.allocate_billing_plan(p_user);
 if p='waitlist' then return jsonb_build_object('plan',p); end if;
 if p='founding' then
 select * into strict r from public.founding_reservations where user_id=p_user;
 return to_jsonb(r)||jsonb_build_object('plan',p);
 end if;
 insert into public.standard_checkout_attempts(user_id) values(p_user) on conflict(user_id) do nothing;
 select * into strict s from public.standard_checkout_attempts where user_id=p_user;
 return to_jsonb(s)||jsonb_build_object('plan',p);
end $function$
;
CREATE OR REPLACE FUNCTION public.reserve_founding_slot(p_user uuid)
 RETURNS founding_reservations
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.founding_reservations; s smallint;
begin

 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
 if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 if exists(select 1 from public.manual_account_closures where user_id=p_user) then raise exception 'Account closed'; end if;
 perform pg_catalog.pg_advisory_xact_lock(8675309);
 select * into r from public.founding_reservations where user_id=p_user;
 if found then return r; end if;
 if not exists(select 1 from public.billing_accounts where user_id=p_user and subscription_status='none' and stripe_subscription_id is null) then
   raise exception 'Account not eligible';
 end if;
 select n into s from pg_catalog.generate_series(1,10) n where not exists(select 1 from public.founding_reservations f where f.slot=n) order by n limit 1;
 if s is null then raise exception 'No founding slots available'; end if;
 insert into public.founding_reservations(slot,user_id) values(s,p_user) returning * into r;
 return r;
end $function$
;
ROLLBACK;
