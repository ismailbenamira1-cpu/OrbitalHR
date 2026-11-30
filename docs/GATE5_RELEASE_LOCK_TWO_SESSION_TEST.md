# Two-session staging lock verification
Two parallel connector attempts did not demonstrate overlap. Second attempt: holder PID 115731 ended at 17:09:20.288067 UTC; contender PID 115733 checked at 17:09:25.271806 UTC, saw no other holder and acquired the lock. This is inconclusive, not a lock failure or pass.

## Rehearsal using two independent staging SQL connections
Confirm both connections target OrbitalHR-Staging, never production. In session A execute:
```sql
begin;
select pg_advisory_xact_lock(724105,1);
select pg_backend_pid();
select pg_sleep(25);
rollback;
```
While A is sleeping, in session B execute:
```sql
begin;
set local role service_role;
select pg_backend_pid(), exists(select 1 from pg_locks where locktype='advisory' and classid=724105 and objid=1 and pid<>pg_backend_pid() and granted) as holder_visible, pg_try_advisory_xact_lock(724105,1) as acquired;
rollback;
```
Require holder_visible=true and acquired=false. After A rolls back, repeat B and require acquired=true. Repeat with roles reversed (service role holder, operator contender). Capture timestamps and distinct backend IDs. Do not record credentials. This verifies the primitive only; repeat with actual writer triggers and checkout/closure routines after staging installation. No data mutation, no new service, no paid tooling required.
