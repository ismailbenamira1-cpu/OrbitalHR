begin;
create policy webhook_executor_lock on public.founding_schedule_bindings for update to orbital_webhook_executor using (true) with check (false);
commit;
