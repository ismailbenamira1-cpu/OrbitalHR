# Founding-first commercial launch

Founder decision, 9 December 2026. Draft for the future MVP release. Production pricing, enrollment and Checkout settings have not been changed.

| Stage | Customer flow |
| --- | --- |
| Eligible company onboarding | A 240-hour free trial begins with completed company onboarding. The trial requires no card and creates no subscription or automatic charge. |
| Trial signups 1–10 | Each successful eligible external company signup permanently reserves one Founding place. A company keeps its founding place even if it never subscribes. Internal accounts, failed onboarding, and retries consume no place. |
| Founding | CAD $99 per month for up to 12 monthly billing cycles after affirmative subscription consent. The schedule ends after the 12-cycle term and can be cancelled before renewal. |
| Company 11 onward | CAD $149 per month on Standard. |
| After Founding | CAD $149 per month on Standard requires fresh acceptance and a new Checkout. |

## Commercial Terms update for the next immutable release

Replace the allocation language in section 5. The first 10 eligible external companies reserve a Founding place when they complete onboarding and start their free trial. The reservation counts toward the ten even if the company does not subscribe. Founding is CAD $99 per month for up to 12 monthly billing cycles. Standard is CAD $149 per month from the eleventh eligible company onward. The Founding schedule ends at the close of its term. Continuing on Standard requires separate agreement and a new Checkout. Internal accounts do not qualify. Retain the existing no-card 240-hour trial, affirmative paid-consent, caps, applicable taxes and cancellation language.

The published V3 Terms refer to the first ten eligible external paying companies. Keep the signed V3 bytes intact. Publish and activate a new fingerprinted release for the corrected signup rule before enabling the launch.

## Remaining release integration

A finite Founding schedule has been tested in sandbox. The existing live payment implementation accepts Standard only. Keep the launch flags disabled until a live-mode candidate can prove the 12-cycle end, reconciliation, and separately accepted Standard continuation. Founding customers must never be sent through Standard Checkout using an earlier Founding consent.

For enrolled companies, trial or paid entitlement is required for new roster writes and server screening. Existing owner-scoped reading, export and deletion remain available after expiry.
