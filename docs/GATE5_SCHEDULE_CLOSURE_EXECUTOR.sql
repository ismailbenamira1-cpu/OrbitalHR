begin;
create role orbital_closure_executor nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant usage on schema public,billing_schedule_private to orbital_closure_executor;
grant select on billing_schedule_private.schedule_closure_tasks,public.founding_schedule_bindings,public.manual_account_closures to orbital_closure_executor;
create policy closure_executor_read on billing_schedule_private.schedule_closure_tasks for select to orbital_closure_executor using (true);
create policy closure_executor_read on public.founding_schedule_bindings for select to orbital_closure_executor using (true);
create policy closure_executor_read on public.manual_account_closures for select to orbital_closure_executor using (true);
grant execute on function billing_schedule_private.load_schedule_closure_task(uuid) to orbital_closure_executor;
commit;