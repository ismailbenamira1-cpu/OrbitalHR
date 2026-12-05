begin;
create table billing_schedule_private.schedule_closure_receipts(attempt_id uuid primary key references billing_schedule_private.schedule_closure_tasks(attempt_id),schedule_id text not null unique check(schedule_id ~ '^sub_sched_[A-Za-z0-9]+$'),verified_at timestamptz not null default now());
alter table billing_schedule_private.schedule_closure_receipts enable row level security;
revoke all on billing_schedule_private.schedule_closure_receipts from public,anon,authenticated,service_role,orbital_schedule_caller,orbital_schedule_executor,orbital_webhook_executor;
grant select,insert on billing_schedule_private.schedule_closure_receipts to orbital_closure_executor;
create policy closure_receipt_read on billing_schedule_private.schedule_closure_receipts for select to orbital_closure_executor using(true);
create policy closure_receipt_insert on billing_schedule_private.schedule_closure_receipts for insert to orbital_closure_executor with check(true);
create function billing_schedule_private.record_schedule_closure(p_attempt uuid,p_schedule text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
if p_schedule is null or p_schedule !~ '^sub_sched_[A-Za-z0-9]+$' then return false; end if;
if not exists(select 1 from billing_schedule_private.load_schedule_closure_task(p_attempt) t where t.closed and (t.schedule_id is null or t.schedule_id=p_schedule)) then return false; end if;
insert into billing_schedule_private.schedule_closure_receipts(attempt_id,schedule_id) values(p_attempt,p_schedule) on conflict do nothing;
return exists(select 1 from billing_schedule_private.schedule_closure_receipts where attempt_id=p_attempt and schedule_id=p_schedule);
end $$;
revoke all on function billing_schedule_private.record_schedule_closure(uuid,text) from public,anon,authenticated,service_role,orbital_schedule_caller,orbital_schedule_executor,orbital_webhook_executor;
grant execute on function billing_schedule_private.record_schedule_closure(uuid,text) to orbital_closure_executor;
commit;