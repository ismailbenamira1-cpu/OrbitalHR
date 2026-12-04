begin;
set local lock_timeout='5s';

-- Rollback-tested staging draft; not deployed. Requires shared closure and release writer protocol.
create function public.lock_checkout_readiness(p_user uuid)
returns uuid language plpgsql security invoker set search_path='' as $fn$
declare org uuid;
begin
 select b.organization_id into org from public.organization_billing_owners b where b.user_id=p_user;
 if org is null then raise exception 'Legal readiness required'; end if;
 perform 1 from public.organizations o where o.id=org and o.lifecycle_state='active' for update;
 if not found then raise exception 'Legal readiness required'; end if;
 if not pg_catalog.pg_try_advisory_xact_lock(724105,1) then raise exception 'Legal coordination busy' using errcode='55P03'; end if;
 if not exists(select 1 from public.organization_billing_owners b where b.user_id=p_user and b.organization_id=org) or public.has_current_legal_acceptance(p_user) is distinct from true or public.has_current_dpa_execution(p_user) is distinct from true then raise exception 'Legal readiness required'; end if;
 return org;
end $fn$;
revoke all on function public.lock_checkout_readiness(uuid) from public,anon,authenticated,service_role;
grant execute on function public.lock_checkout_readiness(uuid) to service_role;
-- Invoke before allocation in the same transaction; do not expose as separate preflight.
-- Owner mapping and membership changes and legacy closure must coordinate on the same organization lock.
-- Positive path and simultaneous contention remain unverified; no Stripe call authorized.

create table public.checkout_legal_evidence (
 attempt_id uuid primary key,
 user_id uuid not null,
 organization_id uuid not null,
 release_id text not null,
 dpa_version text not null,
 bound_at timestamptz not null default now(),
 foreign key(user_id,organization_id,release_id) references public.legal_acceptances(user_id,organization_id,release_id) on delete restrict,
 foreign key(organization_id,dpa_version) references public.legal_dpa_executions(organization_id,dpa_version) on delete restrict
);
alter table public.checkout_legal_evidence enable row level security;
revoke all on public.checkout_legal_evidence from public,anon,authenticated,service_role;
grant select,insert on public.checkout_legal_evidence to service_role;
create trigger checkout_legal_evidence_append_only before update or delete on public.checkout_legal_evidence for each row execute function public.guard_legal_evidence_mutation();
create function public.prepare_legal_checkout(p_user uuid,p_plan text,p_terms text)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare a jsonb; org uuid; rel text; dpa text; attempt uuid;
begin
 -- Serialize release changes during this transaction. External Stripe calls remain outside it.
 if p_terms is distinct from 'commercial-screening-v2' then raise exception 'Current commercial acceptance required'; end if;
 org:=public.lock_checkout_readiness(p_user);
 select release_id into strict rel from public.legal_releases where approved and effective_at<=now();
 select dpa_version into strict dpa from public.legal_dpa_releases where approved and effective_at<=now();
 a:=public.prepare_allocated_attempt(p_user);
 if a->>'plan'='waitlist' then return a; end if;
 if a->>'plan' is distinct from p_plan or a->>'state' is distinct from 'reserved' then raise exception 'Attempt mismatch'; end if;
 attempt:=(a->>'attempt_id')::uuid;
 if public.record_billing_acceptance(p_user,attempt,p_plan,p_terms) is distinct from true then raise exception 'Commercial acceptance required'; end if;
 insert into public.checkout_legal_evidence(attempt_id,user_id,organization_id,release_id,dpa_version) values(attempt,p_user,org,rel,dpa) on conflict(attempt_id) do nothing;
 if not exists(select 1 from public.checkout_legal_evidence e where e.attempt_id=attempt and e.user_id=p_user and e.organization_id=org and e.release_id=rel and e.dpa_version=dpa) then raise exception 'Existing attempt requires legal reconciliation'; end if;
 return a;
