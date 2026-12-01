# Allocation replay evidence
Rollback-only staging test with synthetic founding and preassigned standard accounts. Both prepare calls returned same non-null attempt ID and expected plan on replay. After closure marker, both allocation and preparation rejected Account closed; existing founding reservation also rejected by reserve function. No Stripe calls. Lock ordering and full integration pending.
```sql
insert into auth.users(id) values('fb000000-0000-4000-8000-000000000032'),('fb000000-0000-4000-8000-000000000033');
insert into public.billing_accounts(user_id,offered_plan) values('fb000000-0000-4000-8000-000000000032',null),('fb000000-0000-4000-8000-000000000033','standard');
do $$ declare x jsonb; y jsonb; u uuid; f text; begin
foreach u in array array['fb000000-0000-4000-8000-000000000032'::uuid,'fb000000-0000-4000-8000-000000000033'::uuid] loop
x:=public.prepare_allocated_attempt(u); y:=public.prepare_allocated_attempt(u);
if x->>'attempt_id' is null or x->>'attempt_id' is distinct from y->>'attempt_id' or x->>'plan' is distinct from (case when u='fb000000-0000-4000-8000-000000000032'::uuid then 'founding' else 'standard' end) then raise exception 'Replay failed'; end if;
insert into public.manual_account_closures(user_id) values(u);
foreach f in array array['allocate_billing_plan','prepare_allocated_attempt'] loop begin execute format('select public.%I($1)',f) using u; raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm <> 'Account closed' then raise; end if; end; end loop;
end loop;
begin perform public.reserve_founding_slot('fb000000-0000-4000-8000-000000000032'); raise exception 'Unexpected success'; exception when raise_exception then if sqlerrm <> 'Account closed' then raise; end if; end;
end $$;
select 'PASS: founding and standard replay, then closure rejection' as result;
rollback;
```
