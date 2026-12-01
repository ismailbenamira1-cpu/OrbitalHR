# Reverse contention
Isolated staging fixture only. Run A then B during sleep. Sequential existing checkout preservation and closed-account rejection checked in rollback transaction.
## A
```sql
BEGIN;
INSERT INTO orbital_concurrency_test.standard_checkout_attempts VALUES ('fb000000-0000-4000-8000-000000000021');
SELECT pg_sleep(40);
ROLLBACK;
```
## B
```sql
BEGIN;
DO $$ BEGIN
INSERT INTO orbital_concurrency_test.manual_account_closures VALUES ('fb000000-0000-4000-8000-000000000021');
RAISE EXCEPTION 'FAIL: concurrent closure accepted';
EXCEPTION WHEN lock_not_available THEN
IF SQLERRM <> 'Closure coordination busy' THEN RAISE; END IF;
END $$;
SELECT 'PASS: concurrent closure rejected' AS result;
ROLLBACK;
```
