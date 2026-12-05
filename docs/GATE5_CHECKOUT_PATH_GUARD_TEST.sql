begin;
alter table public.founding_reservations add column checkout_path text check(checkout_path in ('legacy','schedule'));
-- Existing bound attempts cannot safely be reclassified as schedule attempts.
update public.founding_reservations set checkout_path='legacy' where bound_customer_id is not null or checkout_origin is not null or stripe_session_id is not null;
create function public.guard_founding_checkout_path() returns trigger language plpgsql set search_path='' as $$
begin
 if old.checkout_path is not null and new.checkout_path is distinct from old.checkout_path then raise exception 'Checkout path immutable'; end if;
 return new;
end $$;
revoke all on function public.guard_founding_checkout_path() from public,anon,authenticated,service_role;
create trigger founding_checkout_path_guard before update on public.founding_reservations for each row execute function public.guard_founding_checkout_path();

do $$
declare u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); s smallint;
begin
 select i into s from generate_series(1,10) i where not exists(select 1 from public.founding_reservations r where r.slot=i) limit 1;
 insert into auth.users(id) values(u);
 insert into public.billing_accounts(user_id,offered_plan) values(u,'founding') on conflict(user_id) do update set offered_plan='founding';
 insert into public.founding_reservations(slot,user_id,attempt_id,state) values(s,u,a,'reserved');
 update public.founding_reservations set checkout_path='schedule' where attempt_id=a;
 update public.founding_reservations set checkout_path='schedule' where attempt_id=a;
 begin update public.founding_reservations set checkout_path='legacy' where attempt_id=a; raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm<>'Checkout path immutable' then raise; end if; end;
 begin update public.founding_reservations set checkout_path=null where attempt_id=a; raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm<>'Checkout path immutable' then raise; end if; end;
end $$;
select 'PASS' as path_guard;
rollback;