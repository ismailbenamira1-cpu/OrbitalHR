create or replace function billing_schedule_private.caller_setup(p_user uuid,p_attempt uuid,p_customer text,p_session text,p_intent text,p_method text,p_start timestamptz,p_end timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if billing_schedule_private.executor_identity() is null or billing_schedule_private.executor_identity() is distinct from p_user then return false; end if;
 if not pg_catalog.pg_try_advisory_xact_lock(724107,pg_catalog.hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 if not exists(select 1 from billing_schedule_private.setup_session_claims where attempt_id=p_attempt and user_id=p_user and customer_id=p_customer and session_id=p_session) then return false; end if;
 return billing_schedule_private.register_founding_setup_test(p_user,p_attempt,p_customer,p_session,p_intent,p_method,p_start,p_end);
end $$;