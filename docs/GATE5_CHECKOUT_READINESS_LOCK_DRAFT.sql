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
