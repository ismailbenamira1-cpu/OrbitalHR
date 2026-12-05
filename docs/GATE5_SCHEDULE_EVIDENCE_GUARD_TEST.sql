begin;
do $$
declare u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid();
begin
 insert into auth.users(id) values(u);
 insert into public.founding_schedule_bindings(attempt_id,user_id,customer_id,setup_session_id,setup_intent_id,payment_method_id,expected_start,expected_end,consent_version,consent_sha256,consent_at,price_id) values(a,u,'cus_GuardFixture','cs_test_GuardFixture','seti_GuardFixture','pm_GuardFixture',now(),now()+interval '12 months','synthetic',repeat('a',64),now(),'price_GuardFixture');
 begin update public.founding_schedule_bindings set consent_version='changed' where attempt_id=a; raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm<>'Schedule evidence immutable' then raise; end if; end;
 update public.founding_schedule_bindings set schedule_id='sub_sched_GuardFixture',subscription_id='sub_GuardFixture' where attempt_id=a;
 begin update public.founding_schedule_bindings set subscription_id='sub_Other' where attempt_id=a; raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm<>'Schedule evidence immutable' then raise; end if; end;
 begin delete from public.founding_schedule_bindings where attempt_id=a; raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm<>'Schedule evidence immutable' then raise; end if; end;
end $$;
select 'PASS' as evidence_guard;
rollback;