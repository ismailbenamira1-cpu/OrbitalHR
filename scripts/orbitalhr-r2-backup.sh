#!/usr/bin/env bash
# Run on the approved Linux backup host with PostgreSQL 17 client tools.
set -euo pipefail
umask 077

: "${ORBITAL_BACKUP_PG_SERVICE:?Set the libpq service name}"
: "${ORBITAL_BACKUP_R2_ENDPOINT:?Set the private EU R2 endpoint}"
: "${ORBITAL_BACKUP_RECIPIENT:?Set the verified OpenPGP public-key fingerprint}"
: "${ORBITAL_BACKUP_GPG_HOME:?Set the public-key-only GnuPG directory}"
: "${ORBITAL_BACKUP_WORK_DIR:?Set the private scratch directory on encrypted storage}"

if [[ ! $ORBITAL_BACKUP_PG_SERVICE =~ ^[a-zA-Z0-9_-]+$ ||
      ! $ORBITAL_BACKUP_R2_ENDPOINT =~ ^https://[a-f0-9]{32}\.eu\.r2\.cloudflarestorage\.com$ ||
      ! $ORBITAL_BACKUP_RECIPIENT =~ ^[a-fA-F0-9]{40}$ ]]; then
  echo 'Invalid PostgreSQL service, EU R2 endpoint or OpenPGP fingerprint.' >&2
  exit 1
fi

bucket=orbitalhr-encrypted-backups
connection="service=$ORBITAL_BACKUP_PG_SERVICE sslmode=verify-full"
s3=(aws --no-cli-pager --endpoint-url "$ORBITAL_BACKUP_R2_ENDPOINT" --region auto s3api)
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required

exec 9>"$ORBITAL_BACKUP_WORK_DIR/backup.lock"
if ! flock -n 9; then
  echo 'A backup is already running on this host.' >&2
  exit 1
fi
scratch=$(mktemp -d "$ORBITAL_BACKUP_WORK_DIR/run.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT

# The application currently stores no blobs. Extend the backup before enabling them.
storage_objects=$(psql --dbname="$connection" --no-password -X -qAt -v ON_ERROR_STOP=1 \
  -c 'select count(*) from storage.objects')
if [[ $storage_objects != 0 ]]; then
  echo 'Supabase Storage objects need a separate backup. No snapshot was uploaded.' >&2
  exit 1
fi

# Use one snapshot for related application, authentication, and legal records.
# The job never writes an unencrypted dump to disk.
timestamp=$(date -u +'%Y%m%dT%H%M%SZ')
name="orbitalhr-$timestamp-${scratch##*.}.dump.gpg"
ciphertext="$scratch/$name"
pg_dump --dbname="$connection" --no-password --format=custom \
  --schema=public --schema=auth --schema=storage --schema=privacy_operations \
  --schema=company_enrollment --schema=orbital_employee_pilot --schema=orbital_internal |
  gpg --homedir "$ORBITAL_BACKUP_GPG_HOME" --batch --no-tty --trust-model always \
    --recipient "$ORBITAL_BACKUP_RECIPIENT" --encrypt --output "$ciphertext"

test -s "$ciphertext"
checksum=$(sha256sum "$ciphertext" | cut -d ' ' -f 1)
key="daily/$name"
"${s3[@]}" put-object --bucket "$bucket" --key "$key" --storage-class STANDARD \
  --body "$ciphertext" --content-type application/octet-stream --metadata "sha256=$checksum" >/dev/null
"${s3[@]}" get-object --bucket "$bucket" --key "$key" "$scratch/downloaded.gpg" >/dev/null
cmp -- "$ciphertext" "$scratch/downloaded.gpg"
printf 'Verified encrypted backup %s with SHA-256 %s\n' "$key" "$checksum"
