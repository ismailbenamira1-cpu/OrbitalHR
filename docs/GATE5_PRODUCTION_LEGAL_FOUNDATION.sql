create table public.legal_releases(release_id text primary key,terms_sha256 text not null check(terms_sha256 ~ '^[a-f0-9]{64}$'),privacy_sha256 text not null check(privacy_sha256 ~ '^[a-f0-9]{64}$'),effective_at timestamptz not null,approved boolean not null default false);
create table public.legal_dpa_releases(dpa_version text primary key,document_sha256 text not null check(document_sha256 ~ '^[a-f0-9]{64}$'),effective_at timestamptz not null,approved boolean not null default false);
create table public.legal_acceptances(user_id uuid not null references auth.users(id) on delete restrict,organization_id uuid not null references public.organizations(id) on delete restrict,release_id text not null references public.legal_releases(release_id) on delete restrict,terms_accepted boolean not null check(terms_accepted),privacy_acknowledged boolean not null check(privacy_acknowledged),accepted_at timestamptz not null default now(),primary key(user_id,organization_id,release_id));
create table public.legal_dpa_executions(organization_id uuid not null references public.organizations(id) on delete restrict,dpa_version text not null references public.legal_dpa_releases(dpa_version) on delete restrict,document_sha256 text not null check(document_sha256 ~ '^[a-f0-9]{64}$'),authorized_signatory text not null,executed_at timestamptz not null,primary key(organization_id,dpa_version));
create unique index legal_single_approved_release on public.legal_releases(approved) where approved;
create unique index legal_dpa_one_approved on public.legal_dpa_releases(approved) where approved;
alter table public.legal_releases enable row level security; revoke all on public.legal_releases from public,anon,authenticated,service_role; grant select on public.legal_releases to service_role;
alter table public.legal_dpa_releases enable row level security; revoke all on public.legal_dpa_releases from public,anon,authenticated,service_role; grant select on public.legal_dpa_releases to service_role;
alter table public.legal_acceptances enable row level security; revoke all on public.legal_acceptances from public,anon,authenticated,service_role; grant select,insert on public.legal_acceptances to service_role;
alter table public.legal_dpa_executions enable row level security; revoke all on public.legal_dpa_executions from public,anon,authenticated,service_role; grant select on public.legal_dpa_executions to service_role;
CREATE OR REPLACE FUNCTION public.coordinate_legal_release_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if not pg_catalog.pg_try_advisory_xact_lock(724105,1) then
   raise exception 'Legal release coordination busy' using errcode='55P03';
 end if;
 return null;
end $function$
;
revoke all on function public.coordinate_legal_release_write() from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.guard_dpa_release_content()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.dpa_version is distinct from old.dpa_version or new.document_sha256 is distinct from old.document_sha256 or new.effective_at is distinct from old.effective_at then raise exception 'DPA release content immutable'; end if;
 return new;
end $function$
;
revoke all on function public.guard_dpa_release_content() from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.guard_legal_evidence_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin raise exception 'Legal evidence is append-only' using errcode='42501'; end $function$
;
revoke all on function public.guard_legal_evidence_mutation() from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.guard_legal_release_content()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.release_id is distinct from old.release_id or new.terms_sha256 is distinct from old.terms_sha256 or new.privacy_sha256 is distinct from old.privacy_sha256 or new.effective_at is distinct from old.effective_at then raise exception 'Legal release content immutable'; end if;
 return new;
end $function$
;
revoke all on function public.guard_legal_release_content() from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.has_current_dpa_execution(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$
;
revoke all on function public.has_current_dpa_execution(p_user uuid) from public,anon,authenticated,service_role;
grant execute on function public.has_current_dpa_execution(p_user uuid) to service_role;
CREATE OR REPLACE FUNCTION public.has_current_legal_acceptance(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.legal_acceptances a
 join public.legal_releases r on r.release_id=a.release_id
 join public.organization_billing_owners b on b.organization_id=a.organization_id and b.user_id=a.user_id
 join public.organizations o on o.id=b.organization_id
 join public.organization_memberships m on m.organization_id=o.id and m.user_id=b.user_id

 where a.user_id=p_user and r.approved and r.effective_at<=now()
 and o.lifecycle_state='active' and o.verified_company_key is not null
 and m.role='owner' and m.membership_state='active'
 and not exists(select 1 from public.manual_account_closures c where c.user_id=p_user))
$function$
;
revoke all on function public.has_current_legal_acceptance(p_user uuid) from public,anon,authenticated,service_role;
grant execute on function public.has_current_legal_acceptance(p_user uuid) to service_role;
CREATE OR REPLACE FUNCTION public.record_legal_acceptance(p_user uuid, p_release text, p_terms_sha text, p_privacy_sha text, p_terms boolean, p_privacy boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end $function$
;
revoke all on function public.record_legal_acceptance(p_user uuid, p_release text, p_terms_sha text, p_privacy_sha text, p_terms boolean, p_privacy boolean) from public,anon,authenticated,service_role;
grant execute on function public.record_legal_acceptance(p_user uuid, p_release text, p_terms_sha text, p_privacy_sha text, p_terms boolean, p_privacy boolean) to service_role;
create trigger coordinate_release before insert or update or delete or truncate on public.legal_releases for each statement execute function public.coordinate_legal_release_write(); create trigger immutable_content before update on public.legal_releases for each row execute function public.guard_legal_release_content(); create trigger no_delete before delete on public.legal_releases for each row execute function public.guard_legal_evidence_mutation();
create trigger coordinate_release before insert or update or delete or truncate on public.legal_dpa_releases for each statement execute function public.coordinate_legal_release_write(); create trigger immutable_content before update on public.legal_dpa_releases for each row execute function public.guard_dpa_release_content(); create trigger no_delete before delete on public.legal_dpa_releases for each row execute function public.guard_legal_evidence_mutation();
create trigger append_only before update or delete on public.legal_acceptances for each row execute function public.guard_legal_evidence_mutation();
create trigger append_only before update or delete on public.legal_dpa_executions for each row execute function public.guard_legal_evidence_mutation();