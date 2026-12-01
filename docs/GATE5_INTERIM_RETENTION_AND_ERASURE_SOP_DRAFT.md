# OrbitalHR — Interim MVP Retention, Deletion and Verified Request SOP (DRAFT)
**Status:** Manual single-owner closure controls deployed; operational acceptance pending. **Owner:** Founder, Privacy Officer. **Contact:** ismailbenamira1@gmail.com.

## Principle
Collect only necessary information, keep it no longer than reasonably required for the stated business purpose, and provide a workable means to address verified access, correction, and deletion inquiries. A plan to incorporate later does not defer current privacy duties. This is a proposed interim procedure, not a promise that all deletion has been implemented.

## Data schedule — proposed, subject to vendor evidence and legal review
| Category | Proposed active handling rule | Deletion trigger / operational limitations |
|---|---|---|
| Individual employee roster | Retain while needed for authorized account screening; allow signed-in deletion of individual records | Individual-row deletion exists. On verified account/organization closure, manually determine scope and lawfulness before privileged deletion; no company-wide feature exists |
| Company closure | Founder-approved maximum **30 calendar days after verified closure** for the single-owner active roster | Operator function deployed; no multi-owner guarantee. Final REST and billing rehearsal pending |
| Supabase Auth account | Retain while needed to provide signed-in service | Requests reviewed manually; deleting an Auth user currently cascades their roster rows, which is unsafe as substitute for a future multiuser company closure |
| Early-access prospects | Retain until inquiry resolved or an appropriately documented ongoing purpose exists | Review regularly and delete records no longer needed; no automated expiry currently configured. No invented default number of days |
| Rate-limit counters | Proposed purge of rows with windows older than 7 days | Purge job not configured; audit before claiming automatic cleanup |
| Privacy-request and incident records | Retain minimal details necessary to satisfy applicable laws and demonstrate response | Exact period to be approved per applicable legal obligations and incident severity |
| Provider logs, backups and AI traces | Vendor-specific | Confirm contract/configuration and backup expiry; active-row deletion does not ensure instant removal from backup copies |

## Manual request process (before advanced automation)
1. Receive requests via ismailbenamira1@gmail.com and record only minimum necessary case metadata in a restricted tracker; do not attach roster dumps to ordinary email.
2. Verify the requesting account holder and customer authority using a recent authenticated session or other secure channel. For an employee request, identify the relevant customer and coordinate without exposing their data to the wrong party.
3. Identify scope: one employee row, all rows held by an individual's login, lead entry, authentication data, or future entire organization. **Do not infer company ownership from an email domain or a user's assertion alone.**
4. Check need for correction, return/export, required records and any narrowly justified preservation. Escalate conflicts to appropriate counsel.
5. For individual rows, direct the authorized user to the existing in-app delete and verify disappearance; distinguish saved rows from locally exported CSVs.
6. For whole-account request, use the documented operator-only function only after final acceptance and verified scope. Require a second verification and retain minimal receipt; explicitly explain current inability to self-close.
7. Never run broad `DELETE FROM auth.users`, never remove another user's rows, and never confuse logout with deletion. Record exactly what data and systems were covered and what vendor/backup copies may remain.
8. Notify requester of outcome/limitations in a timely manner under applicable law; provide escalation and correction channels.
9. Maintain a periodic review of old leads, abuse counters, provider retention and outstanding deletion requests; assign a named operator and recurrence only after operational capacity is verified.

## Technical debt deferred, not contractually promised
- Organization-level accounts, verified owner-closure UI and approval; immediate tenancy access lockout.
- Monitored deletion worker, retries and audit ledger; 30-day active-database deletion guarantee.
- Full supplier backup, trace and security log expiration map.
- Automated lead/counter cleanup.

## Preconditions to use with real identifiable employee records
A tested manual procedure for reasonably foreseeable deletion and access requests, provider/security review and legally accurate customer disclosures are needed; **this draft alone is insufficient**. Align the final public privacy notice and DPA with what is actually operational.

