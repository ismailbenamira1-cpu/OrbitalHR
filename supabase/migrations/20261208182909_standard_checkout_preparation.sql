-- Select Standard before allocation, then reuse the existing transactional
-- legal evidence and attempt creation. Existing Founding offers are preserved.
begin;

create function public.prepare_standard_legal_checkout(p_user uuid, p_terms text)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  organization uuid;
  account public.billing_accounts;
begin
  if p_terms is distinct from 'commercial-screening-v2' then
    raise exception 'Current commercial acceptance required';
  end if;
  organization := public.lock_checkout_readiness(p_user);
  if exists (
    select 1 from public.organizations
    where id = organization and verified_company_key like 'internal:%'
  ) then
    raise exception 'Internal pilot is not eligible for paid Checkout';
  end if;

  if not pg_catalog.pg_try_advisory_xact_lock(724107, pg_catalog.hashtext(p_user::text)) then
    raise exception 'Closure coordination busy' using errcode = '55P03';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(8675309);
  select * into account from public.billing_accounts where user_id = p_user for update;
  if not found or account.subscription_status is distinct from 'none'
     or account.billing_hold is distinct from false or account.stripe_subscription_id is not null
     or account.offered_plan = 'founding'
     or exists (select 1 from public.founding_reservations where user_id = p_user) then
    raise exception 'Account is not eligible for Standard Checkout';
  end if;

  update public.billing_accounts
     set offered_plan = 'standard', reconciliation_version = reconciliation_version + 1
   where user_id = p_user and offered_plan is null;
  return public.prepare_legal_checkout(p_user, 'standard', p_terms);
end;
$$;

revoke all on function public.prepare_standard_legal_checkout(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.prepare_standard_legal_checkout(uuid,text) to service_role;
commit;
