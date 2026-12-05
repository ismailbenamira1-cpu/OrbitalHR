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
do $$
declare u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); s smallint;
begin
 select i into s from generate_series(1,10) i where not exists(select 1 from public.founding_reservations r where r.slot=i) limit 1;
 insert into auth.users(id) values(u);
 insert into public.billing_accounts(user_id,offered_plan) values(u,'founding') on conflict(user_id) do update set offered_plan='founding';
 insert into public.founding_reservations(slot,user_id,attempt_id,state,bound_customer_id,checkout_origin) values(s,u,a,'reserved','cus_SyntheticBinding','https://gate5-transactional-checkout.orbitalhr.pages.dev');
 insert into public.founding_schedule_bindings(attempt_id,user_id,customer_id,setup_session_id,setup_intent_id,payment_method_id,expected_start,expected_end) values(a,u,'cus_SyntheticBinding','cs_test_SyntheticBinding','seti_SyntheticBinding','pm_SyntheticBinding',now(),now()+interval '12 months');
 if public.bind_founding_schedule_test(a,'sub_sched_Synthetic','sub_Synthetic') is distinct from true then raise exception 'Positive failed'; end if;
 if public.bind_founding_schedule_test(a,'sub_sched_Synthetic','sub_Synthetic') is distinct from true then raise exception 'Replay failed'; end if;
 if public.bind_founding_schedule_test(a,'sub_sched_Other','sub_Other') is distinct from false then raise exception 'Conflict accepted'; end if;
 update public.founding_schedule_bindings set customer_id='cus_Wrong' where attempt_id=a;
 if public.bind_founding_schedule_test(a,'sub_sched_Synthetic','sub_Synthetic') is distinct from false then raise exception 'Wrong customer accepted'; end if;
end $$;
select 'PASS' as binding_retry_ownership;
rollback;