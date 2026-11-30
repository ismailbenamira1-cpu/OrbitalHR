-- Requires legal registers, verified_company_key and organization_billing_owners.
-- No release activation. Service role only; caller identity must be verified by server.
begin;
create function public.record_legal_acceptance(p_user uuid,p_release text,p_terms_sha text,p_privacy_sha text,p_terms boolean,p_privacy boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
declare org uuid;
begin
 if p_terms is distinct from true or p_privacy is distinct from true then return false; end if;
 select o.id into org from public.organization_billing_owners b
 join public.organizations o on o.id=b.organization_id
 join public.organization_memberships m on m.organization_id=o.id and m.user_id=b.user_id

 where b.user_id=p_user and o.lifecycle_state='active'
 and o.verified_company_key is not null and m.role='owner' and m.membership_state='active'
 and not exists(select 1 from public.manual_account_closures c where c.user_id=p_user)
;
 if org is null then return false; end if;
 perform 1 from public.legal_releases where release_id=p_release and approved and effective_at<=now()
 and terms_sha256=p_terms_sha and privacy_sha256=p_privacy_sha;
 if not found then return false; end if;
 insert into public.legal_acceptances(user_id,organization_id,release_id,terms_accepted,privacy_acknowledged)
 values(p_user,org,p_release,true,true) on conflict do nothing;
 return true;
end $$;
create function public.has_current_legal_acceptance(p_user uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.legal_acceptances a
 join public.legal_releases r on r.release_id=a.release_id
 join public.organization_billing_owners b on b.organization_id=a.organization_id and b.user_id=a.user_id
 join public.organizations o on o.id=b.organization_id
 join public.organization_memberships m on m.organization_id=o.id and m.user_id=b.user_id

 where a.user_id=p_user and r.approved and r.effective_at<=now()
 and o.lifecycle_state='active' and o.verified_company_key is not null
 and m.role='owner' and m.membership_state='active'
 and not exists(select 1 from public.manual_account_closures c where c.user_id=p_user))
$$;
revoke all on function public.record_legal_acceptance(uuid,text,text,text,boolean,boolean),public.has_current_legal_acceptance(uuid) from public,anon,authenticated,service_role;
grant execute on function public.record_legal_acceptance(uuid,text,text,text,boolean,boolean),public.has_current_legal_acceptance(uuid) to service_role;
-- Server authenticates confirmed email before calling.
grant select on public.legal_releases,public.legal_acceptances,public.manual_account_closures to service_role;
grant insert on public.legal_acceptances to service_role;
create function public.guard_legal_release_content() returns trigger language plpgsql security invoker set search_path='' as $fn$
begin
 if new.release_id is distinct from old.release_id or new.terms_sha256 is distinct from old.terms_sha256 or new.privacy_sha256 is distinct from old.privacy_sha256 or new.effective_at is distinct from old.effective_at then raise exception 'Legal release content immutable'; end if;
 return new;
end $fn$;
revoke all on function public.guard_legal_release_content() from public,anon,authenticated,service_role;
create trigger guard_legal_release_content before update on public.legal_releases for each row execute function public.guard_legal_release_content();
-- Concurrent closure/release changes and checkout binding remain to be tested.
commit;
