# Gate 6 security evidence — 2026-12-03

Staging database: 20 public tables with RLS, no anonymous SELECT grants. Roster ownership policies and restrictive billing and closure policies verified. Security advisor: 16 no-policy informational findings, caller-scoped AI quota warning and leaked-password protection warning. AI unchanged by founder direction.

Actual rollback transaction using two synthetic users: owner read and cross-account read denial under authenticated role, operator closure deletes only target roster, replay returns zero, closed-account insert denied. Transaction rolled back. Operator function invoked by SQL execution role, not a production operator session. This verifies user-level closure, not company-wide automated 30-day erasure or backup restoration. Final deployed UI, legal approval and billing remain outstanding. No production changes or additional expenditure.
