begin;
create or replace function public.has_operator_clearance(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from privacy_operations.customer_clearances c
join public.organization_billing_owners b on b.user_id=c.user_id and b.organization_id=c.organization_id
join public.legal_releases l on l.release_id=c.release_id and l.approved and l.effective_at<=now()
join public.legal_dpa_releases d on d.dpa_version=c.dpa_version and d.approved and d.effective_at<=now()
where c.user_id=p_user and c.approved_at<=now() and c.revoked_at is null)
$$;
revoke all on function public.has_operator_clearance(uuid) from public,anon,authenticated,service_role;
grant execute on function public.has_operator_clearance(uuid) to service_role;
create or replace function public.roster_commercial_authorized() returns boolean language sql stable security definer set search_path='' as $$
select coalesce(public.has_current_legal_acceptance(auth.uid()) and public.has_current_dpa_execution(auth.uid()) and public.has_operator_clearance(auth.uid()),false)
$$;
commit;