# Encrypted production backups on Supabase Free

## Proposed setup

Keep the production database on Supabase Free in Stockholm. Back up to a dedicated, private Cloudflare R2 Standard bucket restricted to the EU jurisdiction. Encrypt each export on an approved trusted host before upload using an OpenPGP public key. Keep the matching private key and its protected recovery copy under OrbitalHR control, separate from Cloudflare and the automated exporter.

Use a daily encrypted backup with a rolling seven-day expiration as the proposed policy. Budget for eight daily objects when estimating peak storage because R2 typically removes expired objects within 24 hours. Monitor aggregate storage across the account. R2 Standard includes 10 GB-month per month at no charge, plus free operation allowances. Usage beyond those allowances can incur fees and account activation can require payment setup.

Disable public access, including public development URLs and custom domains. Keep the bucket scoped to backup objects. Use a bucket-scoped credential for the export process and separate access for recovery and administration where supported. Upload only encrypted artifacts and ciphertext digests. Keep production dump contents, database passwords and private keys out of the application, repository and chat.

## Export and restore

The [backup script](../scripts/orbitalhr-r2-backup.sh) captures the `public`, `auth`, `storage`, `privacy_operations`, and `company_enrollment` schemas in a single PostgreSQL snapshot and streams the custom-format archive into OpenPGP encryption. It stops if Supabase Storage contains blobs, because database exports only contain their metadata. Use the Supabase restore procedure to recreate applicable roles and service settings and to restore platform-managed schemas. Keep any separately exported custom-role definitions encrypted and test the restore order with the application migrations.

For each backup, verify the encrypted object's checksum after download, record when it was generated and track its expiration. Take a restore sample into a network-isolated PostgreSQL environment. Verify data and permission checks, reapply recorded deletions and revocations, and reconcile Stripe state before exposing restored data to the application. Keep restore logs free of employee details.

The fictional PostgreSQL 17 export survived the R2 round trip byte for byte. The downloaded object decrypted successfully and both fictional rows restored in an isolated database. The operator reported that the private EU bucket and seven-day deletion rule were configured. The scheduled export and production key custody are still pending.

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

An AWS EC2 runner can use an encrypted root EBS volume and encrypted attached volumes. Prefer an approved EU region for the runner. If the account only supports another region, confirm the processing location in the security schedule before using it for production data. Review EC2 and EBS cost before launching the instance.

The backup command requires TLS certificate and hostname verification for PostgreSQL. Only ciphertext is staged on disk, and uploads are verified before the service reports success.

## Sources

- [Supabase backup and restore](https://supabase.com/docs/guides/platform/backups)
- [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [Cloudflare R2 data locations and jurisdictions](https://developers.cloudflare.com/r2/reference/data-location/)
- [Cloudflare R2 object lifecycle rules](https://developers.cloudflare.com/r2/buckets/object-lifecycles/)
