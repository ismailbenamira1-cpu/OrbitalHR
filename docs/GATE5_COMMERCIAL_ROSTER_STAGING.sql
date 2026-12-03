-- Staging only; do not apply to production without release approval.
begin;
create function public.roster_commercial_authorized() returns boolean language sql stable security definer set search_path='' as $$ select coalesce(public.has_current_legal_acceptance(auth.uid()) and public.has_current_dpa_execution(auth.uid()),false) $$;
revoke all on function public.roster_commercial_authorized() from public,anon,authenticated;
grant execute on function public.roster_commercial_authorized() to authenticated;
create policy commercial_roster_insert on public.employee_rosters as restrictive for insert to authenticated with check ((select public.roster_commercial_authorized()));
create policy commercial_roster_update on public.employee_rosters as restrictive for update to authenticated using ((select public.roster_commercial_authorized())) with check ((select public.roster_commercial_authorized()));
commit;