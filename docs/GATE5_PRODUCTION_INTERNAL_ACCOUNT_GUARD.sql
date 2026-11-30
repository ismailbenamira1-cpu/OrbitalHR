-- Production activation prerequisite: internal accounts cannot allocate commercial offers. Apply after onboarding and payment hardening; verify against deployed definition.
begin;
create or replace function public.allocate_billing_plan(p_user uuid) returns text language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts; n integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(8675309);
 if not public.is_verified_billing_owner(p_user) then raise exception 'Verified company billing owner required'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or a.billing_hold or a.subscription_status<>'none' or a.stripe_subscription_id is not null then raise exception 'Account not eligible'; end if;
 if exists(select 1 from public.organization_billing_owners m join public.organizations o on o.id=m.organization_id where m.user_id=p_user and o.verified_company_key like 'internal:%') then raise exception 'Internal accounts cannot purchase commercial subscriptions'; end if;
 if a.offered_plan is not null then return a.offered_plan; end if;
 select count(*) into n from public.founding_reservations where state='paid';
 if n>=10 then
 update public.billing_accounts set offered_plan='standard',reconciliation_version=reconciliation_version+1 where user_id=p_user;
 return 'standard';
 end if;
 if exists(select 1 from public.founding_reservations where user_id=p_user) or (select count(*) from public.founding_reservations)<10 then
 perform public.reserve_founding_slot(p_user);
 update public.billing_accounts set offered_plan='founding',reconciliation_version=reconciliation_version+1 where user_id=p_user;
 return 'founding';
 end if;
 return 'waitlist';
end $$;
revoke all on function public.allocate_billing_plan(uuid) from public,anon,authenticated;
grant execute on function public.allocate_billing_plan(uuid) to service_role;
commit;