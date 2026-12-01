begin;
create function public.enforce_roster_capacity() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' then
   if new.user_id is distinct from old.user_id then raise exception 'Roster ownership cannot change'; end if;
   return new;
 end if;
 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Roster insertion requires read committed'; end if;
 perform pg_catalog.pg_advisory_xact_lock(724106,pg_catalog.hashtext(new.user_id::text));
 if (select count(*) from public.employee_rosters where user_id=new.user_id)>50 then raise exception 'Roster capacity is 50 employees' using errcode='23514'; end if;
 return new;
end $$;
revoke all on function public.enforce_roster_capacity() from public,anon,authenticated,service_role;
create trigger enforce_roster_capacity after insert or update of user_id on public.employee_rosters for each row execute function public.enforce_roster_capacity();
commit;