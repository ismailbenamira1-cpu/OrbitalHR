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
select relrowsecurity,has_table_privilege('authenticated','public.founding_schedule_bindings','SELECT') as browser_read,has_table_privilege('service_role','public.founding_schedule_bindings','INSERT') as service_insert from pg_class where oid='public.founding_schedule_bindings'::regclass;
rollback;