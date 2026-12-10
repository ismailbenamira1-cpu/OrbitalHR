# OrbitalHR commercial security schedule

Version commercial-dpa-2026-12-09-v3. This schedule forms part of the OrbitalHR commercial Data Processing Agreement. The online execution record identifies the customer, authorized representative, document versions and signing date.

## Processing and access

OrbitalHR provides an owner-scoped employee roster and mobility screening service. The customer determines its authorized workforce purposes and gives required worker notices before entering employee records. OrbitalHR uses internal rules for commercial roster screening. Stripe and Brevo receive account or billing information relevant to their services. They do not receive employee roster contents through the integration.

## Providers and locations

| Provider | Service and processing |
| --- | --- |
| Supabase | Authentication and PostgreSQL hosting. The production database is hosted in Stockholm, Sweden. Supabase publishes one day of API and Postgres log retention for the Free plan. [Supabase DPA](https://supabase.com/legal/customer-resources/data-processing-addendum) |
| Cloudflare | Pages hosting, security, Turnstile and operational metadata. Cloudflare's network may process service metadata outside the primary database region. The private R2 bucket stores encrypted backups within Cloudflare’s EU jurisdiction. Cloudflare publishes 24 hours of Access authentication log retention on Zero Trust Free and 18 months of administrator activity log retention. [Cloudflare DPA](https://www.cloudflare.com/cloudflare-customer-dpa/) |
| Brevo | Transactional authentication email and delivery metadata. Configured transactional log retention is one month. New message previews are disabled. Authentication links can be rewritten for click tracking. [Brevo terms and DPA](https://www.brevo.com/legal/termsofuse/) |
| Stripe | Hosted Checkout, billing, customer payment metadata and invoices. Stripe processes information under the roles and retention obligations applicable to its services. [Stripe DPA](https://stripe.com/legal/dpa) |
| AWS | The Ohio EC2 runner reads the Stockholm snapshot over TLS with server certificate and hostname verification. Data is processed in memory in the United States before backup encryption and upload. The runner uses encrypted EBS and operator-restricted access. [AWS Service Terms](https://aws.amazon.com/service-terms/) |

The AWS Customer Agreement and Service Terms govern the Ohio runner. AWS Service Terms section 1.14 incorporates AWS's Data Processing Addendum for Customer Data and the applicable Standard Contractual Clauses when the conditions of section 1.14.3 are met. Supplier arrangements and applicable transfer safeguards govern other operational processing. OrbitalHR uses verified TLS, encrypted storage and scoped access for the backup workflow.

## Retention and recovery

Verified single-owner closure blocks access and deletes the active roster. The active roster deletion target is 30 calendar days, or earlier where applicable law requires. Closing an account leaves the Supabase Auth record and restricted closure marker. Those records are used for account security, closure verification and applicable legal obligations. They currently have no automatic expiry. The privacy contact handles requests to review retention or delete eligible records.

OrbitalHR retains required billing and accounting records for the periods applicable under tax and accounting laws. Stripe applies separate retention rules to records it holds for its services and legal obligations. Verified requests, incident evidence and any applicable legal holds are handled through restricted operator access.

The automated backup runner holds the public encryption key and writes only encrypted archives. It uploads them to private EU R2 storage and verifies each upload by read-back. Daily encrypted archives are subject to the seven-day bucket lifecycle rule. OrbitalHR keeps the decryption key in a protected VeraCrypt container and keeps a separately encrypted recovery copy in private off-site storage. Daily backup execution and an isolated restore of a production archive using the recovered key were verified on 10 December 2026. Any production recovery must reapply verified deletions and revocations before restored data becomes accessible.

Privacy and incident contact: Ismail Benamira at ismailbenamira1@gmail.com.
