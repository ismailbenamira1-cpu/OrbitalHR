# OrbitalHR self-service commercial security schedule

Version commercial-dpa-2026-12-09-v3. Review copy.

Production evidence reviewed on 10 December 2026. Customer signature awaits the outstanding retention and transfer evidence below. The execution record supplies the customer’s legal name and address, signatory’s name and role, verified work email, signed document versions, and signing date.

## Processing and access

OrbitalHR provides one owner-scoped roster account per enrolled company, with up to 50 monitored employee records. The company provides its worker notices and authorizes the records it supplies. The service uses the supported work, travel and screening fields. Commercial screening uses OrbitalHR’s deterministic rules. Employee roster contents do not go to external generative AI, Stripe billing or Brevo authentication email.

| Provider | Scope and evidence |
| --- | --- |
| Supabase | Authentication and database hosting. The production project is in Stockholm (eu-north-1) and the organization is on Free. The Free plan documents one day for API and Postgres logs and excludes the managed daily backups offered on paid plans. OrbitalHR chose to stay on Free for now. An operator-generated export follows its actual storage and disposal arrangements. Supabase Pro was considered as a future option with seven days of managed daily backups. [Supabase DPA](https://supabase.com/legal/customer-resources/data-processing-addendum) · [Backup documentation](https://supabase.com/docs/guides/platform/backups) |
| Cloudflare | Pages, hosting and security services, including Turnstile. The observed account had no Logpush jobs. Cloudflare documents 24 hours of Zero Trust Free Access authentication logs and 18 months of administrator activity logs. Cloudflare processes edge requests and operational metadata across its network. The private R2 bucket uses the EU jurisdiction for encrypted backup objects. The operator confirmed a seven-day lifecycle rule. An encrypted production backup was uploaded, downloaded, matched byte for byte and restored on 10 December 2026. [Cloudflare DPA](https://www.cloudflare.com/cloudflare-customer-dpa/) |
| Brevo | Auth email delivery, including recipient addresses and delivery metadata. The account has one-month transactional log retention and disables new message previews. Brevo confirmed that click tracking rewrites authentication links on this account. The staging sign-in completed with this configuration. [Brevo terms and DPA](https://www.brevo.com/legal/termsofuse/) |
| Stripe | Subscription Checkout, payment processing, customer billing and invoicing. Customers use Stripe-hosted Checkout, and the roster is excluded from the billing integration. The live CAD 99 and CAD 149 monthly prices were verified using the Stripe catalogue. [Stripe DPA](https://stripe.com/legal/dpa) |
| Amazon Web Services | Backup processing runs on EC2 in US East (Ohio), `us-east-2`. The operator verified that the runner’s root EBS volume is encrypted and configured SSH access from the operator’s IP. The production service completed a verified export on 9 December 2026 and its daily timer is enabled. [AWS GDPR resources and DPA](https://aws.amazon.com/compliance/gdpr-center/) |

AWS Service Terms section 1.14.1 incorporates the AWS Data Processing Addendum when AWS processes Customer Data. Section 1.14.3 incorporates the EU Standard Contractual Clauses when the GDPR applies and the transfer meets that section’s conditions. The AWS terms and this schedule describe different parts of the transfer assessment. OrbitalHR still needs to confirm the agreement covering its AWS account and the safeguards applicable to its backup processing in Ohio. [AWS Service Terms, section 1.14](https://aws.amazon.com/service-terms/)

The founder confirmed the supplier terms and DPAs recorded in the vendor register for the previously reviewed accounts. [Vendor register](../../GATE5_VENDOR_SUBPROCESSOR_REGISTER_DRAFT.md) · [Account evidence](../../GATE5_LAUNCH_SIGNOFF_LEDGER.md#privacy-operations-checkpoint--8-december-2026)

## Data handling

The application uses signed-in access and owner-scoped database policies. OrbitalHR supports individual row deletion and scoped operator closure. The production closure operation erases the active roster and preserves a restricted closure marker. It does not remove the Supabase Auth user. The target for deleting an active roster after verified single-owner closure is within 30 calendar days, subject to applicable holds and earlier legal deadlines. Backups, authentication records, financial records and provider logs follow their own retention schedules. The incident and privacy contact is Ismail Benamira at ismailbenamira1@gmail.com.

## Backup processing and international transfers

The primary database remains in Stockholm, Sweden. The Ohio runner reads the authorized PostgreSQL snapshot over TLS with hostname and certificate verification. Employee records are handled in memory in the United States while the export is encrypted. The runner streams the dump through OpenPGP without writing a plaintext dump to disk. The plan requires encrypted root and attached EBS volumes, access limited to backup operators and scoped credentials. The runner holds the verified encryption public key. OrbitalHR holds the private recovery key in a separate encrypted container.

The job uploads only ciphertext over HTTPS to the private EU R2 bucket, then downloads the object and compares its bytes before reporting success. The daily objects expire under the seven-day lifecycle policy. The runner removes local ciphertext after processing. Recovery will use an isolated environment, with recorded deletions and revocations reapplied before restoring access.

The daily backup schedule is active. On 10 December 2026, OrbitalHR downloaded its separately encrypted recovery-key copy from private off-site storage, verified the checksum, and used the recovered key to decrypt a corrected production archive. An isolated PostgreSQL instance on the encrypted Ohio host restored all seven covered schemas. Roster access controls and operator privileges passed verification. The temporary database was removed after the test. The first timer-triggered result and confirmation of applicable AWS terms and transfer safeguards remain to be recorded.

## Evidence to complete before publishing this schedule

| Evidence | Verify and record before enabling signatures |
| --- | --- |
| Operator-managed exports | The [R2 EU backup procedure](../../SUPABASE_FREE_ENCRYPTED_BACKUPS.md) uses client-side encryption and seven-day expiration. Record the first timer-triggered result. The production restore and off-site recovery-key copy were verified on 10 December 2026. |
| Authentication and closure | Confirm how long closed-account identifiers, login records and sessions remain in Supabase Auth or operator records, and who reviews or removes them. Capture the configured settings and the retention policy separately. |
| Billing records | Record the OrbitalHR schedule for customer billing and accounting records and the Stripe account evidence for any fixed provider retention term. Explain legally required exceptions and Stripe’s independent processing where applicable. |
| International processing | Record the account-level AWS agreement and the safeguards that apply to the Ohio backup workflow. Confirm the applicable provider locations and transfer arrangements for other operational data. |
| Signature package | Publish the customer-ready DPA and this schedule with synchronized version IDs and hashes. Register the exact documents with the updated Terms and Privacy Notice before opening enrollment. |

The founder confirmed that Brevo remains the authentication email sender with its existing tracking behavior and deferred Cloudflare and Brevo administrator two-factor authentication. This decision is recorded separately from the provider retention and transfer evidence.
