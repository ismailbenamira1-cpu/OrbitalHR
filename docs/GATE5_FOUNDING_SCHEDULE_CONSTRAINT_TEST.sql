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
do $$
declare u uuid; a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
begin
 select id into u from auth.users limit 1;
 if u is null then raise exception 'No fixture owner'; end if;
 insert into public.founding_schedule_bindings(attempt_id,user_id,customer_id,setup_session_id,setup_intent_id,payment_method_id,expected_start,expected_end) values(a,u,'cus_Fixture','cs_test_Fixture','seti_Fixture','pm_Fixture',now(),now()+interval '12 months');
 begin
 insert into public.founding_schedule_bindings select b,user_id,customer_id,setup_session_id,setup_intent_id,payment_method_id,schedule_id,subscription_id,expected_start,expected_end from public.founding_schedule_bindings where attempt_id=a;
 raise exception 'Duplicate accepted';
 exception when unique_violation then null; end;
 begin
 update public.founding_schedule_bindings set schedule_id='sub_sched_Fixture' where attempt_id=a;
 raise exception 'Partial binding accepted';
 exception when check_violation then null; end;
 update public.founding_schedule_bindings set schedule_id='sub_sched_Fixture',subscription_id='sub_Fixture' where attempt_id=a;
 if not exists(select 1 from public.founding_schedule_bindings where attempt_id=a and subscription_id='sub_Fixture') then raise exception 'Binding missing'; end if;
end $$;
select 'PASS' as duplicate_and_atomic_pair, count(*) as synthetic_rows from public.founding_schedule_bindings;
rollback;