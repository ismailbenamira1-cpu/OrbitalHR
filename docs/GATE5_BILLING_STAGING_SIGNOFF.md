# Billing staging verification — 2026-11-29

Decision: conditional staging acceptance for fictional-data demos and further testing only. No production payment authorization. This is a technical assessment, not founder or legal approval.

## Evidence
- Initial and second sandbox payment activated separate accounts; database recorded one invoice each. Original account remained active after full refund of second account; second account paused, hold true, coverage null, roster preserved. Browser results reported by operator.
- Trial, entitlement, allocation, checkout resumption, duplicate payment, cancellation/reversal and portal checks passed at their documented test levels. Allocation and several entitlement checks are database tests, not live commercial tests.
- Regression workflow 46319169653 completed successfully for cf47141c87619a7fa65a1e409a5cfab889490a30. Renewal-date consistency guard and three mismatch tests committed.
- Operator supplied scheduled Worker log 2026-11-29 18:00:05 local, version 15235c28-50ac-4376-a790-7aca56ed590b, outcome ok, 783 ms, all counters zero. Idle execution only; deployed source hash not independently attested.

## Outstanding before commercial launch
- Real sandbox failed renewal/recovery, dispute/partial refund, actual month-13 Stripe transition and non-idle maintenance execution. Automated and database evidence is not end-to-end evidence.
- Resolve transition concurrency and stale-task recovery, task starvation, safe hold reinstatement and operational alerting; verify renewal notice delivery and legally appropriate notice timing. Refunded sandbox subscription remains separate; refund does not itself cancel Stripe renewal.
- Company-level eligibility and tenancy, production configuration and migration, merchant verification, credential security remediation, tax/refund terms and legal/privacy approvals, public authentication email delivery, production acceptance and founder authorization.
- Pricing: 10-day no-card trial; first ten paying customers CAD99/month for first 12 paid months, CAD149/month thereafter; standard CAD149/month. Current allocation is per login, not verified company-level eligibility.

No production changes authorized. No additional expenditure reported. Gates 5 and 6 remain open.
