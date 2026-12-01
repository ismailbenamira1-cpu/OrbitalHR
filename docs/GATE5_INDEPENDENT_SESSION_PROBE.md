# Independent session probe
Staging only: clijflnmtyqjexocbjqq. Run A, then B within 40 seconds in separate SQL Editor tabs. Expected B holder_visible=true, acquired=false. Repeat B after A finishes: false,true. This verifies overlapping sessions only, not application concurrency. No persistent changes.

## A
```sql
begin;
select pg_advisory_xact_lock(724107,987654321);
select pg_sleep(40);
rollback;
```
## B
```sql
begin;
select pg_backend_pid() as contender_pid, exists(select 1 from pg_locks where locktype='advisory' and classid=724107 and objid=987654321 and granted and pid<>pg_backend_pid()) as holder_visible, pg_try_advisory_xact_lock(724107,987654321) as acquired;
rollback;
```
