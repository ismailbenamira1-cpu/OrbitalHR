-- Apply after queue and RPC drafts. Tested in rollback transaction. Protects terminal state even against direct service-role update; initial direct transition remains possible and must be restricted before release.
begin;
create function public.guard_closure_task_transition() returns trigger language plpgsql security invoker set search_path='' as $$
begin
if old.status <> 'unresolved' or new.status not in ('expired-unpaid','payment-review-required') or new.attempt_id is distinct from old.attempt_id or new.user_id is distinct from old.user_id or new.plan is distinct from old.plan or new.created_at is distinct from old.created_at then raise exception 'Invalid closure task transition'; end if;
return new;
end $$;
revoke all on function public.guard_closure_task_transition() from public,anon,authenticated,service_role;
create trigger guard_closure_task_transition before update on public.closure_checkout_tasks for each row execute function public.guard_closure_task_transition();
commit;