begin;
set local lock_timeout='5s';
create policy commercial_roster_insert on public.employee_rosters as restrictive for insert to authenticated with check ((select public.roster_commercial_authorized()));
create policy commercial_roster_update on public.employee_rosters as restrictive for update to authenticated using ((select public.roster_commercial_authorized())) with check ((select public.roster_commercial_authorized()));
do $$ begin
if (select count(*) from public.employee_rosters)<>6 then raise exception 'Roster baseline changed'; end if;
if (select count(*) from public.legal_dpa_releases where approved)<>0 then raise exception 'Unexpected DPA approval'; end if;
end $$;
commit;