## Proposed launch operating checklist — 30 November 2026
- Founder reviews open requests weekly and acknowledges new requests promptly; target acknowledgement within two business days and completion within 30 calendar days, or sooner where applicable law requires. These are proposed internal targets, not an approved public guarantee.
- For a verified single-owner closure, identify the exact account and associated organization mapping; inventory roster, authentication, billing, lead and provider records separately. Stop new billing and access through supported controls before deletion. Preserve required financial records and outstanding payment reconciliation; do not cascade-delete billing evidence blindly.
- Offer secure return of authorized roster data before erasure if requested. Verify identity and scope again before any irreversible action. Record aggregate before/after counts, completion date, exceptions and backup limitations in a private tracker.
- Weekly review: unresolved requests and overdue actions. Monthly review: resolved leads, obsolete abuse counters and supplier retention evidence. Do not execute cleanup until scope and dependencies have been validated.
- Rehearsal acceptance: synthetic account only; access/export, correction, individual deletion, account closure scope, cross-account isolation and minimal receipt. No real account deletion in a rehearsal. SQL rollback and isolated concurrency tests passed; authenticated REST and billing rehearsal remain open.

## Founder-approved manual closure procedure — 30 November 2026
Founder approves manual handling for the initial MVP, not automated closure. The existing 30-calendar-day maximum for active roster erasure following verified company closure remains the policy objective. Operational acceptance is pending.

1. Receive request through the monitored privacy mailbox; create a private case reference, receipt date and requested scope. Verify requester identity and company authority independently of email domain.
2. Resolve the exact organization and billing owner mapping, enumerate all authorized roster owners and confirm scope. For the current single-owner model, require evidence that the identified owner is the entire customer roster scope; escalate ambiguous or multi-owner cases without deleting anything.
3. Coordinate subscription cancellation and outstanding invoices/refunds with Stripe. Preserve required financial records and webhook reconciliation. Confirm effective closure date and communicate the deletion deadline; do not confuse cancellation of renewal with immediate access termination.
4. Before accepting effective closure, verify a supported access cutoff covering existing sessions, roster writes and AI/API access. A billing hold alone is insufficient while entitlement enforcement is disabled. If cutoff cannot be verified, escalate immediately and do not claim closure complete or use this to extend statutory deadlines.
5. Offer secure scoped export if requested. After a second scope/identity check, delete only the verified roster records using an approved account-specific procedure. Do not delete Auth users or billing records as a shortcut. Verify zero remaining scoped roster rows and absence of new writes; preserve unrelated accounts.
6. Record case reference, authorization evidence location, effective date, deadline, aggregate counts, operator, verification result, lawful retention exceptions and supplier backup limitations in a restricted tracker. Send confirmation only for completed actions. Never store customer data or case evidence in public GitHub.
7. Rehearse using synthetic accounts in staging: unauthorized request rejected, correct scope, access cutoff including existing session, export, deletion, repeat request, unrelated account preservation and billing evidence retention. No production deletion authorized by this approval.

Release blocker: supported access cutoff and scoped closure rehearsal are not yet verified; multi-owner organization closure remains unsupported. Do not publish the 30-day guarantee until the procedure is operationally validated and legally reviewed.

## Current operational schedule proposal — 30 November 2026
Weekly: review open privacy cases and deadlines. Monthly: review resolved leads, delete obsolete rate-limit windows older than seven days only after validating the table and dependencies, review access and supplier retention evidence. Retain billing records according to applicable accounting/tax obligations; where PIPEDA applies retain breach records for at least 24 months from determination. Do not apply an invented uniform expiry to all data. Backup expiry remains supplier-specific. The founder must adopt the schedule and maintain a restricted tracker; no cleanup job has been enabled.
Production operator function public.operator_close_roster(uuid) is installed and restricted; see GATE5_CLOSURE_ACCEPTANCE.md. No actual account closure has been executed. Existing auth sessions and in-flight external calls require separate handling.

## 1 December — approved draft alignment
Customer-facing acknowledgement target five business days; two business days remains internal aspiration. Active roster erasure within 30 calendar days of verified closure or earlier legal deadline. CSV return through authenticated scoped export, subject to test. Weekly case review and monthly retention review proposed. Backup copies must be encrypted, access restricted, kept outside GitHub, and subject to a documented expiry and deletion replay before restored data is exposed. No production backup or deletion authorized.
