-- Candidate only; do not deploy until closure lock ordering and webhook evidence are verified.
begin;
create function billing_schedule_private.apply_scheduled_entitlement(p_attempt uuid,p_user uuid,p_version bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts%rowtype; b public.founding_schedule_bindings%rowtype; r public.founding_reservations%rowtype; e record; cursor_end timestamptz; n integer:=0;
begin
 if p_user is null or p_attempt is null or p_version is null then return false; end if;
 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
 if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or a.billing_hold is distinct from false or a.reconciliation_version is distinct from p_version or a.offered_plan is distinct from 'founding' or a.subscription_status not in ('none','active') then return false; end if;
 if exists(select 1 from public.manual_account_closures where user_id=p_user) then return false; end if;
 select * into r from public.founding_reservations where attempt_id=p_attempt and user_id=p_user for update;
 if not found or r.checkout_path is distinct from 'schedule' or r.state not in ('reserved','paid') then return false; end if;
 select * into b from public.founding_schedule_bindings where attempt_id=p_attempt and user_id=p_user for update;
 if not found or b.subscription_id is null or b.schedule_id is null or a.stripe_customer_id is distinct from b.customer_id or (a.stripe_subscription_id is not null and a.stripe_subscription_id is distinct from b.subscription_id) or (a.subscription_status='active' and a.stripe_subscription_id is null) or r.bound_customer_id is distinct from b.customer_id then return false; end if;
 cursor_end:=b.expected_start;
 for e in select * from billing_schedule_private.scheduled_paid_evidence where attempt_id=p_attempt order by coverage_start loop
  if e.coverage_start is distinct from cursor_end or e.coverage_end>b.expected_end or e.coverage_start>now() then return false; end if;
  cursor_end:=e.coverage_end; n:=n+1;
 end loop;
 if n=0 or n>12 or cursor_end<=now() or cursor_end>now()+interval '32 days' then return false; end if;
 if a.paid_through is not null and a.paid_through>=cursor_end then return a.paid_through=cursor_end and a.subscription_status='active'; end if;
 update public.billing_accounts set stripe_subscription_id=b.subscription_id,subscription_status='active',paid_through=cursor_end,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user;
 update public.founding_reservations set state='paid' where attempt_id=p_attempt;
 return true;
end $$;
revoke all on function billing_schedule_private.apply_scheduled_entitlement(uuid,uuid,bigint) from public,anon,authenticated,service_role,orbital_schedule_caller,orbital_schedule_executor;
commit;
