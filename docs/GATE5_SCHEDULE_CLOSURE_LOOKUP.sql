begin;
create function billing_schedule_private.load_schedule_closure_task(p_attempt uuid)
returns table(attempt_id uuid,customer_id text,schedule_id text,closed boolean)
language sql stable security invoker set search_path='' as $$
select b.attempt_id,b.customer_id,b.schedule_id,true
from billing_schedule_private.schedule_closure_tasks t
join public.founding_schedule_bindings b on b.attempt_id=t.attempt_id
join public.manual_account_closures c on c.user_id=b.user_id
where t.attempt_id=p_attempt
$$;
revoke all on function billing_schedule_private.load_schedule_closure_task(uuid) from public,anon,authenticated,service_role,orbital_schedule_caller,orbital_schedule_executor,orbital_webhook_executor;
commit;