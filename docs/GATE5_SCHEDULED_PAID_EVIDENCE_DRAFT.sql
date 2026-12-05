-- Dormant candidate, staging only. Evidence ledger, NOT entitlement activation.
-- No grants to application roles. Requires separate trusted reconciliation gateway.
begin;
create table billing_schedule_private.scheduled_paid_evidence (
 invoice_id text primary key check(invoice_id ~ '^in_[A-Za-z0-9]+$'),
 charge_id text not null unique check(charge_id ~ '^ch_[A-Za-z0-9]+$'),
 attempt_id uuid not null references public.founding_schedule_bindings(attempt_id),
 coverage_start timestamptz not null,
 coverage_end timestamptz not null,
 amount integer not null check(amount=9900),
 currency text not null check(currency='cad'),
 recorded_at timestamptz not null default now(),
 check(coverage_end-coverage_start between interval '27 days' and interval '32 days'),
 unique(attempt_id,coverage_start),
 unique(attempt_id,coverage_end)
);
alter table billing_schedule_private.scheduled_paid_evidence enable row level security;
revoke all on billing_schedule_private.scheduled_paid_evidence from public,anon,authenticated,service_role,orbital_schedule_caller,orbital_schedule_executor;
-- Serialize on the binding before checking overlap; only owner may invoke.
create function billing_schedule_private.record_scheduled_paid_evidence(
 p_attempt uuid,p_user uuid,p_customer text,p_subscription text,p_schedule text,
 p_invoice text,p_charge text,p_start timestamptz,p_end timestamptz
) returns boolean language plpgsql security invoker set search_path='' as $$
declare b public.founding_schedule_bindings%rowtype;
begin
 select * into b from public.founding_schedule_bindings where attempt_id=p_attempt for update;
 if not found or b.user_id is distinct from p_user or b.customer_id is distinct from p_customer
 or b.subscription_id is distinct from p_subscription or b.schedule_id is distinct from p_schedule
 or p_subscription is null or p_schedule is null or p_start is null or p_end is null
 or p_start<b.expected_start or p_end>b.expected_end or p_start>now()
 or p_end-p_start not between interval '27 days' and interval '32 days' then return false; end if;
 if exists(select 1 from billing_schedule_private.scheduled_paid_evidence e where e.invoice_id=p_invoice and e.charge_id=p_charge and e.attempt_id=p_attempt and e.coverage_start=p_start and e.coverage_end=p_end) then return true; end if;
 if exists(select 1 from billing_schedule_private.scheduled_paid_evidence e where e.attempt_id=p_attempt and e.coverage_start<p_end and e.coverage_end>p_start) then return false; end if;
 if (select count(*) from billing_schedule_private.scheduled_paid_evidence e where e.attempt_id=p_attempt)>=12 then return false; end if;
 insert into billing_schedule_private.scheduled_paid_evidence(invoice_id,charge_id,attempt_id,coverage_start,coverage_end,amount,currency)
 values(p_invoice,p_charge,p_attempt,p_start,p_end,9900,'cad') on conflict do nothing;
 return found;
end $$;
revoke all on function billing_schedule_private.record_scheduled_paid_evidence(uuid,uuid,text,text,text,text,text,timestamptz,timestamptz) from public,anon,authenticated,service_role,orbital_schedule_caller,orbital_schedule_executor;
commit;
