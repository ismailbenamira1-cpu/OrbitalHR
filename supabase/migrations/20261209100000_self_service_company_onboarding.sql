begin;

create schema company_enrollment;
revoke all on schema company_enrollment from public, anon, authenticated, service_role;
grant usage on schema company_enrollment to service_role;

-- Register only complete, approved online-signature packages. No release is seeded.
create table company_enrollment.signature_releases (
  release_id text not null references public.legal_releases(release_id),
  dpa_version text not null references public.legal_dpa_releases(dpa_version),
  schedule_sha256 text not null check (schedule_sha256 ~ '^[a-f0-9]{64}$'),
  enabled_at timestamptz not null,
  disabled_at timestamptz,
  primary key (release_id, dpa_version, schedule_sha256)
);
alter table company_enrollment.signature_releases enable row level security;

create table company_enrollment.executions (
  user_id uuid primary key references auth.users(id),
  organization_id uuid not null unique references public.organizations(id),
  verified_email text not null,
  email_domain text not null unique,
  trial_signup_number bigint not null unique check (trial_signup_number > 0),
  identity jsonb not null,
  agreement jsonb not null,
  signed_at timestamptz not null
);
alter table company_enrollment.executions enable row level security;
revoke all on all tables in schema company_enrollment from public, anon, authenticated, service_role;

create function company_enrollment.complete(p_user uuid, p_identity jsonb, p_agreement jsonb)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  work_email text;
  work_domain text;
  company_name text := p_identity->>'companyName';
  company_address text := p_identity->>'companyAddress';
  signatory text := p_identity->>'signatory';
  signatory_role text := p_identity->>'signatoryRole';
  release_id text := p_agreement->>'releaseId';
  dpa_version text := p_agreement->>'dpaVersion';
  organization uuid;
  signup_number bigint;
  launch_plan text;
  prior company_enrollment.executions;
  signed_at timestamptz := now();
