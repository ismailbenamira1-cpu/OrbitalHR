create function billing_schedule_private.caller_record_setup_session(p_attempt uuid,p_session text)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or p_attempt is null or p_session is null or p_session !~ '^cs_test_[A-Za-z0-9]+$' then return false; end if;
 if not pg_catalog.pg_try_advisory_xact_lock(724107,pg_catalog.hashtext(u::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 update billing_schedule_private.setup_session_claims c set session_id=p_session
 where c.attempt_id=p_attempt and c.user_id=u and (c.session_id is null or c.session_id=p_session)
 and exists(select 1 from public.founding_reservations r where r.attempt_id=c.attempt_id and r.user_id=u and r.bound_customer_id=c.customer_id and r.checkout_path='schedule');
 return found;
end $$;
revoke all on function billing_schedule_private.caller_record_setup_session(uuid,text) from public,anon,authenticated;
grant execute on function billing_schedule_private.caller_record_setup_session(uuid,text) to orbital_schedule_caller;