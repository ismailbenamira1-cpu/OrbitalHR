# Gate 5 — Checkout / closure concurrency review
Status: design review only; do not apply to production. Baseline 4746fc55ee893d5ca0111ca009b3d79d9de2c4d3.

## Findings
- prepare_legal_checkout locks release tables but not the organization or membership rows before readiness checks. A closure or owner revocation can race the allocation.
- operator_close_roster currently locks employee_rosters only; it is a user-scoped legacy operation, not company closure.
- A database transaction cannot encompass a Stripe HTTP call. A successful reservation does not guarantee that a subsequent Stripe session remains eligible.
- SHARE table locks require privileges beyond SELECT; do not grant release mutation privileges merely to make the draft work.

## Proposed staging contract
Use one canonical organization row lock (FOR UPDATE) in checkout preparation and company closure, before reading lifecycle state, membership, or allocating billing attempts. Resolve verified billing owner, acquire organization lock, then revalidate mapping and active owner membership. Owner mapping/membership mutation must follow the same lock protocol. Legacy manual closure must coordinate with this protocol for mapped users; unmapped users cannot enter company checkout. Maintain a documented global lock order: organization, release coordination, billing account, attempt, roster. Audit existing functions for inverse acquisition before implementation. Reject non-active organizations and manual closure markers. Do not change current roster tenancy or delete data as part of this patch.

Closure marks closure_pending and records the deadline atomically. Existing reserved or in-flight attempts must be recorded for reconciliation, not silently discarded. Block new session creation/resumption once closure is pending. A worker must reconcile the durable attempt using the same Stripe idempotency key, expire open sessions, and handle already-paid sessions through verified cancellation/refund policy and webhook reconciliation. Do not report effective billing shutdown until in-flight attempts are resolved. Do not block verified payment webhooks merely because access is closed.

Release coordination must serialize approval changes with checkout without expanding service-role write privileges. Evaluate a dedicated advisory lock protocol shared by all release writers, or an appropriately privileged narrow internal routine; direct release writes must not bypass the protocol. Revalidate exact acceptance and DPA evidence and reject stale attempts rather than rebinding them.

## Required isolated staging tests (two independent connections)
1. Closure wins lock: checkout waits then rejects; no allocation, evidence or Stripe call.
2. Checkout wins lock: closure waits, then records pending attempt; no subsequent new checkout; existing session reconciled.
3. Owner revocation wins: checkout rejects; no cross-company effects.
4. Release rotation wins: old acceptance rejected; existing attempt not rebound.
5. Lock timeout/deadlock: fail closed; no partial allocation; bounded retry with same idempotency key.
6. Stripe timeout after remote creation: recover same session, expire if open, reconcile if paid; no duplicate charge.
7. Browser roles cannot execute privileged routines or mutate evidence; service role can execute intended routine without release write grants.
8. Unrelated organization remains unaffected; preserve existing employee and billing records.

## Release blockers
Actual staging schema and grants, closure RPC, allocation lock order, durable Stripe reconciliation and all above tests must be verified before applying the transactional draft. No production activation, payment enablement, deletion, or legal release approval is authorized by this review.