begin
  if not coalesce(
    jsonb_typeof(p_identity) = 'object'
    and char_length(p_identity::text) <= 2048
    and char_length(trim(company_name)) between 2 and 160
    and char_length(trim(company_address)) between 8 and 300
    and char_length(trim(signatory)) between 2 and 120
    and char_length(trim(signatory_role)) between 2 and 120
    and jsonb_typeof(p_agreement) = 'object'
    and char_length(p_agreement::text) <= 2048
    and p_agreement @> '{"termsAccepted":true,"privacyAcknowledged":true,"dpaSigned":true,"authorizedToBind":true,"workerNoticesConfirmed":true}'::jsonb,
    false
  ) then return 'invalid'; end if;

  -- Coordinate with release changes, closure and existing company provisioning.
  if not pg_catalog.pg_try_advisory_xact_lock(724105,1)
     or not pg_catalog.pg_try_advisory_xact_lock(724107,pg_catalog.hashtext(p_user::text)) then
    raise exception 'Enrollment coordination busy' using errcode = '55P03';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(8675309);

  select lower(email) into work_email from auth.users
   where id = p_user and email_confirmed_at is not null for update;
  if work_email is null or exists (select 1 from public.manual_account_closures c where c.user_id = p_user) then
    return 'ineligible';
  end if;
  work_domain := split_part(work_email,'@',2);
  if work_domain !~ '^[a-z0-9]([a-z0-9.-]{1,137})\.[a-z]{2,24}$'
     or char_length(work_domain) > 140
     or work_domain in ('gmail.com','googlemail.com','outlook.com','hotmail.com','live.com','msn.com','yahoo.com','yahoo.ca','icloud.com','me.com','aol.com','proton.me','protonmail.com','pm.me','gmx.com','mail.com','fastmail.com','hey.com','example.com','example.org','example.net') then
    return 'work_email_required';
  end if;

  if not exists (
    select 1 from company_enrollment.signature_releases r
    join public.legal_releases l on l.release_id = r.release_id
    join public.legal_dpa_releases d on d.dpa_version = r.dpa_version
    where r.release_id = p_agreement->>'releaseId' and r.dpa_version = p_agreement->>'dpaVersion'
      and r.schedule_sha256 = p_agreement->>'scheduleSha'
      and r.enabled_at <= signed_at and r.disabled_at is null
      and l.approved and l.effective_at <= signed_at and l.terms_sha256 = p_agreement->>'termsSha'
      and l.privacy_sha256 = p_agreement->>'privacySha'
      and d.approved and d.effective_at <= signed_at and d.document_sha256 = p_agreement->>'dpaSha'
    for share of r
  ) then return 'release_unavailable'; end if;

  select * into prior from company_enrollment.executions e where e.user_id = p_user;
  if found then
    if prior.verified_email = work_email and prior.identity = p_identity and prior.agreement = p_agreement
       and public.has_current_legal_acceptance(p_user) and public.has_current_dpa_execution(p_user)
       and public.has_operator_clearance(p_user) then return 'complete'; end if;
    return 'account_unavailable';
  end if;
  if exists (select 1 from company_enrollment.executions e where e.email_domain = work_domain)
     or exists (
       select 1 from public.organization_billing_owners b join auth.users u on u.id = b.user_id
       where u.id <> p_user and split_part(lower(u.email),'@',2) = work_domain
     ) then return 'account_unavailable'; end if;

  -- A previously verified external owner may sign for their own company only.
  select b.organization_id into organization from public.organization_billing_owners b
    join public.organizations o on o.id=b.organization_id
    where b.user_id=p_user and o.lifecycle_state='active'
      and o.verified_company_key not like 'internal:%'
      and lower(trim(o.display_name)) = lower(trim(company_name))
    for update of o nowait;
  if organization is null then
    if exists (select 1 from public.organization_memberships m where m.user_id = p_user)
       or exists (select 1 from public.organization_billing_owners b where b.user_id = p_user)
       or exists (select 1 from public.billing_accounts a where a.user_id = p_user) then
      return 'account_unavailable';
    end if;
    organization := public.onboard_verified_company(p_user, company_name, 'selfserve:' || work_domain);
  elsif not public.is_verified_billing_owner(p_user)
     or (select count(*) from public.organization_memberships m where m.user_id=p_user or m.organization_id=organization) <> 1
     or (select count(*) from public.organization_billing_owners b where b.user_id=p_user or b.organization_id=organization) <> 1
     or exists (select 1 from public.legal_dpa_executions e where e.organization_id=organization)
     or exists (select 1 from privacy_operations.customer_clearances c where c.user_id=p_user or c.organization_id=organization) then
    return 'account_unavailable';
  end if;
  -- The allocator lock above makes the first ten committed eligible trial signups
  -- deterministic. Retries and failed signatures do not use a place.
  select coalesce(max(trial_signup_number),0) + 1 into signup_number from company_enrollment.executions;
  launch_plan := case when signup_number <= 10 then 'founding' else 'standard' end;
  update public.billing_accounts a set offered_plan = launch_plan,
      reconciliation_version = a.reconciliation_version + 1
    where a.user_id = p_user and a.subscription_status = 'none'
      and a.trial_started_at <= signed_at and a.trial_ends_at > signed_at
      and a.trial_ends_at - a.trial_started_at = interval '240 hours'
      and a.stripe_customer_id is null and a.stripe_subscription_id is null
      and a.billing_hold is false and (a.offered_plan is null or a.offered_plan = launch_plan)
      and not exists (select 1 from public.founding_reservations f where f.user_id=p_user)
      and not exists (select 1 from public.standard_checkout_attempts t where t.user_id=p_user);
  if not found then raise exception 'Existing billing history must be preserved'; end if;

  if public.record_legal_acceptance(p_user, release_id, p_agreement->>'termsSha', p_agreement->>'privacySha', true, true) is distinct from true then
    raise exception 'Terms record could not be saved';
  end if;
  insert into public.legal_dpa_executions (organization_id,dpa_version,document_sha256,authorized_signatory,executed_at)
    values (organization,dpa_version,p_agreement->>'dpaSha',signatory,signed_at);
  insert into company_enrollment.executions (user_id,organization_id,verified_email,email_domain,trial_signup_number,identity,agreement,signed_at)
    values (p_user,organization,work_email,work_domain,signup_number,p_identity,p_agreement,signed_at);
  insert into privacy_operations.customer_clearances (user_id,organization_id,release_id,dpa_version,approved_at)
    values (p_user,organization,release_id,dpa_version,signed_at);

  if public.has_operator_clearance(p_user) is distinct from true then
    raise exception 'Company clearance could not be saved';
  end if;
  return 'complete';
