begin;
revoke update,delete,truncate on public.legal_acceptances,public.legal_dpa_executions,public.legal_releases,public.legal_dpa_releases from public,anon,authenticated,service_role;
create function public.guard_legal_evidence_mutation() returns trigger language plpgsql security invoker set search_path='' as $fn$
begin raise exception 'Legal evidence is append-only' using errcode='42501'; end $fn$;
revoke all on function public.guard_legal_evidence_mutation() from public,anon,authenticated,service_role;
create trigger legal_acceptance_append_only before update or delete on public.legal_acceptances for each row execute function public.guard_legal_evidence_mutation();
create trigger legal_dpa_execution_append_only before update or delete on public.legal_dpa_executions for each row execute function public.guard_legal_evidence_mutation();
create trigger legal_release_no_delete before delete on public.legal_releases for each row execute function public.guard_legal_evidence_mutation();
create trigger legal_dpa_release_no_delete before delete on public.legal_dpa_releases for each row execute function public.guard_legal_evidence_mutation();
create function public.guard_dpa_release_content() returns trigger language plpgsql security invoker set search_path='' as $fn$
begin
 if new.dpa_version is distinct from old.dpa_version or new.document_sha256 is distinct from old.document_sha256 or new.effective_at is distinct from old.effective_at then raise exception 'DPA release content immutable'; end if;
 return new;
end $fn$;
revoke all on function public.guard_dpa_release_content() from public,anon,authenticated,service_role;
create trigger dpa_release_immutable before update on public.legal_dpa_releases for each row execute function public.guard_dpa_release_content();
commit;