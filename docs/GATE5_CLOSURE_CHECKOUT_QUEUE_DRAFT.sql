-- Rollback-only tested. Operator closure marker insertion queues existing attempts including missing session IDs. Late allocations, existing closure backfill, worker transitions and concurrent tests pending.
begin;
create table public.closure_checkout_tasks (
 attempt_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete restrict,
 plan text not null check(plan in ('founding','standard')),
 status text not null default 'unresolved' check(status in ('unresolved','expired-unpaid','payment-review-required')),
 created_at timestamptz not null default now()
);
alter table public.closure_checkout_tasks enable row level security;
revoke all on public.closure_checkout_tasks from public,anon,authenticated,service_role;
grant select on public.closure_checkout_tasks to service_role;
create function public.queue_closure_checkout_tasks() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.closure_checkout_tasks(attempt_id,user_id,plan)
 select attempt_id,user_id,'founding' from public.founding_reservations where user_id=new.user_id
 union all select attempt_id,user_id,'standard' from public.standard_checkout_attempts where user_id=new.user_id
 on conflict(attempt_id) do nothing;
 return new;
end $$;
revoke all on function public.queue_closure_checkout_tasks() from public,anon,authenticated,service_role;
create trigger queue_closure_checkout_tasks after insert on public.manual_account_closures for each row execute function public.queue_closure_checkout_tasks();
commit;