end;
$$;
revoke all on function company_enrollment.complete(uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function company_enrollment.complete(uuid,jsonb,jsonb) to service_role;

create function public.complete_company_enrollment(p_user uuid,p_identity jsonb,p_agreement jsonb)
returns text language sql security invoker set search_path = '' as $$
  select company_enrollment.complete(p_user,p_identity,p_agreement)
$$;
revoke all on function public.complete_company_enrollment(uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.complete_company_enrollment(uuid,jsonb,jsonb) to service_role;

create function company_enrollment.can_start(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from company_enrollment.executions e where e.user_id=p_user)
    and (
      exists (
        select 1 from public.organization_billing_owners b
        join public.organizations o on o.id=b.organization_id
        where b.user_id=p_user and o.lifecycle_state='active' and o.verified_company_key not like 'internal:%'
          and public.is_verified_billing_owner(p_user)
          and not exists (select 1 from public.legal_dpa_executions e where e.organization_id=o.id)
          and not exists (select 1 from privacy_operations.customer_clearances c where c.user_id=p_user or c.organization_id=o.id)
      )
      or (
        not exists (select 1 from public.organization_billing_owners b where b.user_id=p_user)
        and not exists (select 1 from public.organization_memberships m where m.user_id=p_user)
        and not exists (select 1 from public.billing_accounts a where a.user_id=p_user)
      )
    )
$$;
revoke all on function company_enrollment.can_start(uuid) from public,anon,authenticated,service_role;
grant execute on function company_enrollment.can_start(uuid) to service_role;

create function public.can_start_company_enrollment(p_user uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select company_enrollment.can_start(p_user)
$$;
revoke all on function public.can_start_company_enrollment(uuid) from public,anon,authenticated,service_role;
grant execute on function public.can_start_company_enrollment(uuid) to service_role;

create function company_enrollment.receipt(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('signedAt',e.signed_at,'companyName',e.identity->>'companyName',
    'releaseId',e.agreement->>'releaseId','dpaVersion',e.agreement->>'dpaVersion',
    'launchPlan',case when e.trial_signup_number <= 10 then 'founding' else 'standard' end)
  from company_enrollment.executions e
  where e.user_id = p_user
$$;
revoke all on function company_enrollment.receipt(uuid) from public,anon,authenticated,service_role;
grant execute on function company_enrollment.receipt(uuid) to service_role;

create function public.get_company_enrollment_receipt(p_user uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select company_enrollment.receipt(p_user)
$$;
revoke all on function public.get_company_enrollment_receipt(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_company_enrollment_receipt(uuid) to service_role;

-- Gate paid features only for the new cohort. Reading, exporting and deletion
-- remain available through the existing owner and closure controls.
grant usage on schema company_enrollment to authenticated;
create function company_enrollment.has_service_access()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    not exists (select 1 from company_enrollment.executions e where e.user_id = auth.uid())
    or coalesce(public.has_billing_entitlement(), false)
  )
$$;
revoke all on function company_enrollment.has_service_access() from public,anon,authenticated,service_role;
grant execute on function company_enrollment.has_service_access() to authenticated;
create function public.has_company_service_access()
returns boolean language sql stable security invoker set search_path = '' as $$
  select company_enrollment.has_service_access()
$$;
revoke all on function public.has_company_service_access() from public,anon,authenticated,service_role;
grant execute on function public.has_company_service_access() to authenticated;
create policy enrolled_company_trial_insert on public.employee_rosters as restrictive for insert to authenticated
  with check ((select company_enrollment.has_service_access()));
create policy enrolled_company_trial_update on public.employee_rosters as restrictive for update to authenticated
  using ((select company_enrollment.has_service_access()))
  with check ((select company_enrollment.has_service_access()));

commit;
