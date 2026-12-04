begin;
create or replace function public.has_operator_clearance(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from privacy_operations.customer_clearances c
join public.organization_billing_owners b on b.user_id=c.user_id and b.organization_id=c.organization_id
join public.legal_releases l on l.release_id=c.release_id and l.approved and l.effective_at<=now()
join public.legal_dpa_releases d on d.dpa_version=c.dpa_version and d.approved and d.effective_at<=now()
join public.legal_acceptances a on a.user_id=c.user_id and a.organization_id=c.organization_id and a.release_id=c.release_id and a.terms_accepted and a.privacy_acknowledged and a.accepted_at<=c.approved_at
join public.legal_dpa_executions e on e.organization_id=c.organization_id and e.dpa_version=c.dpa_version and e.document_sha256=d.document_sha256 and e.executed_at<=c.approved_at
where c.user_id=p_user and c.approved_at<=now() and c.revoked_at is null)
$$;
revoke all on function public.has_operator_clearance(uuid) from public,anon,authenticated,service_role;
grant execute on function public.has_operator_clearance(uuid) to service_role;
commit;