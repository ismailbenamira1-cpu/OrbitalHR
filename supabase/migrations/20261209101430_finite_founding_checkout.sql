begin;

create table company_enrollment.founding_billing (
  attempt_id uuid primary key references public.founding_reservations(attempt_id),
  user_id uuid not null unique references company_enrollment.executions(user_id),
  consent_version text not null check (consent_version = 'commercial-founding-finite-v1'),
  accepted_at timestamptz not null default now(),
  setup_intent_id text unique check (setup_intent_id ~ '^seti_[A-Za-z0-9]+$'),
  payment_method_id text check (payment_method_id ~ '^pm_[A-Za-z0-9]+$'),
  start_at bigint,
  end_at bigint,
  schedule_id text unique check (schedule_id ~ '^sub_sched_[A-Za-z0-9]+$'),
  previous_subscription_id text unique check (previous_subscription_id ~ '^sub_[A-Za-z0-9]+$'),
  continued_at timestamptz,
  check ((continued_at is null) = (previous_subscription_id is null)),
  check ((start_at is null and end_at is null and setup_intent_id is null and payment_method_id is null and schedule_id is null)
      or (start_at is not null and end_at > start_at and setup_intent_id is not null and payment_method_id is not null))
);
alter table company_enrollment.founding_billing enable row level security;
revoke all on company_enrollment.founding_billing from public, anon, authenticated, service_role;

