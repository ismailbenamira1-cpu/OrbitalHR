-- Staging restricted setup runtime. No API roles gain access to this function.
create function billing_schedule_private.caller_load_schedule_initialization(p_attempt uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
 u uuid := auth.uid();
 org uuid;
 account public.billing_accounts;
 attempt public.founding_reservations;
begin
 if u is null or p_attempt is null then raise exception 'Unauthorized'; end if;
 if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
  raise exception 'Read committed required';
 end if;
 if not pg_catalog.pg_try_advisory_xact_lock(724107, pg_catalog.hashtext(u::text)) then
  raise exception 'Closure coordination busy' using errcode = '55P03';
 end if;
 org := public.lock_checkout_readiness(u);
 if not exists (
  select 1 from public.checkout_legal_evidence e
  join public.legal_releases l on l.release_id = e.release_id and l.approved and l.effective_at <= now()
  join public.legal_dpa_releases d on d.dpa_version = e.dpa_version and d.approved and d.effective_at <= now()
  where e.attempt_id = p_attempt and e.user_id = u and e.organization_id = org
 ) then
  raise exception 'Current checkout legal evidence required';
 end if;
 select * into strict account from public.billing_accounts
 where user_id = u and offered_plan = 'founding' and subscription_status = 'none'
   and stripe_subscription_id is null and not billing_hold;
 select * into strict attempt from public.founding_reservations
 where attempt_id = p_attempt and user_id = u and state = 'reserved' and stripe_session_id is null
   and (checkout_path = 'schedule' or (checkout_path is null and bound_customer_id is null and checkout_origin is null));
 if attempt.bound_customer_id is not null and attempt.bound_customer_id is distinct from account.stripe_customer_id then
  raise exception 'Customer binding mismatch';
 end if;
 if account.stripe_customer_id is null and attempt.created_at <= now() - interval '20 hours' then
  raise exception 'Existing attempt requires reconciliation';
 end if;
 return jsonb_build_object('customer_id', account.stripe_customer_id);
end;
$$;
revoke all on function billing_schedule_private.caller_load_schedule_initialization(uuid) from public, anon, authenticated, service_role;
grant execute on function billing_schedule_private.caller_load_schedule_initialization(uuid) to orbital_schedule_caller;
