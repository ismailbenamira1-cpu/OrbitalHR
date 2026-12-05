begin;
do $$
declare u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); s smallint; r public.founding_reservations;
begin
 select i into s from generate_series(1,10) i where not exists(select 1 from public.founding_reservations f where f.slot=i) limit 1;
 insert into auth.users(id) values(u);
 insert into public.billing_accounts(user_id,offered_plan) values(u,'founding') on conflict(user_id) do update set offered_plan='founding';
 insert into public.founding_reservations(slot,user_id,attempt_id,state) values(s,u,a,'reserved');
 if billing_schedule_private.register_founding_consent_test(u,a,'synthetic',repeat('a',64),'price_Test') is distinct from true then raise exception 'Consent failed'; end if;
 update public.billing_accounts set billing_hold=true where user_id=u;
 begin perform billing_schedule_private.bind_founding_schedule_customer_test(u,a,'cus_Fixture','https://gate5-transactional-checkout.orbitalhr.pages.dev'); raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm<>'Account not eligible' then raise; end if; end;
 update public.billing_accounts set billing_hold=false,offered_plan='standard' where user_id=u;
 begin perform billing_schedule_private.bind_founding_schedule_customer_test(u,a,'cus_Fixture','https://gate5-transactional-checkout.orbitalhr.pages.dev'); raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm<>'Account not eligible' then raise; end if; end;
 update public.billing_accounts set offered_plan='founding' where user_id=u;
 r:=billing_schedule_private.bind_founding_schedule_customer_test(u,a,'cus_Fixture','https://gate5-transactional-checkout.orbitalhr.pages.dev');
 if r.bound_customer_id is distinct from 'cus_Fixture' then raise exception 'Binding failed'; end if;
 begin perform billing_schedule_private.bind_founding_schedule_customer_test(u,a,'cus_Other','https://gate5-transactional-checkout.orbitalhr.pages.dev'); raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm<>'Account not eligible' then raise; end if; end;
end $$;
select 'PASS' as eligibility_regression;
rollback;