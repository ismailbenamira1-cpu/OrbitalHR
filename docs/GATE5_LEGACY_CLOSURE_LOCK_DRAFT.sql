-- Review only: mapped single-owner closure lock; mapping mutations and concurrent tests pending.
begin;
create or replace function public.operator_close_roster(p_user_id uuid)
returns integer language plpgsql security invoker set search_path='' as $fn$
declare n integer; org uuid;
begin
 if p_user_id is null or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'Unknown closure subject'; end if;
 perform pg_catalog.set_config('lock_timeout','5s',true);
 select organization_id into org from public.organization_billing_owners where user_id=p_user_id;
 if org is not null then
   perform 1 from public.organizations where id=org for update;
   if not found or not exists(select 1 from public.organization_billing_owners where user_id=p_user_id and organization_id=org) then raise exception 'Closure mapping changed'; end if;
 end if;
 lock table public.employee_rosters in share row exclusive mode;
 insert into public.manual_account_closures(user_id) values(p_user_id) on conflict(user_id) do nothing;
 delete from public.employee_rosters where user_id=p_user_id;
 get diagnostics n=row_count;
 update public.manual_account_closures set erased_at=coalesce(erased_at,now()) where user_id=p_user_id;
 return n;
end $fn$;
revoke all on function public.operator_close_roster(uuid) from public,anon,authenticated,service_role;
commit;