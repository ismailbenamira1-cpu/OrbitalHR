begin;
create table public.founding_schedule_bindings (
 attempt_id uuid primary key,
 user_id uuid not null references auth.users(id),
 customer_id text not null check(customer_id ~ '^cus_[A-Za-z0-9]+$'),
 setup_session_id text not null unique check(setup_session_id ~ '^cs_test_[A-Za-z0-9]+$'),
 setup_intent_id text not null unique check(setup_intent_id ~ '^seti_[A-Za-z0-9]+$'),
 payment_method_id text not null check(payment_method_id ~ '^pm_[A-Za-z0-9]+$'),
 schedule_id text unique check(schedule_id ~ '^sub_sched_[A-Za-z0-9]+$'),
 subscription_id text unique check(subscription_id ~ '^sub_[A-Za-z0-9]+$'),
 expected_start timestamptz not null,
 expected_end timestamptz not null check(expected_end>expected_start),
 check((schedule_id is null)=(subscription_id is null))
);
alter table public.founding_schedule_bindings enable row level security;
revoke all on public.founding_schedule_bindings from public,anon,authenticated,service_role;
alter table public.founding_schedule_bindings add unique(user_id), add unique(customer_id);
create function public.bind_founding_schedule_test(p_attempt uuid,p_schedule text,p_subscription text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update public.founding_schedule_bindings b set schedule_id=p_schedule,subscription_id=p_subscription
 where b.attempt_id=p_attempt and p_schedule is not null and p_subscription is not null
 and (b.schedule_id is null or (b.schedule_id=p_schedule and b.subscription_id=p_subscription))
 and exists(select 1 from public.founding_reservations r where r.attempt_id=b.attempt_id and r.user_id=b.user_id and r.bound_customer_id=b.customer_id and r.state='reserved' and r.stripe_session_id is null);
 return found;
end $$;
revoke all on function public.bind_founding_schedule_test(uuid,text,text) from public,anon,authenticated,service_role;
select public.bind_founding_schedule_test(gen_random_uuid(),'sub_sched_Test','sub_Test')=false as missing_attempt_denied,has_function_privilege('authenticated','public.bind_founding_schedule_test(uuid,text,text)','EXECUTE')=false as browser_denied;
rollback;