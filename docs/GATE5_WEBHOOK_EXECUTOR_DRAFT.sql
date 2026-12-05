begin;
create role orbital_webhook_executor nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant usage on schema public,billing_schedule_private to orbital_webhook_executor;
grant select on public.billing_accounts,public.founding_reservations,public.founding_schedule_bindings,public.manual_account_closures,billing_schedule_private.scheduled_paid_evidence to orbital_webhook_executor;
grant update(stripe_subscription_id,subscription_status,paid_through,reconciliation_version,updated_at) on public.billing_accounts to orbital_webhook_executor;
grant update(state) on public.founding_reservations to orbital_webhook_executor;
-- PostgreSQL row locking requires UPDATE privilege on at least one column.
grant update(attempt_id) on public.founding_schedule_bindings to orbital_webhook_executor;
grant insert on billing_schedule_private.scheduled_paid_evidence to orbital_webhook_executor;
create policy webhook_executor_read on public.billing_accounts for select to orbital_webhook_executor using (true);
create policy webhook_executor_update on public.billing_accounts for update to orbital_webhook_executor using (true) with check (true);
create policy webhook_executor_read on public.founding_reservations for select to orbital_webhook_executor using (true);
create policy webhook_executor_update on public.founding_reservations for update to orbital_webhook_executor using (true) with check (true);
create policy webhook_executor_read on public.founding_schedule_bindings for select to orbital_webhook_executor using (true);
create policy webhook_executor_read on public.manual_account_closures for select to orbital_webhook_executor using (true);
create policy webhook_executor_read on billing_schedule_private.scheduled_paid_evidence for select to orbital_webhook_executor using (true);
create policy webhook_executor_insert on billing_schedule_private.scheduled_paid_evidence for insert to orbital_webhook_executor with check (true);
grant execute on function billing_schedule_private.load_webhook_binding(text),billing_schedule_private.record_scheduled_paid_evidence(uuid,uuid,text,text,text,text,text,timestamptz,timestamptz),billing_schedule_private.apply_scheduled_entitlement(uuid,uuid,bigint),billing_schedule_private.reconcile_scheduled_payment(uuid,uuid,bigint,text,text,text,text,text,timestamptz,timestamptz) to orbital_webhook_executor;
-- No caller membership or SECURITY DEFINER bridge yet.
commit;
