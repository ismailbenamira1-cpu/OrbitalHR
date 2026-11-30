# Gate 5 — MVP launch sign-off ledger (16 November 2026)

**Release objective:** OrbitalHR screening-only MVP. **Decision as of preparation: NO-GO for onboarding identifiable employee rosters.** A fictional-data demonstration may continue subject to prior technical controls. The public early-access form already processes business contact information, so its notice and appropriate retention/contact procedures also matter.

This is the authoritative *operational* list of Gate 5 release blockers. Drafts in [documentation index](GATE5_MVP_DOCUMENTATION_INDEX.md) are not approvals. [Gate 6 final technical checks](GATE6_MVP_OPERATIONAL_READINESS.md) do not override Gate 5.

## First verify the release mode

- **Mode A — public product demo / early-access interest, fictional roster only:** Existing form may collect business email and company details; make sure prospect notice, appropriate marketing contact handling, founder identity, secure inquiry handling, anti-abuse controls and current deployment are confirmed. The roster interface still accepts arbitrary names; a warning is **not** a technical ban on real data.
- **Mode B — actual business customers uploading identifiable employee roster records:** Requires all relevant Gate 5 rows below, including approved privacy/contract terms, real rights/deletion handling, security/vendor diligence and applicable legal review. No blanket claim that all international labor/privacy laws have been certified.
- **Mode C — legally verified country-specific advice:** Out of MVP scope. Would require separate specialist source-by-source legal sign-off, not a Gate 5 policy edit.

## Evidence-based launch blockers

| ID | Required release action | Evidence that closes it | Present evidence / decision |
|---|---|---|---|
| G5-01 | Identify actual present legal operator (individual or registered legal entity), correct service/contact address, jurisdiction and contact route | Founder-confirmed identity and address, registration documents if any; consistent approved policies | **PARTIALLY CLOSED** — Ismail Benamira confirmed individual operator and supplied correspondence address (309 Richmond Rd, Ottawa, ON K1Z 6X6, Canada); verify authorized use/deliverability, actual place of business and registration position |
| G5-02 | Set free-trial / paid model and actual customer-facing terms | Founder confirms **10-day free trial followed by paid access**; document start date, price/currency, customer authorization, cancellation, renewal, tax and data/access at trial end; implement billing/trial restriction before advertising it as working | **PARTIALLY CLOSED — updated 30 November 2026:** commercial decisions approved: 240-hour trial from verified onboarding, no card or automatic conversion; CAD 99/month first 12 paid months for first 10 external paying companies, then CAD 149/month; standard CAD 149/month; both plans 50 records, monthly cancellation before renewal, no setup or annual commitment; no routine refunds for used periods except legal requirements or billing errors. Founder reports small-supplier eligibility and no GST/HST registration; actual Stripe tax setting unverified. Production internal onboarding, allocation exclusion and roster cap tested; latest regression and deployment audit passed (commit 1c589fa). Live checkout disabled; legal publication, access enforcement, tax configuration and genuine payment acceptance outstanding. |
| G5-03 | Approve current Privacy Notice and Terms; ensure truthful data categories, regions, contact details, rights, no unimplemented 30-day promise | Final approved version, date, reviewer and links to accessible live pages | **OPEN**; website has staged, unapproved components |
| G5-04 | Review DPA/security schedule where applicable to business employee records, and make acceptance/contracting process functional | Signed/agreed DPA when needed; accepted Terms version and audit evidence | **OPEN** |
| G5-05 | Verify Cloudflare, Supabase, Google Gemini contract/data terms, processing locations, access/logging, AI retention/training, backups and subprocessors | Account-level terms, approved register with date/URLs/screenshots and transfer assessment | **OPEN**; project database region EU North does not establish all processing geographies |
| G5-06 | Implement and rehearse access, correction, export and deletion workflow for current per-login roster; document Auth/lead/provider-backup limits | Synthetic-account end-to-end dry run; minimal case receipt and scoped deletion/return confirmation | **OPEN**; individual-row deletion exists, wider verified request path untested |
| G5-07 | Document and operate retention/cleanup schedule for saved rosters, leads, hashed rate-limit rows, incident records and backups | Actual schedule with named owner, review cadence, verified manual or automated procedure; supplier limits | **OPEN**; no reliable organization-level automated deletion |
| G5-08 | Rehearse security/privacy incident procedure and verify mailbox MFA, admin access restrictions, backup incident contact, recovery and notification triage | Incident tabletop log and current contact list; no secrets or real personal data copied into GitHub | **OPEN** |
| G5-09 | Verify early-access collection wording and promotional outreach compliance, including CASL basis, sender identity and unsubscribe for commercial marketing | Actual form/notice check, consent evidence and functioning unsubscribe process if marketing is sent | **OPEN** for promotional messaging; lead sign-up flow previously tested |
| G5-10 | Legal/privacy scope review for customer and worker jurisdictions and meaningful customer notice/authority for employee information | Signed review and customer onboarding criteria; any jurisdiction-specific notices | **OPEN** |
| G5-11 | Final privacy acceptance test against deployed pages and authenticated flows without real employee data | Evidence log: live Privacy/Terms link, mobile refresh, Terms acceptance, AI disclosure, lead notice, request intake and test case | **OPEN** |
| G5-12 | Founder/operator release decision, owner sign-off and exceptions | Date, named approver, reviewed version, release mode, decision | **OPEN** |

