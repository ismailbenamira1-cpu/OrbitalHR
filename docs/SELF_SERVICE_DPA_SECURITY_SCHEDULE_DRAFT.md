# OrbitalHR self-service commercial security schedule

Draft for release review, 9 December 2026. The execution record supplies the customer’s legal name and address, signatory’s name and role, verified work email, signed document versions, and signing date.

## Processing and access

OrbitalHR provides one owner-scoped roster account per enrolled company, with up to 50 monitored employee records. The company provides its worker notices and authorizes the records it supplies. The service uses the supported work, travel and screening fields. Commercial screening uses OrbitalHR’s deterministic rules. Employee roster contents do not go to external generative AI, Stripe billing or Brevo authentication email.

| Provider | Confirmed scope and evidence |
| --- | --- |
| Supabase | Authentication and database hosting. The production database and its database backups are assigned to Stockholm (eu-north-1). The Free plan documents one day of API and Postgres log retention. |
| Cloudflare | Pages, hosting and security services, including Turnstile. The observed account had no Logpush jobs. Cloudflare documents 24 hours of Zero Trust Free Access authentication logs and 18 months of administrator activity logs. |
| Brevo | Auth email delivery, including recipient addresses and delivery metadata. The account has one-month transactional log retention and disables new message previews. Brevo confirmed that click tracking rewrites authentication links on this account. The staging sign-in completed with this configuration. |
| Stripe | Subscription Checkout, payment processing, customer billing and invoicing. Customers use Stripe-hosted Checkout, and the roster is excluded from the billing integration. |

The founder confirmed that the supplier terms and DPAs recorded in the vendor register apply to these accounts. See the [vendor register](GATE5_VENDOR_SUBPROCESSOR_REGISTER_DRAFT.md) and [account evidence](GATE5_LAUNCH_SIGNOFF_LEDGER.md#privacy-operations-checkpoint--8-december-2026).

## Data handling

The application uses signed-in access and owner-scoped database policies. OrbitalHR supports individual row deletion and scoped operator closure. The target for deleting an active roster after verified single-owner closure is within 30 calendar days, subject to applicable holds and earlier legal deadlines. Backups, authentication records, financial records and provider logs follow their own retention schedules. The incident and privacy contact is Ismail Benamira at ismailbenamira1@gmail.com.

## Evidence to complete before publishing this schedule

Record provider processing locations and applicable transfers for operational data outside the primary database region. Record actual production backup retention, auth record retention and live Stripe billing retention. Record the founder’s release decision for the disclosed Brevo tracking and deferred administrator MFA. Confirm the customer-facing wording against the approved DPA before publishing the final version and storing its fingerprint in the signing register.
