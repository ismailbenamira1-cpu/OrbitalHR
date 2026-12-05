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
do $$
declare u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); s smallint;
begin
 select i into s from generate_series(1,10) i where not exists(select 1 from public.founding_reservations r where r.slot=i) limit 1;
 insert into auth.users(id) values(u);
 insert into public.billing_accounts(user_id,offered_plan) values(u,'founding') on conflict(user_id) do update set offered_plan='founding';
 insert into public.founding_reservations(slot,user_id,attempt_id,state) values(s,u,a,'reserved');
 if public.register_founding_consent_test(u,a,'synthetic',repeat('a',64),'price_Test') is distinct from true then raise exception 'Registration failed'; end if;
 if public.register_founding_consent_test(u,a,'synthetic',repeat('a',64),'price_Test') is distinct from true then raise exception 'Retry failed'; end if;
 if public.register_founding_consent_test(u,a,'changed',repeat('a',64),'price_Test') is distinct from false then raise exception 'Conflict accepted'; end if;
 if public.register_founding_consent_test(gen_random_uuid(),a,'synthetic',repeat('a',64),'price_Test') is distinct from false then raise exception 'Wrong owner accepted'; end if;
 begin update public.founding_recurring_consents set consent_version='changed' where attempt_id=a; raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm<>'Recurring consent immutable' then raise; end if; end;
end $$;
select 'PASS' as consent_registration;
rollback;