begin;
create role orbital_schedule_executor nologin nobypassrls;
grant orbital_schedule_executor to postgres with set true;
grant usage on schema billing_schedule_private,public to orbital_schedule_executor;
grant select on public.founding_recurring_consents to orbital_schedule_executor;
grant execute on function billing_schedule_private.register_founding_consent_test(uuid,uuid,text,text,text) to orbital_schedule_executor;
do $$
declare u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); s smallint;
begin
 select i into s from generate_series(1,10) i where not exists(select 1 from public.founding_reservations f where f.slot=i) limit 1;
 insert into auth.users(id) values(u);
 insert into public.billing_accounts(user_id,offered_plan) values(u,'founding') on conflict(user_id) do update set offered_plan='founding';
 insert into public.founding_reservations(slot,user_id,attempt_id,state) values(s,u,a,'reserved');
 if billing_schedule_private.register_founding_consent_test(u,a,'synthetic',repeat('a',64),'price_Test') is distinct from true then raise exception 'Fixture failed'; end if;
 if not exists(select 1 from public.founding_recurring_consents where attempt_id=a) then raise exception 'Missing fixture'; end if;
end $$;
set local role orbital_schedule_executor;
do $$ begin
 if exists(select 1 from public.founding_recurring_consents) then raise exception 'Evidence leaked'; end if;
 begin
 perform billing_schedule_private.register_founding_consent_test(gen_random_uuid(),gen_random_uuid(),'synthetic',repeat('a',64),'price_Test');
 raise exception 'Unexpected execution';
 exception when insufficient_privilege then null;
 end;
end $$;
select 'PASS' as populated_evidence_isolation,current_user as effective_role;
reset role;
rollback;