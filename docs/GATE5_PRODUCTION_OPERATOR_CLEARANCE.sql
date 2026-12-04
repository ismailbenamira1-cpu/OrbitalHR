begin;
create table privacy_operations.customer_clearances (
 user_id uuid not null references auth.users(id),
 organization_id uuid not null references public.organizations(id),
 release_id text not null,
 dpa_version text not null,
 approved_at timestamptz not null default now(),
 revoked_at timestamptz,
 primary key(user_id,organization_id,release_id,dpa_version),
 check(revoked_at is null or revoked_at>=approved_at)
);
alter table privacy_operations.customer_clearances enable row level security;
revoke all on privacy_operations.customer_clearances from public,anon,authenticated,service_role;
create or replace function public.roster_commercial_authorized() returns boolean language sql stable security definer set search_path='' as $$
select coalesce(public.has_current_legal_acceptance(auth.uid()) and public.has_current_dpa_execution(auth.uid()) and exists(
select 1 from privacy_operations.customer_clearances c
join public.organization_billing_owners b on b.user_id=c.user_id and b.organization_id=c.organization_id
join public.legal_releases l on l.release_id=c.release_id and l.approved and l.effective_at<=now()
join public.legal_dpa_releases d on d.dpa_version=c.dpa_version and d.approved and d.effective_at<=now()
where c.user_id=auth.uid() and c.approved_at<=now() and c.revoked_at is null),false)
$$;
revoke all on function public.roster_commercial_authorized() from public,anon,authenticated,service_role;
grant execute on function public.roster_commercial_authorized() to authenticated;
commit;