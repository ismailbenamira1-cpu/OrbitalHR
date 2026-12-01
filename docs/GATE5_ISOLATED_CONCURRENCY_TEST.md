# Isolated staging concurrency test
Synthetic tables only; namespace and advisory lock key changed from candidate. Not full application integration. Setup rehearsed with rollback.
## Setup
```sql
create schema orbital_concurrency_test;
revoke all on schema orbital_concurrency_test from public,anon,authenticated,service_role;
create table orbital_concurrency_test.manual_account_closures(user_id uuid primary key);
create table orbital_concurrency_test.standard_checkout_attempts(user_id uuid primary key);
create function orbital_concurrency_test.guard_closed_checkout_creation() returns trigger language plpgsql security invoker set search_path='' as $$
begin
if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Read committed required'; end if;
if not pg_try_advisory_xact_lock(724108,hashtext(new.user_id::text)) then raise exception 'Closure coordination busy' using errcode='55P03'; end if;
if tg_table_name <> 'manual_account_closures' and exists(select 1 from orbital_concurrency_test.manual_account_closures where user_id=new.user_id) then raise exception 'Account closed'; end if;
return new;
end $$;

revoke all on function orbital_concurrency_test.guard_closed_checkout_creation() from public,anon,authenticated,service_role;
create trigger closure_guard before insert on orbital_concurrency_test.manual_account_closures for each row execute function orbital_concurrency_test.guard_closed_checkout_creation();
create trigger checkout_guard before insert on orbital_concurrency_test.standard_checkout_attempts for each row execute function orbital_concurrency_test.guard_closed_checkout_creation();
```
## A
```sql
begin;
insert into orbital_concurrency_test.manual_account_closures values('fb000000-0000-4000-8000-000000000020');
select pg_sleep(40);
rollback;
```
## B during A
```sql
begin;
do $$ begin
insert into orbital_concurrency_test.standard_checkout_attempts values('fb000000-0000-4000-8000-000000000020');
raise exception 'FAIL: checkout was accepted';
exception when lock_not_available then raise notice 'PASS: concurrent checkout rejected';
end $$;
select 'PASS: concurrent checkout rejected' as result;
rollback;
```
## C after A
```sql
begin;
insert into orbital_concurrency_test.standard_checkout_attempts values('fb000000-0000-4000-8000-000000000020');
select 'PASS: checkout allowed after rollback' as result;
rollback;
```
## Cleanup (operator)
```sql
DROP SCHEMA orbital_concurrency_test CASCADE;
```
