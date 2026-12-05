-- Dormant interface: no execution grants until dedicated runtime credentials and least-privilege ownership are verified.
begin;
create function billing_schedule_private.load_webhook_binding(p_subscription text)
returns table(attempt_id uuid,user_id uuid,customer_id text,subscription_id text,schedule_id text,price_id text,start_epoch bigint,end_epoch bigint,version bigint)
language sql stable security invoker set search_path='' as $$
select b.attempt_id,b.user_id,b.customer_id,b.subscription_id,b.schedule_id,b.price_id,extract(epoch from b.expected_start)::bigint,extract(epoch from b.expected_end)::bigint,a.reconciliation_version
from public.founding_schedule_bindings b join public.billing_accounts a on a.user_id=b.user_id
join public.founding_reservations r on r.attempt_id=b.attempt_id and r.user_id=b.user_id
where b.subscription_id=p_subscription and p_subscription ~ '^sub_[A-Za-z0-9]+$'
and b.schedule_id is not null and r.checkout_path='schedule' and r.state in ('reserved','paid')
and a.billing_hold=false and a.offered_plan='founding' and a.stripe_customer_id=b.customer_id
and (a.stripe_subscription_id is null or a.stripe_subscription_id=b.subscription_id)
and not exists(select 1 from public.manual_account_closures c where c.user_id=b.user_id)
$$;
revoke all on function billing_schedule_private.load_webhook_binding(text) from public,anon,authenticated,service_role,orbital_schedule_caller,orbital_schedule_executor,orbital_webhook_caller;
commit;
