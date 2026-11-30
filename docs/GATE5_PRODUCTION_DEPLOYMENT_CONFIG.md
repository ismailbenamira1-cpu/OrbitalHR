# Production deployment configuration
Production origin: https://orbitalhr.pages.dev
Production database: https://icqxruzjlnykxvpgzoyh.supabase.co

Pages Production only:
- BILLING_PRODUCTION_SUPABASE_URL: exact production database URL
- BILLING_PRODUCTION_ANON_KEY: production publishable key
- BILLING_PRODUCTION_SERVICE_ROLE_KEY: encrypted production secret key
- STRIPE_LIVE_SECRET_KEY: encrypted live restricted key
- STRIPE_LIVE_WEBHOOK_SECRET: encrypted live endpoint signing secret
- STRIPE_LIVE_PORTAL_CONFIGURATION: verified live bpc_ identifier

Keep all activation flags false until acceptance prerequisites are verified:
BILLING_LIVE_ENABLED
VITE_BILLING_LIVE_ENABLED
BILLING_LIVE_OFFER_ENABLED
BILLING_LIVE_CHECKOUT_ENABLED
BILLING_LIVE_WEBHOOK_ENABLED
BILLING_LIVE_RECONCILIATION_ENABLED
BILLING_LIVE_LIFECYCLE_ENABLED
BILLING_LIVE_PORTAL_ENABLED
BILLING_LIVE_ENFORCEMENT_ENABLED

Worker uses separate production config and separate encrypted STRIPE_LIVE_SECRET_KEY and BILLING_PRODUCTION_SERVICE_ROLE_KEY.
Deploy disabled first. Do not enable until live mode tests, permissions, onboarding and notice process are verified.
Never copy staging credentials to production or expose secret keys through VITE_ variables.
No real payment until legal, privacy, tax, access and operational acceptance.

## Controlled activation runbook (30 November 2026)
- Completed: commercial decisions, internal trial onboarding, internal allocation exclusion, 50-record database cap, sandbox payment/refund evidence, production maintenance connectivity.
- Keep temporary diagnostic retired; delete its Pages and GitHub secrets and disable Worker BILLING_LIVE_CONNECTIVITY_CHECK. Keep live payment flags false until prerequisites below are met.
- Before enabling: publish approved legal/privacy terms and link them in checkout/portal; resolve deferred credential security remediation; confirm tax eligibility and Stripe tax settings; verify production deployment and acceptance tests. Internal accounts cannot buy commercial offers. Do not simulate live payments.
- First enable webhook/reconciliation/lifecycle and Stripe destination together, then portal, then billing UI/offer/checkout for operator-verified external company only. Ensure webhook endpoint and deployment are ready before offering checkout. Enable maintenance with notice operator assigned. Apply roster entitlement policies and AI enforcement only after existing users have been reviewed and notified; preserve read/delete access. Do not globally lock existing users out as part of a test.
- First genuine customer: verify accepted offer, Stripe paid invoice, matching database paid entitlement, roster access and portal cancellation. No payment without customer authorization. If failure, stop new checkout/offers; keep webhook/reconciliation active for outstanding payments and reconcile before resuming.
- Final sign-off requires live acceptance evidence; sandbox evidence alone is insufficient. No claim of legal clearance or production payment readiness until prerequisites are met.
