# Gate 5 — legal acceptance technical checkpoint
2026-11-30. Conditional staging checkpoint only; not legal approval or launch authorization.

## Evidence
- Organization scaffold and legal registers installed in staging. Four roster rows and four billing accounts retained; no automatic company enrollment.
- Owner mapping dependencies: 8561f02b7086f46a71dcad3d986f7357460256cf.
- Invoker acceptance RPCs and release content update guard: 84823dce5d405efe080423e4e2dc7bca47c284c9.
- Actual rollback tests: unknown owner, missing acceptance, wrong fingerprint, missing terms agreement, valid acceptance, duplicate idempotency, retired release. No residual acceptance or organization fixtures. Anonymous/authenticated execution denied.
- Staging-only API and frontend; initial regression 46463108300 and public audit 46463108491 succeeded. Latest combined readiness regression 46465139110 pending at checkpoint; public audit 46465139240 succeeded.
- DPA verification draft e8a6041d2670746f27a39b3009ff3bad41f7cbfc installed in staging; rollback tests missing, wrong fingerprint, valid and retired DPA passed. No residual DPA releases/executions. Browser execution and service-role evidence writes denied.
- Combined readiness endpoint 168b186e965feec16bf58da110903123507568b2 reports legal acceptance and DPA status, not an access enforcement mechanism.
- Production checkout interlock remains required. No approved legal release or actual executed DPA seeded.

## Outstanding release conditions
1. Harden evidence against modification/deletion; define retention and controlled exceptional corrections. Verify privileges and concurrency.
2. Verify actual published snapshot bytes against approved digests, not merely manifest metadata. Review stale UI responses and release/status binding.
3. Bind acceptance to checkout attempt transaction; test closure and release retirement races. Do not remove live checkout interlock until verified.
4. Operator verifies company identity, authorized signatory and privately retained executed DPA before real-data onboarding. Readiness endpoint alone does not enforce onboarding.
5. Complete authenticated browser rehearsal, production deployment checks, legal review and founder approval. No live charges or real-data onboarding authorization from this checkpoint.
6. Remaining wider Gate 5 issues include reliable authentication delivery, supplier/privacy review, retention and incident rehearsal, closure/Stripe rehearsal, and security remediation previously deferred. Gate 6 screening-scope review remains separate.

No changes to employee name fields, AI functionality or commercial pricing in this workstream. No additional paid service authorized.
