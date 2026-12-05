begin;
create function public.register_founding_consent_test(p_user uuid,p_attempt uuid,p_version text,p_hash text,p_price text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
 if p_user is null or p_attempt is null then return false; end if;
 if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 if exists(select 1 from public.manual_account_closures where user_id=p_user) then return false; end if;
 perform 1 from public.billing_accounts where user_id=p_user and offered_plan='founding' and subscription_status='none' and stripe_subscription_id is null and not billing_hold for update;
 if not found then return false; end if;
 perform 1 from public.founding_reservations where user_id=p_user and attempt_id=p_attempt and state='reserved' and stripe_session_id is null for update;
 if not found then return false; end if;
 insert into public.founding_recurring_consents(attempt_id,user_id,consent_version,consent_sha256,price_id) values(p_attempt,p_user,p_version,p_hash,p_price) on conflict(attempt_id) do nothing;
 return exists(select 1 from public.founding_recurring_consents where attempt_id=p_attempt and user_id=p_user and consent_version=p_version and consent_sha256=p_hash and price_id=p_price);
end $$;
revoke all on function public.register_founding_consent_test(uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
commit;