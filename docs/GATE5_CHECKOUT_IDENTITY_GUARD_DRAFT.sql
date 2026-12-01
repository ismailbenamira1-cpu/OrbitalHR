-- Rollback-only draft and test
begin;
create function public.guard_checkout_identity() returns trigger language plpgsql security invoker set search_path='' as $$
begin
if new.user_id is distinct from old.user_id or new.attempt_id is distinct from old.attempt_id or new.created_at is distinct from old.created_at then raise exception 'Checkout identity immutable'; end if;
if tg_table_name='founding_reservations' then if new.slot is distinct from old.slot then raise exception 'Checkout identity immutable'; end if; end if;
if (old.bound_customer_id is not null and new.bound_customer_id is distinct from old.bound_customer_id) or (old.checkout_origin is not null and new.checkout_origin is distinct from old.checkout_origin) or (old.stripe_session_id is not null and new.stripe_session_id is distinct from old.stripe_session_id) then raise exception 'Checkout binding immutable'; end if;
return new;
end $$;
revoke all on function public.guard_checkout_identity() from public,anon,authenticated,service_role;
create trigger checkout_identity_guard before update on public.founding_reservations for each row execute function public.guard_checkout_identity();
create trigger checkout_identity_guard before update on public.standard_checkout_attempts for each row execute function public.guard_checkout_identity();
insert into auth.users(id) values('fb000000-0000-4000-8000-000000000036'),('fb000000-0000-4000-8000-000000000037');
insert into public.billing_accounts(user_id,offered_plan) values('fb000000-0000-4000-8000-000000000036','standard'),('fb000000-0000-4000-8000-000000000037','founding');
insert into public.standard_checkout_attempts(user_id) values('fb000000-0000-4000-8000-000000000036');
insert into public.founding_reservations(slot,user_id) select n,'fb000000-0000-4000-8000-000000000037' from generate_series(1,10) n where not exists(select 1 from public.founding_reservations where slot=n) limit 1;
do $$ declare t text; uid uuid; n int; begin foreach t in array array['founding_reservations','standard_checkout_attempts'] loop
uid:=case when t='founding_reservations' then 'fb000000-0000-4000-8000-000000000037'::uuid else 'fb000000-0000-4000-8000-000000000036'::uuid end;
execute format('update public.%I set bound_customer_id=$1, checkout_origin=$2,stripe_session_id=$3 where user_id=$4',t) using 'cus_TestIdentity','https://example.com','cs_test_Identity',uid;
get diagnostics n=row_count; if n<>1 then raise exception 'Fixture missing'; end if;
begin execute format('update public.%I set attempt_id=gen_random_uuid() where user_id=$1',t) using uid; raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm <> 'Checkout identity immutable' then raise; end if; end;
begin execute format('update public.%I set stripe_session_id=null where user_id=$1',t) using uid; raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm <> 'Checkout binding immutable' then raise; end if; end;
execute format('update public.%I set state=''paid'' where user_id=$1',t) using uid;
get diagnostics n=row_count; if n<>1 then raise exception 'Status update missing'; end if;
end loop; end $$;
select 'PASS: identity and binding protected, status updates allowed' as result;
rollback;