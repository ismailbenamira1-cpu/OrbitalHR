-- Rollback rehearsal passed for closed reservation preservation. Open release and concurrency pending.
begin;
CREATE OR REPLACE FUNCTION public.release_unstarted_founding(p_user uuid, p_attempt uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.billing_accounts; r public.founding_reservations;
begin
if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
if exists(select 1 from public.manual_account_closures where user_id=p_user) then return false; end if;
perform pg_catalog.pg_advisory_xact_lock(8675309);
select * into a from public.billing_accounts where user_id=p_user for update;
if not found or a.offered_plan is distinct from 'founding' or a.subscription_status<>'none' or a.stripe_subscription_id is not null or a.stripe_customer_id is not null or a.billing_hold then return false; end if;
select * into r from public.founding_reservations where user_id=p_user and attempt_id=p_attempt for update;
if not found or r.state<>'reserved' or r.created_at>now()-interval '20 hours' or r.bound_customer_id is not null or r.checkout_origin is not null or r.stripe_session_id is not null or exists(select 1 from public.billing_acceptances where attempt_id=p_attempt) then return false; end if;
delete from public.founding_reservations where attempt_id=p_attempt;
update public.billing_accounts set offered_plan=null,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user;
return true;
end $function$
;
insert into auth.users(id) values('fb000000-0000-4000-8000-000000000034');
insert into public.billing_accounts(user_id,offered_plan) values('fb000000-0000-4000-8000-000000000034','founding');
insert into public.founding_reservations(slot,user_id,created_at) select n,'fb000000-0000-4000-8000-000000000034',now()-interval '21 hours' from generate_series(1,10) n where not exists(select 1 from public.founding_reservations where slot=n) limit 1;
do $$ declare a uuid; begin select attempt_id into strict a from public.founding_reservations where user_id='fb000000-0000-4000-8000-000000000034'; insert into public.manual_account_closures(user_id) values('fb000000-0000-4000-8000-000000000034'); if public.release_unstarted_founding('fb000000-0000-4000-8000-000000000034',a) is distinct from false or not exists(select 1 from public.founding_reservations where attempt_id=a) then raise exception 'Preservation failed'; end if; end $$;
select 'PASS: closed founding reservation preserved' as result;
rollback;