# Gate 5 incident tabletop — 30 November 2026
Status: desk-based design review only; founder execution pending.
Owner: founder/privacy officer.

| Synthetic scenario | Expected response | Acceptance evidence |
|---|---|---|
| Customer reports another company's roster visible | Stop affected access, preserve minimal logs, assess scope, investigate RLS, assess notification, test isolation before restore | Founder identifies containment controls and escalation route |
| Suspected unauthorized AI disclosure | Suspend affected AI endpoint, identify provider and affected categories, contact provider, assess notification | Founder identifies feature cutoff and provider contact |
| Unauthorized closure request | Reject request, preserve minimal evidence, verify authority through independent channel | No deletion; case recorded |
| Lost admin access | Use approved recovery and MFA recovery procedures; contact vendor; do not share credentials | Founder confirms recovery route without exposing recovery codes |

Where PIPEDA applies, assess real risk of significant harm, report and notify as required, and retain records of every breach of security safeguards for at least 24 months from determination. Assess other applicable obligations separately.

Private tracker fields: case reference, discovery date/time, category, affected systems, scope, containment, notification assessment, decision owner, next review, resolution, evidence location. No personal data or credentials in public GitHub. Use an existing access-restricted local or cloud document with MFA; no new paid service required.

Founder rehearsal: explain the first response to the cross-account scenario, identify actual Cloudflare/Supabase controls and vendor support routes, confirm private tracker and recovery access. Do not execute destructive controls in production. Record actual rehearsal date and result privately. Backup authorized contact remains unassigned unless confirmed. No claim of tested operational response until founder rehearsal is completed.

## Founder readiness confirmation — 30 November 2026
Founder explicitly confirmed all five readiness checks: Cloudflare and Supabase administrator access, vendor support contact knowledge, ability to temporarily suspend an affected service, secure private privacy/incident record location, and administrator recovery capability. This closes the founder readiness checklist, not a live containment or recovery exercise. Scenario-specific response walkthrough, backup authorized contact and applicable notification review remain outstanding. No production interruption or personal data disclosure performed.
