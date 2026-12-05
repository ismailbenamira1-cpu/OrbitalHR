begin;
create table billing_schedule_private.schedule_creation_claims(attempt_id uuid primary key references public.founding_schedule_bindings(attempt_id),claimed_at timestamptz not null default now());
alter table billing_schedule_private.schedule_creation_claims enable row level security;
revoke all on billing_schedule_private.schedule_creation_claims from public,anon,authenticated,service_role,orbital_schedule_caller,orbital_schedule_executor,orbital_webhook_executor;
create function billing_schedule_private.claim_schedule_creation(p_attempt uuid,p_user uuid) returns boolean language plpgsql security invoker set search_path='' as $$
begin
if p_attempt is null or p_user is null then return false; end if;
if current_setting('transaction_isolation') <> 'read committed' then return false; end if;
if not pg_try_advisory_xact_lock(724107,hashtext(p_user::text)) then return false; end if;
if exists(select 1 from public.manual_account_closures where user_id=p_user) then return false; end if;
perform 1 from public.billing_accounts where user_id=p_user and offered_plan='founding' and subscription_status='none' and stripe_subscription_id is null and billing_hold=false for update;
if not found then return false; end if;
perform 1 from public.founding_reservations where attempt_id=p_attempt and user_id=p_user and checkout_path='schedule' and state='reserved' for update;
if not found then return false; end if;
perform 1 from public.founding_schedule_bindings where attempt_id=p_attempt and user_id=p_user and schedule_id is null and subscription_id is null for update;
if not found then return false; end if;
insert into billing_schedule_private.schedule_creation_claims(attempt_id) values(p_attempt) on conflict do nothing;
return found;
end $$;
revoke all on function billing_schedule_private.claim_schedule_creation(uuid,uuid) from public,anon,authenticated,service_role,orbital_schedule_caller,orbital_schedule_executor,orbital_webhook_executor;
commit;