end $fn$;
revoke all on function public.prepare_legal_checkout(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.prepare_legal_checkout(uuid,text,text) to service_role;
-- Before applying: verify lock privileges, closure race, DPA artifact model, and
-- payment reconciliation. Existing checkout attempts must not be silently rebound.


CREATE OR REPLACE FUNCTION public.operator_close_roster(p_user_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare n integer; org uuid;
begin
 if p_user_id is null or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'Unknown closure subject'; end if;
 perform pg_catalog.set_config('lock_timeout','5s',true);
 select organization_id into org from public.organization_billing_owners where user_id=p_user_id;
 if org is not null then
   perform 1 from public.organizations where id=org for update;
   if not found or not exists(select 1 from public.organization_billing_owners where user_id=p_user_id and organization_id=org) then raise exception 'Closure mapping changed'; end if;
 end if;
 lock table public.employee_rosters in share row exclusive mode;
 insert into public.manual_account_closures(user_id) values(p_user_id) on conflict(user_id) do nothing;
 delete from public.employee_rosters where user_id=p_user_id;
 get diagnostics n=row_count;
 update public.manual_account_closures set erased_at=coalesce(erased_at,now()) where user_id=p_user_id;
 return n;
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
CREATE OR REPLACE FUNCTION public.roster_commercial_authorized()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select coalesce(public.has_current_legal_acceptance(auth.uid()) and public.has_current_dpa_execution(auth.uid()),false) $function$
;
revoke all on function public.roster_commercial_authorized() from public,anon,authenticated,service_role;
grant execute on function public.roster_commercial_authorized() to authenticated;

do $$ begin
if (select count(*) from public.employee_rosters)<>6 then raise exception 'Roster baseline changed'; end if;
if (select count(*) from public.legal_dpa_releases where approved)<>0 then raise exception 'Unexpected DPA approval'; end if;
if public.roster_commercial_authorized() is distinct from false then raise exception 'Unexpected authorization'; end if;
end $$;
select 'PASS: combined additive migration compatibility' as result;
CREATE OR REPLACE FUNCTION public.apply_allocated_payment(p_event text, p_user uuid, p_customer text, p_subscription text, p_session text, p_invoice text, p_version bigint, p_plan text, p_paid_through timestamp with time zone, p_cancel boolean)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.billing_accounts; n integer; bound_session text; bound_attempt uuid;
begin
 if p_event is null or p_event !~ '^evt_[A-Za-z0-9]+$' or p_invoice is null or p_invoice !~ '^in_[A-Za-z0-9]+$' or p_subscription is null or p_subscription !~ '^sub_[A-Za-z0-9]+$' or p_session is null or p_session !~ '^cs_live_[A-Za-z0-9]+$' or p_customer is null or p_customer !~ '^cus_[A-Za-z0-9]+$' or p_plan is null or p_plan not in ('founding','standard') or p_paid_through is null or p_paid_through<=now() or p_paid_through>now()+interval '32 days' or p_cancel is null or p_version is null then raise exception 'Invalid payment'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or a.stripe_customer_id is distinct from p_customer or a.offered_plan is null or (a.stripe_subscription_id is not null and a.stripe_subscription_id<>p_subscription) then raise exception 'Binding mismatch'; end if;
 if not public.is_verified_billing_owner(p_user) then raise exception 'Company verification required'; end if;
 if a.billing_hold then raise exception 'Billing hold'; end if;
 if a.offered_plan='founding' then select stripe_session_id,attempt_id into bound_session,bound_attempt from public.founding_reservations where user_id=p_user and bound_customer_id=p_customer;
 else select stripe_session_id,attempt_id into bound_session,bound_attempt from public.standard_checkout_attempts where user_id=p_user and bound_customer_id=p_customer; end if;
 if bound_session is distinct from p_session then raise exception 'Checkout mismatch'; end if;
 if not exists(select 1 from public.billing_acceptances where user_id=p_user and attempt_id=bound_attempt and plan=a.offered_plan and (terms_version='founding-12-standard-v1' or (terms_version='commercial-screening-v2' and exists(select 1 from public.checkout_legal_evidence e where e.attempt_id=bound_attempt and e.user_id=p_user)))) then raise exception 'Acceptance required'; end if;
 if exists(select 1 from public.billing_paid_invoices where invoice_id=p_invoice and (user_id<>p_user or period_end<>p_paid_through or price_plan<>p_plan)) then raise exception 'Invoice mismatch'; end if;
 if exists(select 1 from public.billing_webhook_events where event_id=p_event) then
 if exists(select 1 from public.billing_paid_invoices where invoice_id=p_invoice and user_id=p_user) then return 'duplicate'; end if;
 raise exception 'Event mismatch'; end if;
 if a.reconciliation_version<>p_version then raise exception 'Stale reconciliation'; end if;
 if exists(select 1 from public.billing_paid_invoices where invoice_id=p_invoice) then insert into public.billing_webhook_events(event_id,processed_at) values(p_event,now()); return 'duplicate_invoice'; end if;
 select count(*) into n from public.billing_paid_invoices where user_id=p_user and price_plan='founding';
 if p_plan is distinct from (case when a.offered_plan='founding' and n<12 then 'founding' else 'standard' end) then raise exception 'Price mismatch'; end if;
 if a.paid_through is not null and p_paid_through<=a.paid_through then raise exception 'Non-increasing coverage'; end if;
 insert into public.billing_paid_invoices(invoice_id,user_id,period_end,price_plan) values(p_invoice,p_user,p_paid_through,p_plan);
 update public.billing_accounts set stripe_subscription_id=p_subscription,subscription_status='active',paid_through=p_paid_through,cancel_at_period_end=p_cancel,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user;
 if a.offered_plan='founding' then update public.founding_reservations set state='paid' where user_id=p_user; else update public.standard_checkout_attempts set state='paid' where user_id=p_user; end if;
 insert into public.billing_webhook_events(event_id,processed_at) values(p_event,now());
 return 'applied';
end $function$
;
CREATE OR REPLACE FUNCTION public.record_billing_acceptance(p_user uuid, p_attempt uuid, p_plan text, p_terms text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.billing_accounts; actual uuid;
begin
select * into a from public.billing_accounts where user_id=p_user for update;
if not found or not public.is_verified_billing_owner(p_user) or a.billing_hold or a.offered_plan is distinct from p_plan or a.subscription_status<>'none' or p_terms is null or p_terms not in ('founding-12-standard-v1','commercial-screening-v2') then raise exception 'Invalid acceptance'; end if;
if p_plan='founding' then select attempt_id into actual from public.founding_reservations where user_id=p_user and state='reserved'; elsif p_plan='standard' then select attempt_id into actual from public.standard_checkout_attempts where user_id=p_user and state='reserved'; end if;
if actual is null or actual is distinct from p_attempt then raise exception 'Attempt mismatch'; end if;
insert into public.billing_acceptances(user_id,attempt_id,plan,terms_version) values(p_user,p_attempt,p_plan,p_terms) on conflict(attempt_id) do nothing;
return exists(select 1 from public.billing_acceptances where user_id=p_user and attempt_id=p_attempt and plan=p_plan and terms_version=p_terms);
end $function$
;
select 'PASS: version-compatible function definitions installed in rollback transaction' as result;
do $$ declare u uuid; begin
for u in select user_id from public.organization_billing_owners loop
begin perform public.prepare_legal_checkout(u,'founding','commercial-screening-v2'); raise exception 'Unexpected checkout success'; exception when raise_exception then if sqlerrm <> 'Legal readiness required' then raise; end if; end;
end loop;
if (select count(*) from public.billing_acceptances)<>0 then raise exception 'Unexpected acceptance'; end if;
end $$;
select 'PASS: both mapped production owners rejected without approved DPA; no acceptance created' as result;
rollback;