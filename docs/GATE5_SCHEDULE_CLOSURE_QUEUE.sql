begin;
create table billing_schedule_private.schedule_closure_tasks(attempt_id uuid primary key references public.founding_schedule_bindings(attempt_id),created_at timestamptz not null default now());
alter table billing_schedule_private.schedule_closure_tasks enable row level security;
revoke all on billing_schedule_private.schedule_closure_tasks from public,anon,authenticated,service_role,orbital_schedule_caller,orbital_schedule_executor,orbital_webhook_executor;
create function billing_schedule_private.queue_schedule_closure() returns trigger language plpgsql security definer set search_path='' as $$
begin
insert into billing_schedule_private.schedule_closure_tasks(attempt_id)
select b.attempt_id from public.founding_schedule_bindings b join billing_schedule_private.schedule_creation_claims c using(attempt_id) where b.user_id=new.user_id on conflict do nothing;
return new;
end $$;
revoke all on function billing_schedule_private.queue_schedule_closure() from public,anon,authenticated,service_role;
create trigger queue_schedule_closure after insert on public.manual_account_closures for each row execute function billing_schedule_private.queue_schedule_closure();
commit;