begin;
create or replace function public.sync_billing_cancellation(p_user uuid,p_subscription text,p_version bigint,p_cancel boolean) returns text language plpgsql security invoker set search_path='' as $$
declare a public.billing_accounts;
begin
 if p_cancel is null or p_version is null or p_subscription is null then raise exception 'Invalid cancellation'; end if;
 select * into a from public.billing_accounts where user_id=p_user for update;
 if not found or a.stripe_subscription_id is distinct from p_subscription or a.reconciliation_version<>p_version then raise exception 'Stale or mismatched subscription'; end if;
 if a.cancel_at_period_end is not distinct from p_cancel then return 'unchanged'; end if;
 update public.billing_accounts set cancel_at_period_end=p_cancel,reconciliation_version=reconciliation_version+1,updated_at=now() where user_id=p_user;
 return 'updated';
end $$;
revoke all on function public.sync_billing_cancellation(uuid,text,bigint,boolean) from public,anon,authenticated;
grant execute on function public.sync_billing_cancellation(uuid,text,bigint,boolean) to service_role;
commit;