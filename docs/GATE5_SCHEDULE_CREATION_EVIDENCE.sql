begin;
create function billing_schedule_private.load_creation_evidence(p_user uuid,p_attempt uuid)
returns table(attempt_id uuid,user_id uuid,customer_id text,setup_session_id text,setup_intent_id text,payment_method_id text,price_id text,start_epoch bigint,end_epoch bigint)
language sql stable security definer set search_path='' as $$
select b.attempt_id,b.user_id,b.customer_id,b.setup_session_id,b.setup_intent_id,b.payment_method_id,b.price_id,extract(epoch from b.expected_start)::bigint,extract(epoch from b.expected_end)::bigint
from public.founding_schedule_bindings b
join public.founding_reservations r on r.attempt_id=b.attempt_id and r.user_id=b.user_id
join public.founding_recurring_consents c on c.attempt_id=b.attempt_id and c.user_id=b.user_id
join public.billing_accounts a on a.user_id=b.user_id
where session_user='orbital_schedule_server' and auth.uid()=p_user and b.user_id=p_user and b.attempt_id=p_attempt
and r.checkout_path='schedule' and r.state='reserved' and r.bound_customer_id=b.customer_id
and a.stripe_customer_id=b.customer_id and a.offered_plan='founding' and a.subscription_status='none' and a.stripe_subscription_id is null and not a.billing_hold
and c.price_id=b.price_id and c.consent_version=b.consent_version and c.consent_sha256=b.consent_sha256 and c.accepted_at=b.consent_at
and b.setup_session_id is not null and b.setup_intent_id is not null and b.payment_method_id is not null and b.expected_start is not null and b.expected_end is not null
and b.schedule_id is null and b.subscription_id is null
and not exists(select 1 from public.manual_account_closures x where x.user_id=p_user)
and not exists(select 1 from billing_schedule_private.schedule_creation_claims x where x.attempt_id=p_attempt)
$$;
revoke all on function billing_schedule_private.load_creation_evidence(uuid,uuid) from public,anon,authenticated,service_role,orbital_webhook_executor,orbital_closure_executor;
grant execute on function billing_schedule_private.load_creation_evidence(uuid,uuid) to orbital_schedule_caller;
commit;