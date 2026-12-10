# Encrypted production backups on Supabase Free

## Proposed setup

Keep the production database on Supabase Free in Stockholm. Back up to a dedicated, private Cloudflare R2 Standard bucket restricted to the EU jurisdiction. Encrypt each export on an approved trusted host before upload using an OpenPGP public key. Keep the matching private key and its protected recovery copy under OrbitalHR control, separate from Cloudflare and the automated exporter.

Use a daily encrypted backup with a rolling seven-day expiration as the proposed policy. Budget for eight daily objects when estimating peak storage because R2 typically removes expired objects within 24 hours. Monitor aggregate storage across the account. R2 Standard includes 10 GB-month per month at no charge, plus free operation allowances. Usage beyond those allowances can incur fees and account activation can require payment setup.

Disable public access, including public development URLs and custom domains. Keep the bucket scoped to backup objects. Use a bucket-scoped credential for the export process and separate access for recovery and administration where supported. Upload only encrypted artifacts and ciphertext digests. Keep production dump contents, database passwords and private keys out of the application, repository and chat.

## Export and restore

The [backup script](../scripts/orbitalhr-r2-backup.sh) captures the `public`, `auth`, `storage`, `privacy_operations`, `company_enrollment`, `orbital_employee_pilot`, and `orbital_internal` schemas in a single PostgreSQL snapshot and streams the custom-format archive into OpenPGP encryption. It stops if Supabase Storage contains blobs, because database exports only contain their metadata. Use the Supabase restore procedure to recreate applicable roles and service settings and to restore platform-managed schemas. Keep any separately exported custom-role definitions encrypted and test the restore order with the application migrations.

For each backup, verify the encrypted object's checksum after download, record when it was generated and track its expiration. Take a restore sample into a network-isolated PostgreSQL environment. Verify data and permission checks, reapply recorded deletions and revocations, and reconcile Stripe state before exposing restored data to the application. Keep restore logs free of employee details.

The fictional PostgreSQL 17 export survived the R2 round trip byte for byte. The downloaded object decrypted successfully and both fictional rows restored in an isolated database. The operator reported that the private EU bucket and seven-day deletion rule were configured. The production recovery key was generated in a separate encrypted container under the operator’s control. The runner’s public-key encryption passed a fictional R2 upload, download, and decryption test with that key.

On 9 December 2026, the Ohio runner completed one manual production export and a second export through the installed systemd service. Both encrypted objects passed the byte-for-byte R2 read-back check. The daily timer was enabled and showed its first run due at 03:30 UTC on 10 December 2026. The first timer-triggered run is pending separate verification. On 10 December 2026, the first production restore uncovered a missing `orbital_employee_pilot` dependency. The revised exporter includes that schema and `orbital_internal`. The revised production archive generated at 13:52 UTC passed R2 upload, read-back, and operator download integrity checks. The operator recovered the separately encrypted key copy from private off-site storage and verified its checksum. The recovered key decrypted the production archive. An isolated PostgreSQL restore on the encrypted Ohio host recovered all seven schemas, verified roster and operator permissions, and blocked unscoped roster access. The temporary database was removed after the test.

## Install on the approved runner

1. Use an always-on Linux host with encrypted storage, PostgreSQL 17 client tools, GnuPG, and AWS CLI v2. Run as the dedicated `orbitalhr-backup` service account. Generate the production recovery key on a trusted recovery device and store an encrypted recovery copy separately. Import only its public key into the runner's GnuPG directory, verify its fingerprint out of band, and keep the production private key offline.
2. Configure the production connection from the Supabase **Connect** panel. Use the direct connection or session pooler, a verified CA, and a private password file readable only by the service account. Use a separate R2 object credential restricted to read and write in `orbitalhr-encrypted-backups`. Store it in the service account's private AWS credentials file. The script requires the account's EU S3 endpoint and verifies the object by downloading it and comparing its bytes. Keep credential files off the repository and out of chat.
3. Install the script as `/usr/local/bin/orbitalhr-r2-backup` and the [service](../ops/backup/orbitalhr-r2-backup.service) and [timer](../ops/backup/orbitalhr-r2-backup.timer) under `/etc/systemd/system`. Prepare the private state and public-key directories. Populate `/etc/orbitalhr-backup/backup.env` with the following configuration, replacing bracketed placeholders:

   ```ini
   ORBITAL_BACKUP_PG_SERVICE=orbitalhr-production
   ORBITAL_BACKUP_R2_ENDPOINT=https://<account-id>.eu.r2.cloudflarestorage.com
   ORBITAL_BACKUP_RECIPIENT=<verified-40-hex-public-key-fingerprint>
   ORBITAL_BACKUP_GPG_HOME=/var/lib/orbitalhr-backup/gnupg
   ORBITAL_BACKUP_WORK_DIR=/var/lib/orbitalhr-backup
   PGSERVICEFILE=/etc/orbitalhr-backup/pg_service.conf
   PGPASSFILE=/etc/orbitalhr-backup/pgpass
   AWS_SHARED_CREDENTIALS_FILE=/etc/orbitalhr-backup/r2-credentials
   ```

4. Run `systemctl daemon-reload` and start the service once. Check its exit status, the object checksum, and the seven-day bucket rule. Rehearse recovering a fictional backup with the operator-held key before enabling the timer. The timer uses 03:30 UTC daily and catches up a missed run when the host comes back online. Monitor the age of the last verified object and investigate any failed or missed run.

The founder selected a proposed AWS EC2 runner in US East (Ohio), subject to safeguards and cost review. Use an encrypted root EBS volume and encrypted attached volumes. The [security schedule](SELF_SERVICE_DPA_SECURITY_SCHEDULE_DRAFT.md) records the US processing step before upload to the EU bucket.

## Check AWS cost before launch

1. Open AWS **Billing and Cost Management → Credits** and record the remaining balance and expiration. Check the account plan expiration separately because credits may expire at a different time. Credits temporarily offset eligible usage.
2. In [AWS Pricing Calculator](https://calculator.aws/), create an estimate for **Amazon EC2** in **US East (Ohio)**. For an initial estimate, use one Linux **t3.micro**, shared tenancy, On-Demand, running **730 hours per month**. Confirm that this instance type is available to the AWS project before using it in the launch configuration.
3. Add one encrypted **8 GiB General Purpose SSD (gp3)** root volume with default IOPS and throughput. Add the cost of any public IPv4 address the instance will use. One address at the published US$0.005 hourly rate is about US$3.65 across 730 hours before any applicable allowances. Account for projected transfer to R2 and any separately selected networking services. The estimate assumes no NAT gateway or snapshots.
4. Compare the gross monthly estimate with the confirmed eligible credits and expiration. Confirm the ongoing price and chosen configuration before launching. [AWS VPC and IPv4 pricing](https://aws.amazon.com/vpc/pricing/)

The backup command requires TLS certificate and hostname verification for PostgreSQL. Only ciphertext is staged on disk, and uploads are verified before the service reports success.

## Sources

- [Supabase backup and restore](https://supabase.com/docs/guides/platform/backups)
- [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [Cloudflare R2 data locations and jurisdictions](https://developers.cloudflare.com/r2/reference/data-location/)
- [Cloudflare R2 object lifecycle rules](https://developers.cloudflare.com/r2/buckets/object-lifecycles/)
