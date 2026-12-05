begin;
create role orbital_schedule_executor nologin nobypassrls;
grant orbital_schedule_executor to postgres with set true;
grant usage on schema public,billing_schedule_private to orbital_schedule_executor;
grant select on public.founding_recurring_consents to orbital_schedule_executor;
create policy schedule_executor_own_consent_read on public.founding_recurring_consents for select to orbital_schedule_executor using (user_id=auth.uid());
do $$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); s int; z int;
begin
 select min(i),max(i) into s,z from generate_series(1,10) i where not exists(select 1 from public.founding_reservations f where f.slot=i);
 insert into auth.users(id) values(u),(v);
 insert into public.billing_accounts(user_id,offered_plan) values(u,'founding'),(v,'founding') on conflict(user_id) do update set offered_plan='founding';
 insert into public.founding_reservations(slot,user_id,attempt_id,state) values(s,u,a,'reserved'),(z,v,b,'reserved');
 if billing_schedule_private.register_founding_consent_test(u,a,'synthetic',repeat('a',64),'price_Test') is distinct from true or billing_schedule_private.register_founding_consent_test(v,b,'synthetic',repeat('b',64),'price_Test') is distinct from true then raise exception 'Fixture failed'; end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform set_config('request.jwt.claims',json_build_object('sub',u,'role','orbital_schedule_executor')::text,true);
end $$;
set local role orbital_schedule_executor;
do $$ begin
 if (select count(*) from public.founding_recurring_consents)<>1 or exists(select 1 from public.founding_recurring_consents where user_id::text is distinct from current_setting('request.jwt.claim.sub')) then raise exception 'Isolation failed'; end if;
end $$;
select 'PASS' as scoped_evidence_read,current_user as effective_role;
reset role;
rollback;