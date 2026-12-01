-- Apply after queue draft. Service role is trusted and has direct status-column update permission; positive transition and concurrency tests pending.
begin;
create function public.load_closure_checkout_task(p_attempt uuid) returns jsonb language sql security invoker set search_path='' as $$
select jsonb_build_object('attemptId',t.attempt_id,'userId',t.user_id,'plan',t.plan,'status',t.status,'closed',true,'sessionId',a.stripe_session_id,'customerId',a.bound_customer_id)
from public.closure_checkout_tasks t join public.manual_account_closures c on c.user_id=t.user_id
left join (select attempt_id,user_id,'founding'::text plan,stripe_session_id,bound_customer_id from public.founding_reservations union all select attempt_id,user_id,'standard'::text,stripe_session_id,bound_customer_id from public.standard_checkout_attempts) a on a.attempt_id=t.attempt_id and a.user_id=t.user_id and a.plan=t.plan
where t.attempt_id=p_attempt
$$;
create function public.record_closure_checkout_result(p_attempt uuid,p_user uuid,p_plan text,p_session text,p_customer text,p_result text) returns boolean language plpgsql security invoker set search_path='' as $$
declare s text; c text;
begin
if p_result is null or p_result not in ('expired-unpaid','payment-review-required') or p_session is null or p_session !~ '^cs_test_[A-Za-z0-9]+$' or p_customer is null or p_customer !~ '^cus_[A-Za-z0-9]+$' then return false; end if;
if p_plan='founding' then
select stripe_session_id,bound_customer_id into s,c from public.founding_reservations where attempt_id=p_attempt and user_id=p_user for update;
elsif p_plan='standard' then
select stripe_session_id,bound_customer_id into s,c from public.standard_checkout_attempts where attempt_id=p_attempt and user_id=p_user for update;
else return false; end if;
if s is distinct from p_session or c is distinct from p_customer then return false; end if;
update public.closure_checkout_tasks set status=p_result where attempt_id=p_attempt and user_id=p_user and plan=p_plan and status='unresolved' and exists(select 1 from public.manual_account_closures where user_id=p_user);
return found;
end $$;
grant update(status) on public.closure_checkout_tasks to service_role;
revoke all on function public.load_closure_checkout_task(uuid),public.record_closure_checkout_result(uuid,uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.load_closure_checkout_task(uuid),public.record_closure_checkout_result(uuid,uuid,text,text,text,text) to service_role;
commit;