-- Dormant owner-only atomic reconciliation; no runtime grants.
begin;
create function billing_schedule_private.reconcile_scheduled_payment(p_attempt uuid,p_user uuid,p_version bigint,p_customer text,p_subscription text,p_schedule text,p_invoice text,p_charge text,p_start timestamptz,p_end timestamptz)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_user is null or p_attempt is null or p_version is null then return false; end if;
 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
 if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
 perform 1 from public.billing_accounts where user_id=p_user and reconciliation_version=p_version and billing_hold=false for update;
 if not found or exists(select 1 from public.manual_account_closures where user_id=p_user) then return false; end if;
 perform 1 from public.founding_reservations where attempt_id=p_attempt and user_id=p_user and checkout_path='schedule' for update;
 if not found then return false; end if;
 begin
 if not billing_schedule_private.record_scheduled_paid_evidence(p_attempt,p_user,p_customer,p_subscription,p_schedule,p_invoice,p_charge,p_start,p_end) then raise exception using errcode='ZX002',message='Evidence rejected'; end if;
 if not billing_schedule_private.apply_scheduled_entitlement(p_attempt,p_user,p_version) then raise exception using errcode='ZX002',message='Entitlement rejected'; end if;
 return true;
 exception when sqlstate 'ZX002' then return false;
 end;
end $$;
revoke all on function billing_schedule_private.reconcile_scheduled_payment(uuid,uuid,bigint,text,text,text,text,text,timestamptz,timestamptz) from public,anon,authenticated,service_role,orbital_schedule_caller,orbital_schedule_executor;
commit;
