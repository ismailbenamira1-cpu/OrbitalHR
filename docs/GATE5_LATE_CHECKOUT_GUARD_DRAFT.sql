-- Sequential rollback test only. Concurrent verification and existing-attempt identity mutation review pending.
begin;
-- Serialize closure marker creation and new attempt insertion per user.
create function public.guard_closed_checkout_creation() returns trigger language plpgsql security invoker set search_path='' as $$
begin
if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
if not pg_try_advisory_xact_lock(724107,hashtext(new.user_id::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
if tg_table_name <> 'manual_account_closures' and exists(select 1 from public.manual_account_closures where user_id=new.user_id) then raise exception 'Account closed'; end if;
return new;
end $$;
revoke all on function public.guard_closed_checkout_creation() from public,anon,authenticated,service_role;
create trigger guard_closure_marker before insert on public.manual_account_closures for each row execute function public.guard_closed_checkout_creation();
create trigger guard_founding_creation before insert on public.founding_reservations for each row execute function public.guard_closed_checkout_creation();
create trigger guard_standard_creation before insert on public.standard_checkout_attempts for each row execute function public.guard_closed_checkout_creation();
commit;
