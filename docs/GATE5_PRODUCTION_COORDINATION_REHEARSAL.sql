begin;
CREATE OR REPLACE FUNCTION public.operator_close_roster(p_user_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
end $function$
;
CREATE OR REPLACE FUNCTION public.prepare_allocated_attempt(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare p text; r public.founding_reservations; s public.standard_checkout_attempts;
begin

 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
 if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 if exists(select 1 from public.manual_account_closures where user_id=p_user) then raise exception 'Account closed'; end if;
 p:=public.allocate_billing_plan(p_user);
 if p='waitlist' then return jsonb_build_object('plan',p); end if;
 if p='founding' then
 select * into strict r from public.founding_reservations where user_id=p_user;
 return to_jsonb(r)||jsonb_build_object('plan',p);
 end if;
 insert into public.standard_checkout_attempts(user_id) values(p_user) on conflict(user_id) do nothing;
 select * into strict s from public.standard_checkout_attempts where user_id=p_user;
 return to_jsonb(s)||jsonb_build_object('plan',p);
end $function$
;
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
if public.roster_commercial_authorized() is distinct from false then raise exception 'Anonymous subject authorized'; end if;
if has_function_privilege('anon','public.roster_commercial_authorized()','EXECUTE') then raise exception 'Anonymous grant'; end if;
if has_function_privilege('authenticated','public.operator_close_roster(uuid)','EXECUTE') then raise exception 'Closure grant'; end if;
end $$;
select 'PASS: allocation and closure definitions compile; roster authorization fails closed; grants checked' as result;
rollback;