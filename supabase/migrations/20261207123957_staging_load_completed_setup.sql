create function billing_schedule_private.caller_load_completed_setup(p_session text, p_version text, p_price text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
 u uuid := auth.uid();
 claim billing_schedule_private.setup_session_claims;
 existing public.founding_schedule_bindings;
 customer text;
 trial_end timestamptz;
 start_at timestamptz;
begin
 if u is null or p_session is null or p_session !~ '^cs_test_[A-Za-z0-9]+$' then
  raise exception 'Invalid setup session';
 end if;
 select * into strict claim from billing_schedule_private.setup_session_claims
 where session_id = p_session and user_id = u;
 customer := billing_schedule_private.caller_load_schedule_initialization(claim.attempt_id)->>'customer_id';
 if customer is distinct from claim.customer_id then raise exception 'Customer mismatch'; end if;
 perform 1 from public.founding_reservations r
 join public.founding_recurring_consents c on c.attempt_id=r.attempt_id and c.user_id=r.user_id
 where r.attempt_id=claim.attempt_id and r.user_id=u and r.checkout_path='schedule'
   and r.bound_customer_id=customer and c.consent_version=p_version and c.price_id=p_price;
 if not found then raise exception 'Current recurring consent required'; end if;
 select * into existing from public.founding_schedule_bindings where attempt_id=claim.attempt_id and user_id=u;
 select trial_ends_at into strict trial_end from public.billing_accounts where user_id=u;
 start_at := coalesce(existing.expected_start,
   to_timestamp(ceil(extract(epoch from greatest(trial_end, now() + interval '1 hour')))));
 if start_at < trial_end then raise exception 'Schedule start precedes trial end'; end if;
 return jsonb_build_object('attempt_id',claim.attempt_id,'customer_id',customer,
   'start_epoch',extract(epoch from start_at)::bigint);
end;
$$;
revoke all on function billing_schedule_private.caller_load_completed_setup(text,text,text) from public, anon, authenticated, service_role;
grant execute on function billing_schedule_private.caller_load_completed_setup(text,text,text) to orbital_schedule_caller;
