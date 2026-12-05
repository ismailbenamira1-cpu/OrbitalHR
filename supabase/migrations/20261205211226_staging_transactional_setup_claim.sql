create function billing_schedule_private.caller_claim_setup_session(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r public.founding_reservations; c billing_schedule_private.setup_session_claims;
begin
 if u is null or p_attempt is null then raise exception 'Unauthorized'; end if;
 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
 if not pg_catalog.pg_try_advisory_xact_lock(724107,pg_catalog.hashtext(u::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 perform public.lock_checkout_readiness(u);
 if exists(select 1 from public.manual_account_closures where user_id=u) then raise exception 'Account closed'; end if;
 perform 1 from public.billing_accounts where user_id=u and offered_plan='founding' and subscription_status='none' and stripe_subscription_id is null and not billing_hold for update;
 if not found then raise exception 'Account not eligible'; end if;
 select * into r from public.founding_reservations where attempt_id=p_attempt and user_id=u and state='reserved' and checkout_path='schedule' and stripe_session_id is null and checkout_origin='https://gate5-restricted-db-runtime.orbitalhr.pages.dev' and bound_customer_id is not null for update;
 if not found then raise exception 'Attempt not eligible'; end if;
 if not exists(select 1 from public.billing_accounts where user_id=u and stripe_customer_id=r.bound_customer_id) or not exists(select 1 from public.founding_recurring_consents where attempt_id=p_attempt and user_id=u) then raise exception 'Consent or customer mismatch'; end if;
 insert into billing_schedule_private.setup_session_claims(attempt_id,user_id,customer_id) values(p_attempt,u,r.bound_customer_id) on conflict(attempt_id) do nothing;
 if found then return jsonb_build_object('created',true,'customer_id',r.bound_customer_id); end if;
 select * into c from billing_schedule_private.setup_session_claims where attempt_id=p_attempt and user_id=u and customer_id=r.bound_customer_id;
 if not found then raise exception 'Claim mismatch'; end if;
 return jsonb_build_object('created',false,'session_id',c.session_id);
end $$;
revoke all on function billing_schedule_private.caller_claim_setup_session(uuid) from public,anon,authenticated;
grant execute on function billing_schedule_private.caller_claim_setup_session(uuid) to orbital_schedule_caller;
revoke insert,update on billing_schedule_private.setup_session_claims from orbital_schedule_executor;