create function public.prepare_finite_founding_checkout(p_user uuid, p_terms text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  organization uuid;
  slot_number integer;
  reservation public.founding_reservations;
  legal_release text;
  dpa_release text;
begin
  if p_terms is distinct from 'commercial-founding-finite-v1' then
    raise exception 'Current Founding consent required';
  end if;
  organization := public.lock_checkout_readiness(p_user);
  if not pg_catalog.pg_try_advisory_xact_lock(724107, pg_catalog.hashtext(p_user::text)) then
    raise exception 'Closure coordination busy' using errcode = '55P03';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(8675309);
  select e.trial_signup_number::integer into slot_number
    from company_enrollment.executions e
    where e.user_id=p_user and e.organization_id=organization and e.trial_signup_number between 1 and 10;
  if slot_number is null or exists (select 1 from public.manual_account_closures where user_id=p_user) then
    raise exception 'A Founding trial reservation is required';
  end if;
  perform 1 from public.billing_accounts a
   where a.user_id=p_user and a.offered_plan='founding' and a.subscription_status='none'
     and a.trial_ends_at <= now() and a.stripe_subscription_id is null and not a.billing_hold
   for update;
  if not found then raise exception 'Founding Checkout is unavailable for this account'; end if;
  insert into public.founding_reservations(user_id,slot)
    values(p_user,slot_number) on conflict(user_id) do nothing;
  select * into strict reservation from public.founding_reservations where user_id=p_user for update;
  if reservation.slot <> slot_number or reservation.state <> 'reserved'
     or exists (select 1 from public.billing_acceptances where attempt_id=reservation.attempt_id)
     or (reservation.stripe_session_id is not null and not exists (
       select 1 from company_enrollment.founding_billing where attempt_id=reservation.attempt_id
     )) then raise exception 'Founding Checkout requires reconciliation'; end if;

  select release_id into strict legal_release from public.legal_releases where approved and effective_at<=now();
  select dpa_version into strict dpa_release from public.legal_dpa_releases where approved and effective_at<=now();
  insert into public.checkout_legal_evidence(attempt_id,user_id,organization_id,release_id,dpa_version)
    values(reservation.attempt_id,p_user,organization,legal_release,dpa_release) on conflict(attempt_id) do nothing;
  if not exists (select 1 from public.checkout_legal_evidence c where c.attempt_id=reservation.attempt_id
      and c.user_id=p_user and c.organization_id=organization and c.release_id=legal_release and c.dpa_version=dpa_release) then
    raise exception 'Existing attempt requires legal reconciliation';
  end if;
  insert into company_enrollment.founding_billing(attempt_id,user_id,consent_version)
    values(reservation.attempt_id,p_user,p_terms) on conflict(attempt_id) do nothing;
  return to_jsonb(reservation) || jsonb_build_object('plan','founding');
end;
$$;

create function public.finite_founding_attempt(p_session text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('attemptId', r.attempt_id, 'userId', r.user_id,
      'customerId', r.bound_customer_id, 'sessionId', r.stripe_session_id)
    from public.founding_reservations r
    join company_enrollment.founding_billing b using (attempt_id)
    where r.stripe_session_id=p_session and r.checkout_origin='https://orbitalhr.pages.dev';
$$;

create function public.claim_finite_founding_schedule(p_user uuid,p_attempt uuid,p_intent text,p_method text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  organization uuid;
  receipt company_enrollment.founding_billing;
  billing_start timestamp;
begin
  if p_intent is null or p_method is null then
    raise exception 'Setup evidence required';
  end if;
  organization := public.lock_checkout_readiness(p_user);
  if not pg_catalog.pg_try_advisory_xact_lock(724107, pg_catalog.hashtext(p_user::text)) then
    raise exception 'Closure coordination busy' using errcode = '55P03';
  end if;
  if exists (select 1 from public.manual_account_closures where user_id=p_user) then
    raise exception 'Account closed';
  end if;
  select * into strict receipt from company_enrollment.founding_billing
    where user_id=p_user and attempt_id=p_attempt for update;
  if receipt.setup_intent_id is not null then
    if receipt.setup_intent_id is distinct from p_intent or receipt.payment_method_id is distinct from p_method then
      raise exception 'Setup evidence mismatch';
    end if;
    return to_jsonb(receipt);
  end if;
  if not exists (select 1 from public.checkout_legal_evidence l
    join public.legal_releases t using(release_id)
    join public.legal_dpa_releases d using(dpa_version)
    join public.founding_reservations r using(attempt_id)
    join public.billing_accounts a on a.user_id=l.user_id
    where l.attempt_id=p_attempt and l.user_id=p_user and l.organization_id=organization
      and t.approved and d.approved and t.effective_at <= now() and d.effective_at <= now()
      and r.stripe_session_id is not null and r.bound_customer_id=a.stripe_customer_id
      and a.trial_ends_at <= now() and a.offered_plan='founding' and a.subscription_status='none'
      and not a.billing_hold and a.stripe_subscription_id is null) then
    raise exception 'Current authorization and successful setup required';
  end if;
  billing_start := date_trunc('second', (now() at time zone 'UTC') + interval '30 minutes');
  if extract(month from billing_start)=2 and extract(day from billing_start)=29 then
    billing_start := billing_start + interval '1 day';
  end if;
  update company_enrollment.founding_billing
    set setup_intent_id=p_intent, payment_method_id=p_method,
      start_at=extract(epoch from billing_start)::bigint,
      end_at=extract(epoch from billing_start + interval '1 year')::bigint
    where attempt_id=p_attempt returning * into receipt;
  return to_jsonb(receipt);
end;
$$;

create function public.bind_finite_founding_schedule(p_attempt uuid,p_schedule text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update company_enrollment.founding_billing set schedule_id=p_schedule
    where attempt_id=p_attempt and start_at is not null and p_schedule is not null
      and (schedule_id is null or schedule_id=p_schedule);
  return found;
end;
$$;

create function public.finite_founding_receipt(p_user uuid,p_attempt uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(b) from company_enrollment.founding_billing b
    where b.attempt_id=p_attempt and b.user_id=p_user and b.schedule_id is not null;
$$;

revoke all on function public.prepare_finite_founding_checkout(uuid,text),
  public.finite_founding_attempt(text),public.claim_finite_founding_schedule(uuid,uuid,text,text),
  public.bind_finite_founding_schedule(uuid,text),public.finite_founding_receipt(uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.prepare_finite_founding_checkout(uuid,text),
  public.finite_founding_attempt(text),public.claim_finite_founding_schedule(uuid,uuid,text,text),
  public.bind_finite_founding_schedule(uuid,text),public.finite_founding_receipt(uuid,uuid) to service_role;

create or replace function public.queue_founding_transition() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.price_plan='founding'
     and not exists (select 1 from company_enrollment.founding_billing where user_id=new.user_id)
     and (select count(*) from public.billing_paid_invoices where user_id=new.user_id and price_plan='founding')=12 then
    insert into public.billing_transition_tasks(user_id,subscription_id,due_at)
      select user_id,stripe_subscription_id,new.period_end from public.billing_accounts where user_id=new.user_id
      on conflict(user_id) do nothing;
  end if;
  return new;
end;
$$;

-- Production previously allowed this terms version in the RPC but not in the
-- acceptance table. Keep legacy evidence valid and permit the current version.
alter table public.billing_acceptances drop constraint billing_acceptances_terms_version_check;
alter table public.billing_acceptances add constraint billing_acceptances_terms_version_check
  check (terms_version in ('founding-12-standard-v1','commercial-screening-v2'));

create function public.finite_founding_continuation(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(b) || jsonb_build_object('subscription_id',a.stripe_subscription_id,'customer_id',a.stripe_customer_id)
  from company_enrollment.founding_billing b join public.billing_accounts a using(user_id)
  where b.user_id=p_user and b.schedule_id is not null and b.continued_at is null
    and b.end_at <= extract(epoch from now()) and a.offered_plan='founding'
    and a.subscription_status='canceled' and a.stripe_subscription_id is not null
    and a.paid_through is null and not a.billing_hold;
$$;

create or replace function public.prepare_standard_legal_checkout(p_user uuid,p_terms text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  organization uuid;
  account public.billing_accounts;
begin
  if p_terms is distinct from 'commercial-screening-v2' then
    raise exception 'Current commercial acceptance required';
  end if;
  organization := public.lock_checkout_readiness(p_user);
  if exists (select 1 from public.organizations where id=organization and verified_company_key like 'internal:%') then
    raise exception 'Internal pilot is not eligible for paid Checkout';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(724107,pg_catalog.hashtext(p_user::text)) then
    raise exception 'Closure coordination busy' using errcode='55P03';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(8675309);
  select * into account from public.billing_accounts where user_id=p_user for update;
  if not found or account.subscription_status is distinct from 'none'
     or account.billing_hold is distinct from false or account.stripe_subscription_id is not null
     or account.offered_plan='founding'
     or (exists (select 1 from public.founding_reservations where user_id=p_user)
         and not exists (select 1 from company_enrollment.founding_billing where user_id=p_user and continued_at is not null)) then
    raise exception 'Account is not eligible for Standard Checkout';
  end if;
  update public.billing_accounts set offered_plan='standard',reconciliation_version=reconciliation_version+1
   where user_id=p_user and offered_plan is null;
  return public.prepare_legal_checkout(p_user,'standard',p_terms);
end;
$$;

create function public.prepare_standard_after_founding(p_user uuid,p_terms text,p_schedule text,p_subscription text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  eligibility jsonb;
begin
  if p_terms is distinct from 'commercial-screening-v2' then raise exception 'Separate Standard consent required'; end if;
  perform public.lock_checkout_readiness(p_user);
  if not pg_catalog.pg_try_advisory_xact_lock(724107,pg_catalog.hashtext(p_user::text)) then
    raise exception 'Closure coordination busy' using errcode='55P03';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(8675309);
  perform 1 from public.billing_accounts where user_id=p_user for update;
  eligibility := public.finite_founding_continuation(p_user);
  if eligibility is null or eligibility->>'schedule_id' is distinct from p_schedule
     or eligibility->>'subscription_id' is distinct from p_subscription then
    raise exception 'Founding completion could not be verified';
  end if;
  update company_enrollment.founding_billing
    set continued_at=now(),previous_subscription_id=p_subscription where user_id=p_user;
  update public.billing_accounts
    set stripe_subscription_id=null,offered_plan='standard',subscription_status='none',
        cancel_at_period_end=false,reconciliation_version=reconciliation_version+1,updated_at=now()
    where user_id=p_user;
  return public.prepare_standard_legal_checkout(p_user,p_terms);
end;
$$;

revoke all on function public.finite_founding_continuation(uuid),
  public.prepare_standard_legal_checkout(uuid,text),public.prepare_standard_after_founding(uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.finite_founding_continuation(uuid),
  public.prepare_standard_legal_checkout(uuid,text),public.prepare_standard_after_founding(uuid,text,text,text)
  to service_role;

commit;
