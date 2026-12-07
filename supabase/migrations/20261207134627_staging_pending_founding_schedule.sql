-- Staging only. A schedule can exist before Stripe assigns a subscription.
alter table public.founding_schedule_bindings
 drop constraint founding_schedule_bindings_check1,
 add constraint founding_subscription_requires_schedule
 check (subscription_id is null or schedule_id is not null);

create or replace function public.guard_founding_schedule_evidence()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'Schedule evidence immutable'; end if;
 if (to_jsonb(new)-'schedule_id'-'subscription_id') is distinct from (to_jsonb(old)-'schedule_id'-'subscription_id')
    or (old.schedule_id is not null and new.schedule_id is distinct from old.schedule_id)
    or (old.subscription_id is not null and new.subscription_id is distinct from old.subscription_id) then
  raise exception 'Schedule evidence immutable';
 end if;
 return new;
end $$;

create function billing_schedule_private.caller_bind_pending_schedule(p_attempt uuid,p_schedule text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 u uuid := auth.uid();
 customer text;
begin
 if session_user<>'orbital_schedule_server' or u is null or p_attempt is null
    or p_schedule is null or p_schedule !~ '^sub_sched_[A-Za-z0-9]+$' then return false; end if;
 -- This also acquires the checkout and closure locks and verifies current legal evidence.
 customer := billing_schedule_private.caller_load_schedule_initialization(p_attempt)->>'customer_id';
 update public.founding_schedule_bindings b set schedule_id=p_schedule
 where b.attempt_id=p_attempt and b.user_id=u and b.customer_id=customer
   and b.subscription_id is null and (b.schedule_id is null or b.schedule_id=p_schedule)
   and exists(select 1 from billing_schedule_private.schedule_creation_claims c where c.attempt_id=b.attempt_id);
 return found;
end $$;
revoke all on function billing_schedule_private.caller_bind_pending_schedule(uuid,text) from public,anon,authenticated,service_role;
grant execute on function billing_schedule_private.caller_bind_pending_schedule(uuid,text) to orbital_schedule_caller;

create function billing_schedule_private.load_pending_webhook_binding(p_schedule text,p_customer text)
returns table(attempt_id uuid,user_id uuid,customer_id text,subscription_id text,schedule_id text,price_id text,start_epoch bigint,end_epoch bigint,version bigint)
language sql stable security invoker set search_path='' as $$
 select b.attempt_id,b.user_id,b.customer_id,b.subscription_id,b.schedule_id,b.price_id,
  extract(epoch from b.expected_start)::bigint,extract(epoch from b.expected_end)::bigint,a.reconciliation_version
 from public.founding_schedule_bindings b
 join public.billing_accounts a on a.user_id=b.user_id
 join public.founding_reservations r on r.attempt_id=b.attempt_id and r.user_id=b.user_id
 where session_user='orbital_webhook_server' and b.schedule_id=p_schedule and b.customer_id=p_customer
   and b.subscription_id is null and b.expected_start<=now()
   and r.checkout_path='schedule' and r.state='reserved' and r.bound_customer_id=p_customer and r.stripe_session_id is null
   and a.offered_plan='founding' and a.stripe_customer_id=p_customer and a.subscription_status='none'
   and a.stripe_subscription_id is null and not a.billing_hold
   and not exists(select 1 from public.manual_account_closures c where c.user_id=b.user_id)
$$;
revoke all on function billing_schedule_private.load_pending_webhook_binding(text,text) from public,anon,authenticated,service_role;
grant execute on function billing_schedule_private.load_pending_webhook_binding(text,text) to orbital_webhook_executor;

create function billing_schedule_private.reconcile_pending_schedule_payment(
 p_attempt uuid,p_user uuid,p_version bigint,p_customer text,p_subscription text,p_schedule text,
 p_invoice text,p_charge text,p_start timestamptz,p_end timestamptz
)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if session_user<>'orbital_webhook_server' or p_user is null or p_attempt is null or p_version is null
    or p_subscription is null or p_subscription !~ '^sub_[A-Za-z0-9]+$' then return false; end if;
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'Read committed required'; end if;
 if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then
  raise exception 'Closure coordination busy' using errcode='55P03';
 end if;
 begin
  update public.founding_schedule_bindings b set subscription_id=p_subscription
  where b.attempt_id=p_attempt and b.user_id=p_user and b.customer_id=p_customer and b.schedule_id=p_schedule
    and b.subscription_id is null and exists(
     select 1 from billing_schedule_private.load_pending_webhook_binding(p_schedule,p_customer) v
     where v.attempt_id=p_attempt and v.user_id=p_user and v.version=p_version
    );
  if not found or billing_schedule_private.reconcile_scheduled_payment(
    p_attempt,p_user,p_version,p_customer,p_subscription,p_schedule,p_invoice,p_charge,p_start,p_end
   ) is distinct from true then raise exception using errcode='ZX003',message='Pending schedule payment rejected'; end if;
  return true;
 exception when sqlstate 'ZX003' then return false;
 end;
end $$;
revoke all on function billing_schedule_private.reconcile_pending_schedule_payment(uuid,uuid,bigint,text,text,text,text,text,timestamptz,timestamptz) from public,anon,authenticated,service_role;
grant execute on function billing_schedule_private.reconcile_pending_schedule_payment(uuid,uuid,bigint,text,text,text,text,text,timestamptz,timestamptz) to orbital_webhook_executor;
