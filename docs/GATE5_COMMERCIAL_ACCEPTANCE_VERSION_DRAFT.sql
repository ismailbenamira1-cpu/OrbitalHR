-- STAGING REVIEW ONLY. Preserve v1 evidence; commercial checkout RPC requires v2.
begin;
alter table public.billing_acceptances drop constraint billing_acceptances_terms_version_check;
alter table public.billing_acceptances add constraint billing_acceptances_terms_version_check check (terms_version in ('founding-12-standard-v1','commercial-screening-v2'));
create or replace function public.record_billing_acceptance(p_user uuid,p_attempt uuid,p_plan text,p_terms text)
returns boolean language plpgsql security invoker set search_path='' as $fn$
declare a public.billing_accounts; actual uuid;
begin
select * into a from public.billing_accounts where user_id=p_user for update;
if not found or a.billing_hold or a.offered_plan is distinct from p_plan or a.subscription_status<>'none' or p_terms is null or p_terms not in ('founding-12-standard-v1','commercial-screening-v2') then raise exception 'Invalid acceptance'; end if;
if p_plan='founding' then select attempt_id into actual from public.founding_reservations where user_id=p_user and state='reserved'; elsif p_plan='standard' then select attempt_id into actual from public.standard_checkout_attempts where user_id=p_user and state='reserved'; end if;
if actual is null or actual is distinct from p_attempt then raise exception 'Attempt mismatch'; end if;
insert into public.billing_acceptances(user_id,attempt_id,plan,terms_version) values(p_user,p_attempt,p_plan,p_terms) on conflict(attempt_id) do nothing;
return exists(select 1 from public.billing_acceptances where user_id=p_user and attempt_id=p_attempt and plan=p_plan and terms_version=p_terms);
end $fn$;
revoke all on function public.record_billing_acceptance(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.record_billing_acceptance(uuid,uuid,text,text) to service_role;
-- Apply only alongside verified transactional commercial checkout; never rebind old attempts.
commit;
