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
