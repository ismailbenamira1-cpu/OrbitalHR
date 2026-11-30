# Roster capacity isolation evidence

30 November 2026. Staging rollback transaction loaded draft c6b401c, created two synthetic authenticated users and billing accounts. A inserted 50 rows; B could see zero rows before inserting one own row. B's attempt to transfer ownership to A failed with insufficient_privilege. Privileged final count confirmed A=50, B=1. Transaction rolled back. This is sequential role-switch testing, not simultaneous session or deployed REST verification. Per-owner limit only; no production changes.
