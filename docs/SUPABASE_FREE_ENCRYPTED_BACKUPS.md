# Encrypted production backups on Supabase Free

## Proposed setup

Keep the production database on Supabase Free in Stockholm. Back up to a dedicated, private Cloudflare R2 Standard bucket restricted to the EU jurisdiction. Encrypt each export on an approved trusted host before upload using an OpenPGP public key. Keep the matching private key and its protected recovery copy under OrbitalHR control, separate from Cloudflare and the automated exporter.

Use a daily encrypted backup with a rolling seven-day expiration as the proposed policy. Budget for eight daily objects when estimating peak storage because R2 typically removes expired objects within 24 hours. Monitor aggregate storage across the account. R2 Standard includes 10 GB-month per month at no charge, plus free operation allowances. Usage beyond those allowances can incur fees and account activation can require payment setup.

Disable public access, including public development URLs and custom domains. Keep the bucket scoped to backup objects. Use a bucket-scoped credential for the export process and separate access for recovery and administration where supported. Upload only encrypted artifacts and ciphertext digests. Keep production dump contents, database passwords and private keys out of the application, repository and chat.

## Export and restore

Use the documented Supabase backup procedure for required production roles, schemas and data, including Auth, closure and legal evidence. Include Storage objects if the application begins storing any. Generate each database snapshot consistently. Treat the restore order and any provider-owned schema exclusions as part of the tested procedure. On the trusted export host, stream the dump into public-key encryption when practical. Validate every command and refuse to upload a partial backup.

For each backup, verify the encrypted object's checksum after download, record when it was generated and track its expiration. Take a restore sample into a network-isolated PostgreSQL environment. Verify data and permission checks, reapply recorded deletions and revocations, and reconcile Stripe state before exposing restored data to the application. Keep restore logs free of employee details.

The local rehearsal exported a fictional PostgreSQL 17 roster, encrypted it using an encryption-only public key, verified the ciphertext checksum, decrypted it on the recovery side and matched the restored rows. The cloud bucket, recurring job, lifecycle rule and recovery key custody still require an approved destination and a deployed restore rehearsal before accepting real employee records.

## Sources

- [Supabase backup and restore](https://supabase.com/docs/guides/platform/backups)
- [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [Cloudflare R2 data locations and jurisdictions](https://developers.cloudflare.com/r2/reference/data-location/)
- [Cloudflare R2 object lifecycle rules](https://developers.cloudflare.com/r2/buckets/object-lifecycles/)
