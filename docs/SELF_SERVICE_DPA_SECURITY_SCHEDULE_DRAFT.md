# OrbitalHR self-service commercial security schedule

Production evidence reviewed on 9 December 2026. Customer signature awaits the outstanding retention and transfer evidence below. The execution record supplies the customer’s legal name and address, signatory’s name and role, verified work email, signed document versions, and signing date.

## Processing and access

OrbitalHR provides one owner-scoped roster account per enrolled company, with up to 50 monitored employee records. The company provides its worker notices and authorizes the records it supplies. The service uses the supported work, travel and screening fields. Commercial screening uses OrbitalHR’s deterministic rules. Employee roster contents do not go to external generative AI, Stripe billing or Brevo authentication email.

| Provider | Confirmed scope and evidence |
| --- | --- |
| Supabase | Authentication and database hosting. The production project is in Stockholm (eu-north-1) and the organization is on Free. The Free plan documents one day for API and Postgres logs and excludes the managed daily backups offered on paid plans. OrbitalHR chose to stay on Free for now. An operator-generated export follows its actual storage and disposal arrangements. Supabase Pro was considered as a future option with seven days of managed daily backups. [Supabase DPA](https://supabase.com/legal/customer-resources/data-processing-addendum) · [Backup documentation](https://supabase.com/docs/guides/platform/backups) |
| Cloudflare | Pages, hosting and security services, including Turnstile. The observed account had no Logpush jobs. Cloudflare documents 24 hours of Zero Trust Free Access authentication logs and 18 months of administrator activity logs. Cloudflare processes edge requests and operational metadata across its network. [Cloudflare DPA](https://www.cloudflare.com/cloudflare-customer-dpa/) |
| Brevo | Auth email delivery, including recipient addresses and delivery metadata. The account has one-month transactional log retention and disables new message previews. Brevo confirmed that click tracking rewrites authentication links on this account. The staging sign-in completed with this configuration. [Brevo terms and DPA](https://www.brevo.com/legal/termsofuse/) |
| Stripe | Subscription Checkout, payment processing, customer billing and invoicing. Customers use Stripe-hosted Checkout, and the roster is excluded from the billing integration. The live CAD 99 and CAD 149 monthly prices were verified using the Stripe catalogue. [Stripe DPA](https://stripe.com/legal/dpa) |

The founder confirmed that the supplier terms and DPAs recorded in the vendor register apply to these accounts. See the [vendor register](GATE5_VENDOR_SUBPROCESSOR_REGISTER_DRAFT.md) and [account evidence](GATE5_LAUNCH_SIGNOFF_LEDGER.md#privacy-operations-checkpoint--8-december-2026).

## Data handling

The application uses signed-in access and owner-scoped database policies. OrbitalHR supports individual row deletion and scoped operator closure. The target for deleting an active roster after verified single-owner closure is within 30 calendar days, subject to applicable holds and earlier legal deadlines. Backups, authentication records, financial records and provider logs follow their own retention schedules. The incident and privacy contact is Ismail Benamira at ismailbenamira1@gmail.com.

## Evidence to complete before publishing this schedule

| Evidence | Verify and record before enabling signatures |
| --- | --- |
| Operator-managed exports | The [proposed R2 EU backup procedure](SUPABASE_FREE_ENCRYPTED_BACKUPS.md) uses client-side encryption and seven-day expiration. Record the approved location, applied lifecycle rule, separate recovery key custody and a deployed restore rehearsal before signing. |
| Authentication and closure | Confirm how long closed-account identifiers, login records and sessions remain in Supabase Auth or operator records, and who reviews or removes them. Capture the configured settings and the retention policy separately. |
| Billing records | Record the OrbitalHR schedule for customer billing and accounting records and the Stripe account evidence for any fixed provider retention term. Explain legally required exceptions and Stripe’s independent processing where applicable. |
| International processing | Identify the applicable subprocessor locations and transfer safeguards for operational data outside the primary Supabase database region. Processor agreements and service-specific lists supply the evidence. |
| Signature package | Publish the customer-ready DPA and this schedule with synchronized version IDs and hashes. Register the exact documents with the updated Terms and Privacy Notice before opening enrollment. |

The founder confirmed that Brevo remains the authentication email sender with its existing tracking behavior and deferred Cloudflare and Brevo administrator two-factor authentication. This decision is recorded separately from the provider retention and transfer evidence.
