-- Review draft only. Do not apply to production.
-- Staging rollback probe: service_role acquired (724105,1) and had no UPDATE
-- privileges on either release table. Existing SHARE table lock failed 42501.
-- Use READ COMMITTED; checkout acquires this lock in a separate PL/pgSQL
-- statement BEFORE reading release readiness. Do not use a pre-lock snapshot.
begin;
create function public.coordinate_legal_release_write()
returns trigger language plpgsql security invoker set search_path='' as $fn$
begin
 if not pg_catalog.pg_try_advisory_xact_lock(724105,1) then
   raise exception 'Legal release coordination busy' using errcode='55P03';
 end if;
 return null;
end $fn$;
revoke all on function public.coordinate_legal_release_write() from public,anon,authenticated,service_role;
create trigger coordinate_legal_release_write
before insert or update or delete or truncate on public.legal_releases
for each statement execute function public.coordinate_legal_release_write();
create trigger coordinate_dpa_release_write
before insert or update or delete or truncate on public.legal_dpa_releases
for each statement execute function public.coordinate_legal_release_write();
commit;
-- In prepare_legal_checkout, replace SHARE table lock with:
-- if not pg_catalog.pg_try_advisory_xact_lock(724105,1) then
--   raise exception 'Legal release coordination busy' using errcode='55P03';
-- end if;
-- Acquire after canonical organization lock and before readiness reads.
-- No privilege expansion. Existing immutability triggers remain intact.
-- Before deployment: verify trigger execution permissions, lock namespace
-- uniqueness, two-session contention in both directions, rollback, and
-- absence of bypass via privileged DDL/disabled triggers. Restrict writer
-- paths; account for time-based effective_at changes and external Stripe
-- calls separately. Do not claim full closure safety from this patch.
