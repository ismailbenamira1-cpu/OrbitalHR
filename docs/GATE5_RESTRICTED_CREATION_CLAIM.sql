begin;
create function billing_schedule_private.caller_claim_creation(p_user uuid,p_attempt uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
if session_user <> 'orbital_schedule_server' or billing_schedule_private.executor_identity() is null or billing_schedule_private.executor_identity() is distinct from p_user then return false; end if;
return billing_schedule_private.claim_schedule_creation(p_attempt,p_user);
end $$;
revoke all on function billing_schedule_private.caller_claim_creation(uuid,uuid) from public,anon,authenticated,service_role,orbital_webhook_executor,orbital_schedule_executor;
grant execute on function billing_schedule_private.caller_claim_creation(uuid,uuid) to orbital_schedule_caller;
commit;