-- Draft only. Do not activate real-data onboarding until approved DPA and privacy review.
-- Requires legal registers, verified company owner mapping and manual closure marker.
begin;
create table public.legal_dpa_releases (
 dpa_version text primary key,
 document_sha256 text not null check(document_sha256 ~ '^[a-f0-9]{64}$'),
 effective_at timestamptz not null,
 approved boolean not null default false
);
create unique index legal_dpa_one_approved on public.legal_dpa_releases(approved) where approved;
alter table public.legal_dpa_releases enable row level security;
revoke all on public.legal_dpa_releases from public,anon,authenticated,service_role;
grant select on public.legal_dpa_releases,public.legal_dpa_executions to service_role;
create function public.has_current_dpa_execution(p_user uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(
 select 1 from public.organization_billing_owners b
 join public.organizations o on o.id=b.organization_id
 join public.organization_memberships m on m.organization_id=o.id and m.user_id=b.user_id
 join public.legal_dpa_executions e on e.organization_id=o.id
 join public.legal_dpa_releases r on r.dpa_version=e.dpa_version and r.document_sha256=e.document_sha256
 where b.user_id=p_user and o.lifecycle_state='active' and o.verified_company_key is not null
 and m.role='owner' and m.membership_state='active'
 and r.approved and r.effective_at<=now() and e.executed_at<=now()
 and not exists(select 1 from public.manual_account_closures c where c.user_id=p_user)
 )
$$;
revoke all on function public.has_current_dpa_execution(uuid) from public,anon,authenticated,service_role;
grant execute on function public.has_current_dpa_execution(uuid) to service_role;
-- Operator must independently verify signatory authority and retain executed agreement privately.
-- No client self-attestation, no automatic DPA execution, no change to roster or AI policies.
-- Before deployment: immutable release and execution evidence, synthetic tests, and
-- fail-closed real-data onboarding integration. No approved release is seeded.
commit;
