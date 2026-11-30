# Staging release lock evidence
- Verified staging has zero approved legal releases.
- In a single rollback transaction created both proposed statement triggers and their invoker function, revoked direct execution, executed zero-row UPDATE on both release tables, and observed the expected advisory lock in pg_locks.
- Result: writer_trigger_acquired_lock=true. Subsequent independent query confirmed remaining_test_triggers=0.
- This verifies SQL syntax and same-session trigger execution only. It does not establish independent lock acquisition by each trigger, two-session contention, checkout integration or closure safety. No permanent schema change or production activation.
- Next: run two independent sessions with each writer tested separately, lock holder and contender in both directions, then integrate organization and checkout coordination. Preserve existing grants and legal approval restrictions.
