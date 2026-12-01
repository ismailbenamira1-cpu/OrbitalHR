-- Apply after queue installation. Run as operator. Rollback-tested with late synthetic attempt and repeated backfill. Does not prevent future late attempts.
begin;
-- Operator-only backfill; retain unresolved status, never infer payment outcome.
insert into public.closure_checkout_tasks(attempt_id,user_id,plan)
select a.attempt_id,a.user_id,'founding' from public.founding_reservations a join public.manual_account_closures c on c.user_id=a.user_id
union all
select a.attempt_id,a.user_id,'standard' from public.standard_checkout_attempts a join public.manual_account_closures c on c.user_id=a.user_id
on conflict(attempt_id) do nothing;
commit;
