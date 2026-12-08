-- Depends on the deployed Gate 5 ownership, commercial roster, and closure controls.
begin;

create schema orbital_employee_pilot;
revoke all on schema orbital_employee_pilot from public, anon, authenticated, service_role;
grant usage on schema orbital_employee_pilot to authenticated;

create table orbital_employee_pilot.pilot_approval (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references auth.users(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  release_id text not null references public.legal_releases(release_id) on delete restrict,
  approval_reference text not null check (btrim(approval_reference) <> ''),
  approved_at timestamptz not null default now(),
  starts_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (approved_at <= starts_at and starts_at < expires_at),
  check (expires_at <= ((starts_at at time zone 'America/Toronto') + interval '10 days') at time zone 'America/Toronto'),
  check (revoked_at is null or revoked_at >= approved_at)
);
alter table orbital_employee_pilot.pilot_approval enable row level security;
revoke all on orbital_employee_pilot.pilot_approval from public, anon, authenticated, service_role;

-- Resolve only the authenticated caller. Keep retired approvals so revoked owners
-- stay blocked even if their organization membership is removed later.
create function orbital_employee_pilot.pilot_status() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when caller.id is null then 'blocked'
    when exists (
      select 1
      from orbital_employee_pilot.pilot_approval approval
      join auth.users u on u.id = caller.id and u.email_confirmed_at is not null
      join public.organizations o on o.id = approval.organization_id
        and o.verified_company_key = 'internal:orbitalhr-employee-pilot'
        and o.lifecycle_state = 'active'
      join public.organization_billing_owners owner
        on owner.organization_id = o.id and owner.user_id = caller.id
      join public.organization_memberships member
        on member.organization_id = o.id and member.user_id = caller.id
        and member.role = 'owner' and member.membership_state = 'active'
      join public.legal_releases release on release.release_id = approval.release_id
        and release.approved and release.effective_at <= statement_timestamp()
      join public.legal_acceptances acceptance on acceptance.user_id = caller.id
        and acceptance.organization_id = o.id and acceptance.release_id = release.release_id
        and acceptance.terms_accepted and acceptance.privacy_acknowledged
        and acceptance.accepted_at <= approval.approved_at
      where approval.user_id = caller.id
        and approval.starts_at <= statement_timestamp() and approval.expires_at > statement_timestamp()
        and approval.revoked_at is null
        and (select count(*) from public.organization_memberships m where m.user_id = caller.id or m.organization_id = o.id) = 1
        and (select count(*) from public.organization_billing_owners b where b.user_id = caller.id or b.organization_id = o.id) = 1
        and not exists (select 1 from public.manual_account_closures c where c.user_id = caller.id)
    ) then 'active'
    when exists (select 1 from orbital_employee_pilot.pilot_approval a where a.user_id = caller.id)
      or exists (
        select 1 from public.organizations o
        where o.verified_company_key = 'internal:orbitalhr-employee-pilot'
          and (o.created_by = caller.id
            or exists (select 1 from public.organization_memberships m where m.organization_id = o.id and m.user_id = caller.id)
            or exists (select 1 from public.organization_billing_owners b where b.organization_id = o.id and b.user_id = caller.id))
      ) then 'blocked'
    else 'standard'
  end
  from (select auth.uid() as id) caller;
$$;
revoke all on function orbital_employee_pilot.pilot_status() from public, anon, authenticated, service_role;
grant execute on function orbital_employee_pilot.pilot_status() to authenticated;

create function public.internal_pilot_status() returns text
language sql stable security invoker set search_path = '' as $$
  select orbital_employee_pilot.pilot_status();
$$;
revoke all on function public.internal_pilot_status() from public, anon, authenticated, service_role;
grant execute on function public.internal_pilot_status() to authenticated;

-- Preserve the existing owner and closure policies. Pilot rows use the existing
-- per-owner slot allocator and uniqueness constraint, including on concurrent inserts.
create policy internal_pilot_roster_scope on public.employee_rosters
as restrictive for all to authenticated
using (
  case (select orbital_employee_pilot.pilot_status())
  when 'standard' then true
  when 'active' then (
    organization_id is null and roster_slot between 1 and 5
    and home_country = 'Canada' and host_region = 'United Kingdom'
    and employee_name ~ '^EMP-[0-9]{4,8}$'
    and role_level in ('Individual Contributor', 'Manager / Team Lead', 'Sales / Revenue', 'Executive')
    and days_used between 0 and 365
    and current_setup in ('Home Payroll', 'EOR ($599/mo)', 'Local Payroll')
    and certificate_status in ('Not filed', 'Filed', 'Issued')
    and (visa_authorized_days is null or visa_authorized_days between 1 and 365)
    and visa_extension_status = 'Not approved' and visa_extended_days is null
  )
  else false end
);
-- For an ALL policy, PostgreSQL reuses USING as WITH CHECK. External accounts
-- still need commercial authorization in the separate write policies below.
alter policy commercial_roster_insert on public.employee_rosters
with check ((select public.roster_commercial_authorized()) or (select orbital_employee_pilot.pilot_status()) = 'active');
alter policy commercial_roster_update on public.employee_rosters
using ((select public.roster_commercial_authorized()) or (select orbital_employee_pilot.pilot_status()) = 'active')
with check ((select public.roster_commercial_authorized()) or (select orbital_employee_pilot.pilot_status()) = 'active');

-- No approval is seeded. Operator provisioning and approval are separate from deployment.
commit;
