-- PRODUCTION REVIEW DRAFT ONLY. Do not execute before staging validation.
-- No roster entitlement policies installed in this phase.
BEGIN;
-- SOURCE: PHASE_A_ORGANIZATION_SCHEMA
-- Gate 5M PHASE A — STAGED ONLY. DO NOT RUN IN PRODUCTION BEFORE REVIEW.
-- Additive organization tenancy scaffolding; no data backfill, RLS replacement or deletion.
-- The existing employee_rosters.user_id policies remain unchanged.

CREATE TABLE IF NOT EXISTS public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 2 AND 160),
  lifecycle_state text NOT NULL DEFAULT 'active'
    CHECK (lifecycle_state IN ('active','closure_pending','closed')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closure_effective_at timestamptz,
  delete_by timestamptz,
  CONSTRAINT org_closure_deadline_guard CHECK (
    (lifecycle_state = 'active' AND closure_effective_at IS NULL AND delete_by IS NULL)
    OR
    (lifecycle_state <> 'active'
      AND closure_effective_at IS NOT NULL
      AND delete_by IS NOT NULL
      AND delete_by <= closure_effective_at + interval '30 days'
      AND delete_by >= closure_effective_at)
  )
);

CREATE TABLE IF NOT EXISTS public.organization_memberships (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','admin','member')),
  membership_state text NOT NULL DEFAULT 'active'
    CHECK (membership_state IN ('active','revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,user_id)
);
CREATE INDEX IF NOT EXISTS organization_memberships_user_idx
  ON public.organization_memberships (user_id,organization_id);

-- Add tenant ID as NULLABLE: all existing employee records remain in the user-scoped system.
ALTER TABLE public.employee_rosters
  ADD COLUMN IF NOT EXISTS organization_id uuid
    REFERENCES public.organizations(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS employee_rosters_organization_idx
  ON public.employee_rosters (organization_id);

-- Preserve existing roster CRUD permissions, but prohibit browser clients from
-- assigning tenant IDs until a verified org-level transition is launched.
CREATE OR REPLACE FUNCTION public.guard_roster_organization_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $fn$
BEGIN
  IF current_user IN ('anon','authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.organization_id IS NOT NULL THEN
        RAISE EXCEPTION 'organization assignment requires an authorized server operation'
          USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
      RAISE EXCEPTION 'organization reassignment requires an authorized server operation'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.guard_roster_organization_assignment() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_roster_organization_assignment
  ON public.employee_rosters;
CREATE TRIGGER guard_roster_organization_assignment
  BEFORE INSERT OR UPDATE ON public.employee_rosters
  FOR EACH ROW EXECUTE FUNCTION public.guard_roster_organization_assignment();

-- Closure requests are service-only placeholders; no scheduling/deletion is activated.
CREATE SCHEMA IF NOT EXISTS orbital_internal;
REVOKE ALL ON SCHEMA orbital_internal FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA orbital_internal TO service_role;
CREATE TABLE IF NOT EXISTS orbital_internal.organization_closure_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL UNIQUE
    REFERENCES public.organizations(id) ON DELETE RESTRICT,
  verified_requestor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  verified_at timestamptz NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  effective_at timestamptz NOT NULL,
  delete_by timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending','processing','complete','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  completed_at timestamptz,
  failure_code text,
  CHECK (delete_by >= effective_at AND delete_by <= effective_at + interval '30 days')
);
CREATE INDEX IF NOT EXISTS org_closure_requests_due_idx
  ON orbital_internal.organization_closure_requests (state, delete_by);

-- Defense in depth: ALL new tables start inaccessible to browser roles.
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE orbital_internal.organization_closure_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.organizations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.organization_memberships FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE orbital_internal.organization_closure_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.organizations TO service_role;
GRANT ALL ON TABLE public.organization_memberships TO service_role;
GRANT ALL ON TABLE orbital_internal.organization_closure_requests TO service_role;

-- No browser RLS policies on the new tables in Phase A, intentionally.
-- DO NOT alter existing employee_rosters policies or authenticated grants here.
-- DO NOT create orgs or memberships, backfill organization_id, or delete any rows.


-- SOURCE: BILLING_FOUNDATION_STAGING
-- STAGING ONLY: do not apply to production. No existing policies changed.

create table public.billing_accounts (
 user_id uuid primary key references auth.users(id) on delete restrict,
 trial_started_at timestamptz not null default now(),
 trial_ends_at timestamptz not null default (now() + interval '240 hours'),
 stripe_customer_id text unique,
 stripe_subscription_id text unique,
 subscription_status text not null default 'none' check (subscription_status in ('none','incomplete','incomplete_expired','trialing','active','past_due','canceled','unpaid','paused')),
 paid_through timestamptz,
 cancel_at_period_end boolean not null default false,
 updated_at timestamptz not null default now(),
 check (trial_ends_at = trial_started_at + interval '240 hours')
);
alter table public.billing_accounts enable row level security;
revoke all on public.billing_accounts from public, anon, authenticated;
grant select (user_id,trial_started_at,trial_ends_at,subscription_status,paid_through,cancel_at_period_end) on public.billing_accounts to authenticated;
grant select,insert,update,delete on public.billing_accounts to service_role;
create policy billing_read_own on public.billing_accounts for select to authenticated using ((select auth.uid()) = user_id);
create table public.billing_webhook_events (
 event_id text primary key,
 received_at timestamptz not null default now(),
 processed_at timestamptz
);
alter table public.billing_webhook_events enable row level security;
revoke all on public.billing_webhook_events from public,anon,authenticated;
grant select,insert,update,delete on public.billing_webhook_events to service_role;


-- SOURCE: PRODUCTION_COMPANY_BILLING_DRAFT
-- REVIEW DRAFT ONLY. Requires organization and billing foundation schemas.
-- One verified billing owner per company; no existing users automatically enrolled.

CREATE TABLE public.organization_billing_owners (
 organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE RESTRICT,
 user_id uuid NOT NULL UNIQUE REFERENCES public.billing_accounts(user_id) ON DELETE RESTRICT,
 verified_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (organization_id,user_id) REFERENCES public.organization_memberships(organization_id,user_id) ON DELETE RESTRICT
);
ALTER TABLE public.organization_billing_owners ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_billing_owners FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.organization_billing_owners TO service_role;
-- Stable mapping: reassignment requires a separately reviewed transfer procedure.
CREATE FUNCTION public.is_verified_billing_owner(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS (
 SELECT 1 FROM public.organization_billing_owners b
 JOIN public.organizations o ON o.id=b.organization_id
 JOIN public.organization_memberships m ON m.organization_id=b.organization_id AND m.user_id=b.user_id
 WHERE b.user_id=p_user AND o.lifecycle_state='active'
 AND m.role='owner' AND m.membership_state='active'
 )
$$;
REVOKE ALL ON FUNCTION public.is_verified_billing_owner(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.is_verified_billing_owner(uuid) TO service_role;
-- Required before activation: enforce this predicate inside allocation and binding RPCs,
-- verify company identity manually, prevent duplicate organizations, and test closure.
-- Existing user-level roster policies remain unchanged.



-- SOURCE: FOUNDING_RESERVATIONS_STAGING
-- Review draft; run only after billing foundation in isolated staging.

create table public.founding_reservations (
 slot smallint primary key check (slot between 1 and 10),
 user_id uuid not null unique references public.billing_accounts(user_id) on delete restrict,
 attempt_id uuid not null unique default gen_random_uuid(),
 created_at timestamptz not null default now(),
 stripe_session_id text unique,
 state text not null default 'reserved' check (state in ('reserved','paid'))
);
alter table public.founding_reservations enable row level security;
revoke all on public.founding_reservations from public,anon,authenticated;
grant select,insert,update,delete on public.founding_reservations to service_role;
-- Serialize reservations. No automatic release: an ambiguous Stripe response must
-- be reconciled before a slot can be reused. This favors safety over availability.
create function public.reserve_founding_slot(p_user uuid)
returns public.founding_reservations
language plpgsql security invoker set search_path = ''
as $$
declare r public.founding_reservations; s smallint;
begin
 perform pg_catalog.pg_advisory_xact_lock(8675309);
 select * into r from public.founding_reservations where user_id=p_user;
 if found then return r; end if;
 if not public.is_verified_billing_owner(p_user) then raise exception 'Verified company billing owner required'; end if;
 if not exists(select 1 from public.billing_accounts where user_id=p_user and subscription_status='none' and stripe_subscription_id is null) then
   raise exception 'Account not eligible';
 end if;
 select n into s from pg_catalog.generate_series(1,10) n where not exists(select 1 from public.founding_reservations f where f.slot=n) order by n limit 1;
 if s is null then raise exception 'No founding slots available'; end if;
 insert into public.founding_reservations(slot,user_id) values(s,p_user) returning * into r;
 return r;
end $$;
revoke all on function public.reserve_founding_slot(uuid) from public,anon,authenticated;
grant execute on function public.reserve_founding_slot(uuid) to service_role;


-- SOURCE: BILLING_TRANSACTION_STAGING
-- Isolated staging review only. Apply after foundation and reservations.

alter table public.billing_accounts add column reconciliation_version bigint not null default 0;
create table public.billing_paid_invoices (
 invoice_id text primary key,
 user_id uuid not null references public.billing_accounts(user_id) on delete restrict,
 period_end timestamptz not null,
 unique(user_id,period_end)
);
alter table public.billing_paid_invoices enable row level security;
revoke all on public.billing_paid_invoices from public,anon,authenticated;
grant select,insert,update,delete on public.billing_paid_invoices to service_role;
-- Only trusted backend after fetching and validating current Stripe state.
-- Optimistic version must be captured BEFORE fetching Stripe state.
create function public.record_verified_billing_payment(
 p_event text,p_user uuid,p_customer text,p_subscription text,p_invoice text,
 p_expected_version bigint,p_paid_through timestamptz,p_cancel boolean
) returns text language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts; n integer;
begin
 if p_event is null or p_event !~ '^evt_[A-Za-z0-9]+$' or p_invoice is null or p_invoice !~ '^in_[A-Za-z0-9]+$' or p_paid_through is null or p_paid_through <= now() or p_paid_through > now()+interval '32 days' or p_cancel is null or p_expected_version is null then raise exception 'Invalid payment'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or a.stripe_customer_id is distinct from p_customer or a.stripe_subscription_id is distinct from p_subscription or p_customer is null or p_subscription is null then raise exception 'Binding mismatch'; end if;
 if exists(select 1 from public.billing_webhook_events where event_id=p_event and processed_at is not null) then return 'duplicate'; end if;
 if a.reconciliation_version <> p_expected_version then raise exception 'Stale reconciliation'; end if;
 if not exists(select 1 from public.founding_reservations where user_id=p_user and state in ('reserved','paid') and stripe_session_id is not null) then raise exception 'Missing checkout binding'; end if;
 if exists(select 1 from public.billing_paid_invoices where invoice_id=p_invoice and (user_id<>p_user or period_end<>p_paid_through)) then raise exception 'Invoice binding mismatch'; end if;
 if exists(select 1 from public.billing_paid_invoices where invoice_id=p_invoice) then
   insert into public.billing_webhook_events(event_id,processed_at) values(p_event,now());
   return 'duplicate_invoice';
 end if;
 if a.paid_through is not null and p_paid_through <= a.paid_through then raise exception 'Non-increasing coverage'; end if;
 select count(*) into n from public.billing_paid_invoices where user_id=p_user;
 if n>=12 then raise exception 'Introductory limit reached; reconcile pricing before further billing'; end if;
 insert into public.billing_paid_invoices(invoice_id,user_id,period_end) values(p_invoice,p_user,p_paid_through);
 update public.billing_accounts set subscription_status='active',paid_through=p_paid_through,cancel_at_period_end=p_cancel,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user;
 update public.founding_reservations set state='paid' where user_id=p_user;
 insert into public.billing_webhook_events(event_id,processed_at) values(p_event,now());
 return 'applied';
end $$;
revoke all on function public.record_verified_billing_payment(text,uuid,text,text,text,bigint,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.record_verified_billing_payment(text,uuid,text,text,text,bigint,timestamptz,boolean) to service_role;


-- SOURCE: CHECKOUT_BINDING_STAGING
-- Staging only, after transaction draft. No production execution.

alter table public.founding_reservations add column checkout_origin text,
 add column bound_customer_id text;
create function public.bind_founding_attempt(p_user uuid,p_attempt uuid,p_customer text,p_origin text,p_session text default null)
returns public.founding_reservations language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts; r public.founding_reservations;
begin
 if p_customer is null or p_customer !~ '^cus_[A-Za-z0-9]+$' or p_origin is null or p_origin <> 'https://orbitalhr.pages.dev' or (p_session is not null and p_session !~ '^cs_live_[A-Za-z0-9]+$') then raise exception 'Invalid binding'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or not public.is_verified_billing_owner(p_user) or a.billing_hold or a.subscription_status<>'none' or a.stripe_subscription_id is not null or (a.stripe_customer_id is not null and a.stripe_customer_id<>p_customer) then raise exception 'Account not eligible'; end if;
 select * into r from public.founding_reservations where user_id=p_user and attempt_id=p_attempt for update;
 if not found or r.state<>'reserved' or (r.bound_customer_id is not null and r.bound_customer_id<>p_customer) or (r.checkout_origin is not null and r.checkout_origin<>p_origin) or (r.stripe_session_id is not null and r.stripe_session_id is distinct from p_session) then raise exception 'Attempt mismatch'; end if;
 if p_session is not null and (r.bound_customer_id is null or r.checkout_origin is null) then raise exception 'Persist attempt before session creation'; end if;
 update public.billing_accounts set stripe_customer_id=p_customer,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user and stripe_customer_id is null;
 update public.founding_reservations set bound_customer_id=p_customer,checkout_origin=p_origin,stripe_session_id=coalesce(p_session,stripe_session_id) where user_id=p_user returning * into r;
 return r;
end $$;
revoke all on function public.bind_founding_attempt(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.bind_founding_attempt(uuid,uuid,text,text,text) to service_role;


-- SOURCE: PLAN_ALLOCATION_STAGING

alter table public.billing_accounts add column offered_plan text check(offered_plan in ('founding','standard'));
create function public.allocate_billing_plan(p_user uuid) returns text language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts; n integer;
begin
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
end $$;
revoke all on function public.allocate_billing_plan(uuid) from public,anon,authenticated;
grant execute on function public.allocate_billing_plan(uuid) to service_role;


-- SOURCE: STANDARD_CHECKOUT_STAGING

create table public.standard_checkout_attempts (
 user_id uuid primary key references public.billing_accounts(user_id) on delete restrict,
 attempt_id uuid not null unique default gen_random_uuid(),
 created_at timestamptz not null default now(),
 bound_customer_id text,
 checkout_origin text,
 stripe_session_id text unique,
 state text not null default 'reserved' check(state in ('reserved','paid'))
);
alter table public.standard_checkout_attempts enable row level security;
revoke all on public.standard_checkout_attempts from public,anon,authenticated;
grant select,insert,update,delete on public.standard_checkout_attempts to service_role;
create function public.prepare_allocated_attempt(p_user uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare p text; r public.founding_reservations; s public.standard_checkout_attempts;
begin
 p:=public.allocate_billing_plan(p_user);
 if p='waitlist' then return jsonb_build_object('plan',p); end if;
 if p='founding' then
 select * into strict r from public.founding_reservations where user_id=p_user;
 return to_jsonb(r)||jsonb_build_object('plan',p);
 end if;
 insert into public.standard_checkout_attempts(user_id) values(p_user) on conflict(user_id) do nothing;
 select * into strict s from public.standard_checkout_attempts where user_id=p_user;
 return to_jsonb(s)||jsonb_build_object('plan',p);
end $$;
revoke all on function public.prepare_allocated_attempt(uuid) from public,anon,authenticated;
grant execute on function public.prepare_allocated_attempt(uuid) to service_role;
create function public.bind_standard_attempt(p_user uuid,p_attempt uuid,p_customer text,p_origin text,p_session text default null) returns public.standard_checkout_attempts language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts; r public.standard_checkout_attempts;
begin
 if p_customer is null or p_customer !~ '^cus_[A-Za-z0-9]+$' or p_origin is null or p_origin <> 'https://orbitalhr.pages.dev' or (p_session is not null and p_session !~ '^cs_live_[A-Za-z0-9]+$') then raise exception 'Invalid binding'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or not public.is_verified_billing_owner(p_user) or a.billing_hold or a.offered_plan is distinct from 'standard' or a.subscription_status<>'none' or a.stripe_subscription_id is not null or (a.stripe_customer_id is not null and a.stripe_customer_id<>p_customer) then raise exception 'Account not eligible'; end if;
 select * into r from public.standard_checkout_attempts where user_id=p_user and attempt_id=p_attempt for update;
 if not found or r.state<>'reserved' or (r.bound_customer_id is not null and r.bound_customer_id<>p_customer) or (r.checkout_origin is not null and r.checkout_origin<>p_origin) or (r.stripe_session_id is not null and r.stripe_session_id is distinct from p_session) then raise exception 'Attempt mismatch'; end if;
 if p_session is not null and (r.bound_customer_id is null or r.checkout_origin is null) then raise exception 'Persist attempt first'; end if;
 update public.billing_accounts set stripe_customer_id=p_customer,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user and stripe_customer_id is null;
 update public.standard_checkout_attempts set bound_customer_id=p_customer,checkout_origin=p_origin,stripe_session_id=coalesce(p_session,stripe_session_id) where user_id=p_user returning * into r;
 return r;
end $$;
revoke all on function public.bind_standard_attempt(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.bind_standard_attempt(uuid,uuid,text,text,text) to service_role;


-- SOURCE: ALLOCATED_PAYMENT_STAGING

alter table public.billing_paid_invoices add column price_plan text not null default 'founding' check(price_plan in ('founding','standard'));
create function public.apply_allocated_payment(p_event text,p_user uuid,p_customer text,p_subscription text,p_session text,p_invoice text,p_version bigint,p_plan text,p_paid_through timestamptz,p_cancel boolean) returns text language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts; n integer; bound_session text;
begin
 if p_event is null or p_event !~ '^evt_[A-Za-z0-9]+$' or p_invoice is null or p_invoice !~ '^in_[A-Za-z0-9]+$' or p_subscription is null or p_subscription !~ '^sub_[A-Za-z0-9]+$' or p_session is null or p_session !~ '^cs_live_[A-Za-z0-9]+$' or p_customer is null or p_customer !~ '^cus_[A-Za-z0-9]+$' or p_plan is null or p_plan not in ('founding','standard') or p_paid_through is null or p_paid_through<=now() or p_paid_through>now()+interval '32 days' or p_cancel is null or p_version is null then raise exception 'Invalid payment'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or a.stripe_customer_id is distinct from p_customer or a.offered_plan is null or (a.stripe_subscription_id is not null and a.stripe_subscription_id<>p_subscription) then raise exception 'Binding mismatch'; end if;
 if a.offered_plan='founding' then select stripe_session_id into bound_session from public.founding_reservations where user_id=p_user and bound_customer_id=p_customer;
 else select stripe_session_id into bound_session from public.standard_checkout_attempts where user_id=p_user and bound_customer_id=p_customer; end if;
 if bound_session is distinct from p_session then raise exception 'Checkout mismatch'; end if;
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
end $$;
revoke all on function public.apply_allocated_payment(text,uuid,text,text,text,text,bigint,text,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.apply_allocated_payment(text,uuid,text,text,text,text,bigint,text,timestamptz,boolean) to service_role;
drop function public.record_verified_billing_payment(text,uuid,text,text,text,bigint,timestamptz,boolean);


-- SOURCE: LIFECYCLE_STAGING

create function public.suspend_billing_access(p_user uuid,p_subscription text,p_version bigint,p_status text) returns text language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts;
begin
 if p_status is null or p_status not in ('past_due','unpaid','canceled','paused') or p_subscription is null or p_version is null then raise exception 'Invalid suspension'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or a.stripe_subscription_id is distinct from p_subscription or a.reconciliation_version<>p_version then raise exception 'Stale or mismatched subscription'; end if;
 update public.billing_accounts set subscription_status=p_status,paid_through=null,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user;
 return 'suspended';
end $$;
revoke all on function public.suspend_billing_access(uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.suspend_billing_access(uuid,text,bigint,text) to service_role;


-- SOURCE: CANCELLATION_SYNC_STAGING

create or replace function public.sync_billing_cancellation(p_user uuid,p_subscription text,p_version bigint,p_cancel boolean) returns text language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts;
begin
 if p_cancel is null or p_version is null or p_subscription is null then raise exception 'Invalid cancellation'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or a.stripe_subscription_id is distinct from p_subscription or a.reconciliation_version<>p_version then raise exception 'Stale or mismatched subscription'; end if;
 if a.cancel_at_period_end is not distinct from p_cancel then return 'unchanged'; end if;
 update public.billing_accounts set cancel_at_period_end=p_cancel,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user;
 return 'updated';
end $$;
revoke all on function public.sync_billing_cancellation(uuid,text,bigint,boolean) from public,anon,authenticated;
grant execute on function public.sync_billing_cancellation(uuid,text,bigint,boolean) to service_role;


-- SOURCE: CONSENT_HOLD_STAGING

alter table public.billing_accounts add column billing_hold boolean not null default false;
grant select(billing_hold) on public.billing_accounts to authenticated;
create table public.billing_acceptances(user_id uuid not null references public.billing_accounts(user_id) on delete restrict,attempt_id uuid primary key,plan text not null check(plan in ('founding','standard')),terms_version text not null check(terms_version='founding-12-standard-v1'),accepted_at timestamptz not null default now());
alter table public.billing_acceptances enable row level security;
revoke all on public.billing_acceptances from public,anon,authenticated;
grant select,insert on public.billing_acceptances to service_role;
create function public.record_billing_acceptance(p_user uuid,p_attempt uuid,p_plan text,p_terms text) returns boolean language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts; actual uuid;
begin
select * into a from public.billing_accounts where user_id=p_user for update;
if not found or not public.is_verified_billing_owner(p_user) or a.billing_hold or a.offered_plan is distinct from p_plan or a.subscription_status<>'none' or p_terms is distinct from 'founding-12-standard-v1' then raise exception 'Invalid acceptance'; end if;
if p_plan='founding' then select attempt_id into actual from public.founding_reservations where user_id=p_user and state='reserved'; elsif p_plan='standard' then select attempt_id into actual from public.standard_checkout_attempts where user_id=p_user and state='reserved'; end if;
if actual is null or actual is distinct from p_attempt then raise exception 'Attempt mismatch'; end if;
insert into public.billing_acceptances(user_id,attempt_id,plan,terms_version) values(p_user,p_attempt,p_plan,p_terms) on conflict(attempt_id) do nothing;
return exists(select 1 from public.billing_acceptances where user_id=p_user and attempt_id=p_attempt and plan=p_plan and terms_version=p_terms);
end $$;
revoke all on function public.record_billing_acceptance(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_billing_acceptance(uuid,uuid,text,text) to service_role;
create function public.hold_billing_access(p_user uuid,p_subscription text,p_version bigint) returns text language plpgsql security invoker set search_path='' as $$
begin
update public.billing_accounts set billing_hold=true,subscription_status='paused',paid_through=null,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user and stripe_subscription_id=p_subscription and reconciliation_version=p_version;
if not found then raise exception 'Stale or mismatched subscription'; end if;
return 'suspended';
end $$;
revoke all on function public.hold_billing_access(uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.hold_billing_access(uuid,text,bigint) to service_role;
create or replace function public.has_billing_entitlement() returns boolean language sql stable security invoker set search_path='' as $$
select exists(select 1 from public.billing_accounts a where a.user_id=(select auth.uid()) and not a.billing_hold and ((a.subscription_status='active' and a.paid_through>now()) or (a.subscription_status='none' and a.trial_started_at<=now() and a.trial_ends_at>now() and a.trial_ends_at-a.trial_started_at=interval '240 hours')))
$$;
create or replace function public.apply_allocated_payment(p_event text,p_user uuid,p_customer text,p_subscription text,p_session text,p_invoice text,p_version bigint,p_plan text,p_paid_through timestamptz,p_cancel boolean) returns text language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts; n integer; bound_session text;
begin
 if p_event is null or p_event !~ '^evt_[A-Za-z0-9]+$' or p_invoice is null or p_invoice !~ '^in_[A-Za-z0-9]+$' or p_subscription is null or p_subscription !~ '^sub_[A-Za-z0-9]+$' or p_session is null or p_session !~ '^cs_live_[A-Za-z0-9]+$' or p_customer is null or p_customer !~ '^cus_[A-Za-z0-9]+$' or p_plan is null or p_plan not in ('founding','standard') or p_paid_through is null or p_paid_through<=now() or p_paid_through>now()+interval '32 days' or p_cancel is null or p_version is null then raise exception 'Invalid payment'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or a.stripe_customer_id is distinct from p_customer or a.offered_plan is null or (a.stripe_subscription_id is not null and a.stripe_subscription_id<>p_subscription) then raise exception 'Binding mismatch'; end if;
 if a.billing_hold then raise exception 'Billing hold'; end if;
 if a.offered_plan='founding' then select stripe_session_id into bound_session from public.founding_reservations where user_id=p_user and bound_customer_id=p_customer;
 else select stripe_session_id into bound_session from public.standard_checkout_attempts where user_id=p_user and bound_customer_id=p_customer; end if;
 if bound_session is distinct from p_session then raise exception 'Checkout mismatch'; end if;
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
end $$;


-- SOURCE: RESERVATION_RENEWAL_STAGING

-- Only release reservations that have never reached Stripe session creation.
-- Checkout binding must occur before any session creation; lock ordering matches allocation.
create function public.release_unstarted_founding(p_user uuid,p_attempt uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts; r public.founding_reservations;
begin
perform pg_catalog.pg_advisory_xact_lock(8675309);
select * into a from public.billing_accounts where user_id=p_user for update;
if not found or a.offered_plan is distinct from 'founding' or a.subscription_status<>'none' or a.stripe_subscription_id is not null or a.stripe_customer_id is not null or a.billing_hold then return false; end if;
select * into r from public.founding_reservations where user_id=p_user and attempt_id=p_attempt for update;
if not found or r.state<>'reserved' or r.created_at>now()-interval '20 hours' or r.bound_customer_id is not null or r.checkout_origin is not null or r.stripe_session_id is not null or exists(select 1 from public.billing_acceptances where attempt_id=p_attempt) then return false; end if;
delete from public.founding_reservations where attempt_id=p_attempt;
update public.billing_accounts set offered_plan=null,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user;
return true;
end $$;
revoke all on function public.release_unstarted_founding(uuid,uuid) from public,anon,authenticated;
grant execute on function public.release_unstarted_founding(uuid,uuid) to service_role;
create table public.billing_transition_tasks(user_id uuid primary key references public.billing_accounts(user_id) on delete restrict,subscription_id text not null unique,created_at timestamptz not null default now(),due_at timestamptz not null,notice_sent_at timestamptz,completed_at timestamptz);
alter table public.billing_transition_tasks enable row level security;
revoke all on public.billing_transition_tasks from public,anon,authenticated;
grant select,insert,update on public.billing_transition_tasks to service_role;
create function public.queue_founding_transition() returns trigger language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
if new.price_plan='founding' then
select count(*) into n from public.billing_paid_invoices where user_id=new.user_id and price_plan='founding';
if n=12 then
-- Account subscription already bound by prior paid invoices.
insert into public.billing_transition_tasks(user_id,subscription_id,due_at)
select user_id,stripe_subscription_id,new.period_end from public.billing_accounts where user_id=new.user_id
on conflict(user_id) do nothing;
end if;
end if;
return new;
end $$;
revoke all on function public.queue_founding_transition() from public,anon,authenticated;
grant execute on function public.queue_founding_transition() to service_role;
create trigger queue_founding_transition after insert on public.billing_paid_invoices for each row execute function public.queue_founding_transition();


-- SOURCE: PRODUCTION_COMPANY_ELIGIBILITY_DRAFT
-- Production review draft: apply after billing and verified owner schemas, not to staging.

create or replace function public.allocate_billing_plan(p_user uuid) returns text language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts; n integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(8675309);
 if not public.is_verified_billing_owner(p_user) then raise exception 'Verified company billing owner required'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or a.billing_hold or a.subscription_status<>'none' or a.stripe_subscription_id is not null then raise exception 'Account not eligible'; end if;
 if a.offered_plan is not null then return a.offered_plan; end if;
 select count(*) into n from public.founding_reservations where state='paid';
 if n>=10 then
 update public.billing_accounts set offered_plan='standard',reconciliation_version=reconciliation_version+1 where user_id=p_user;
 return 'standard';
 end if;
 if exists(select 1 from public.founding_reservations where user_id=p_user) or (select count(*) from public.founding_reservations)<10 then
 perform public.reserve_founding_slot(p_user);
 update public.billing_accounts set offered_plan='founding',reconciliation_version=reconciliation_version+1 where user_id=p_user;
 return 'founding';
 end if;
 return 'waitlist';
end $$;
revoke all on function public.allocate_billing_plan(uuid) from public,anon,authenticated;
grant execute on function public.allocate_billing_plan(uuid) to service_role;

COMMIT;
