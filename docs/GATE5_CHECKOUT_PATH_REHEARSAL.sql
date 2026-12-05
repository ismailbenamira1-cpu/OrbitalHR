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
select count(*) as reservations,count(*) filter(where checkout_path='legacy') as legacy from public.founding_reservations;
rollback;