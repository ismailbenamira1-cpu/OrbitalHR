begin;
set local lock_timeout='5s';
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

create function public.prepare_legal_checkout(p_user uuid,p_plan text,p_terms text)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare a jsonb; org uuid; rel text; dpa text; attempt uuid;
begin
 -- Serialize release changes during this transaction. External Stripe calls remain outside it.
 if p_terms is distinct from 'commercial-screening-v2' then raise exception 'Current commercial acceptance required'; end if;
 org:=public.lock_checkout_readiness(p_user);
 select release_id into strict rel from public.legal_releases where approved and effective_at<=now();
 select dpa_version into strict dpa from public.legal_dpa_releases where approved and effective_at<=now();
 a:=public.prepare_allocated_attempt(p_user);
 if a->>'plan'='waitlist' then return a; end if;
 if a->>'plan' is distinct from p_plan or a->>'state' is distinct from 'reserved' then raise exception 'Attempt mismatch'; end if;
 attempt:=(a->>'attempt_id')::uuid;
 if public.record_billing_acceptance(p_user,attempt,p_plan,p_terms) is distinct from true then raise exception 'Commercial acceptance required'; end if;
 insert into public.checkout_legal_evidence(attempt_id,user_id,organization_id,release_id,dpa_version) values(attempt,p_user,org,rel,dpa) on conflict(attempt_id) do nothing;
 if not exists(select 1 from public.checkout_legal_evidence e where e.attempt_id=attempt and e.user_id=p_user and e.organization_id=org and e.release_id=rel and e.dpa_version=dpa) then raise exception 'Existing attempt requires legal reconciliation'; end if;
 return a;
end $fn$;
revoke all on function public.prepare_legal_checkout(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.prepare_legal_checkout(uuid,text,text) to service_role;
-- Before applying: verify lock privileges, closure race, DPA artifact model, and
-- payment reconciliation. Existing checkout attempts must not be silently rebound.


do $$ begin
if has_function_privilege('authenticated','public.prepare_legal_checkout(uuid,text,text)','EXECUTE') or has_function_privilege('anon','public.prepare_legal_checkout(uuid,text,text)','EXECUTE') then raise exception 'Unexpected checkout access'; end if;
begin perform public.prepare_legal_checkout(null,'founding','commercial-screening-v2'); raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm <> 'Legal readiness required' then raise; end if; end;
end $$;
commit;