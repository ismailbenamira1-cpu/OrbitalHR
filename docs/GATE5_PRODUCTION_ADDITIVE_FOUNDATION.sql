begin;
set local lock_timeout='5s';
create table public.checkout_legal_evidence (
 attempt_id uuid primary key,
 user_id uuid not null,
 organization_id uuid not null,
 release_id text not null,
 dpa_version text not null,
 bound_at timestamptz not null default now(),
 foreign key(user_id,organization_id,release_id) references public.legal_acceptances(user_id,organization_id,release_id) on delete restrict,
 foreign key(organization_id,dpa_version) references public.legal_dpa_executions(organization_id,dpa_version) on delete restrict
);
alter table public.checkout_legal_evidence enable row level security;
revoke all on public.checkout_legal_evidence from public,anon,authenticated,service_role;
grant select,insert on public.checkout_legal_evidence to service_role;
create trigger checkout_legal_evidence_append_only before update or delete on public.checkout_legal_evidence for each row execute function public.guard_legal_evidence_mutation();
CREATE OR REPLACE FUNCTION public.roster_commercial_authorized()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select coalesce(public.has_current_legal_acceptance(auth.uid()) and public.has_current_dpa_execution(auth.uid()),false) $function$
;
revoke all on function public.roster_commercial_authorized() from public,anon,authenticated,service_role;
grant execute on function public.roster_commercial_authorized() to authenticated;

do $$ begin
if (select count(*) from public.employee_rosters)<>6 then raise exception 'Roster baseline changed'; end if;
if has_table_privilege('authenticated','public.checkout_legal_evidence','SELECT') or has_table_privilege('anon','public.checkout_legal_evidence','INSERT') then raise exception 'Unexpected access'; end if;
if public.roster_commercial_authorized() is distinct from false then raise exception 'Unexpected authorization'; end if;
end $$;
commit;