## Fast closure sequence (no unnecessary engineering)

**Business inputs from founder:** operator confirmed as Ismail Benamira, acting individually (16 November 2026); correspondence address supplied (309 Richmond Rd, Ottawa, ON K1Z 6X6, Canada), but authority to receive correspondence there, actual place of business and registration requirements still to verify; MVP approved business model is 10 days free, no card at signup and no automatic paid conversion; paid access requires affirmative purchase. Founding pricing approved at CAD 99/month (first 10 paying customers, first 12 paid months); cancellation implementation, subsequent price agreement, tax/refund terms, expiry/data handling and implementation remain unconfirmed; intended first customer/worker locations; whether real identifiable employee uploads are to be enabled immediately. Do not include private home address in public GitHub or commit legal PII before the user approves it.

**Vendor proof:** capture applicable account dashboard/terms in an access-restricted location; verify actual live Cloudflare AI provider secret without exposing it; confirm processing and backup language. Only update the public notice from verified facts.

**Operational proof:** conduct fictional user privacy request drill, restricted support mailbox check, authorization test, incident tabletop and deletion/retention review. The future 30-day company-account closure policy stays deferred and cannot be represented as delivered.

**Publish last:** finalize legal copy with real contracting identity; perform appropriate professional review and founder approval; only then activate public /privacy and /terms and record Terms acceptance before allowing real customer roster onboarding.

## Verification rules
- GitHub draft files and checkboxes alone never prove actual operational compliance.
- Never upload actual employee rosters, private service addresses, raw API keys, vendor secret settings or personal incident details to GitHub.
- Do not alter Supabase production Auth users, employee rows or organizations to rehearse deletion.
- Avoid promising automatic 30-day company closure, zero-retention AI or Canadian-only data residency.
- Update this ledger **only** when closure evidence exists; keep a release-specific summary of accepted risks and dated approver.

## Official guidance considered
- OPC PIPEDA accountability: https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/the-personal-information-protection-and-electronic-documents-act-pipeda/p_principle/principles/p_accountability/
- OPC fair information principles: https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/the-personal-information-protection-and-electronic-documents-act-pipeda/p_principle/
- CRTC CASL FAQs: https://crtc.gc.ca/eng/com500/faq500.htm

**Sign-off:** legal operator Ismail Benamira (individual founder; correspondence address supplied, not verified) · Counsel/privacy review [PENDING] · Operational approver [PENDING] · Release decision [NO-GO for identifiable roster].
## Commercial preparation checkpoint — 30 November 2026
- Production deployment and regression passed at 1c589fa. Read-only production database check: one internal billing account, one current trial, zero allocated offers, zero active subscriptions, zero founding reservations, six existing roster records.
- Founder confirmed live portal end-of-period cancellation, tax configuration and temporary webhook disablement. Dashboard confirmations are founder-reported; no live payment acceptance performed.
- Non-charging commercial preparation checkpoint complete. Commercial activation remains pending legal/privacy approval, deferred security remediation, access enforcement and genuine payment acceptance. No live checkout authorized.

## Privacy operational checkpoint — 30 November 2026
Founder confirmed completion of the requested fictional employee CSV export, correction, re-export and deletion/refresh browser rehearsal. Interpreted as passing all three tests; founder-reported, not independently observed. Previous owner isolation evidence remains applicable. G5-06 remains partial: verified whole-account closure, secure request intake and provider retention limitations remain untested. No change to employee name fields or AI integration. Founder confirmed correspondence authorization, unregistered individual operation and monitored MFA-protected privacy mailbox. Unpaid Gemini real-data processing restriction remains unresolved.

## Consolidated release review — 30 November 2026 (supersedes older status descriptions)
- G5-01 partial: founder confirmed authorized correspondence and individual unregistered operation; actual place of business and registration position remain to establish.
- G5-02 noncharging preparation complete; founder confirmed tax settings; live entitlement and genuine payment acceptance outstanding.
- G5-03/04 drafts updated for Stripe and deployed single-owner closure; staged snapshots synchronized; counsel review, final terms acceptance and DPA execution outstanding.
- G5-05 vendor diligence remains open, including applicable AI data-use terms and supplier retention/transfer evidence.
- G5-06/07 partial: founder-reported export/correction/deletion passed; production closure rollback and isolated concurrency tests passed; Cloudflare deployment founder-confirmed, postmerge CI passed. Authenticated REST and Stripe-session rehearsal, retention schedule and backup limits remain open.
- G5-08 partial: mailbox monitoring/MFA founder-confirmed; incident tabletop, escalation and access review outstanding.
- G5-09 early-access technical controls passed; marketing consent/opt-out and notice acceptance outstanding.
- G5-10/11/12 qualified legal review, live notice and agreement acceptance, final operational verification and founder release decision outstanding.
- No real customer closure or live payment performed. Identifiable-roster launch remains NO-GO pending blockers. No employee-name or AI feature changes authorized by this review.
