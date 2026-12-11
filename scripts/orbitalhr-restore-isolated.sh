#!/usr/bin/env bash
set -euo pipefail
umask 077

archive=${1:?Pass the absolute path to the decrypted PostgreSQL archive on verified encrypted storage}
[[ "$archive" == /* && -f "$archive" ]] || { echo 'Archive path must identify a regular file.' >&2; exit 1; }

# Force this machine's Docker daemon. Never restore to a remote context.
local_docker() {
  env -u DOCKER_HOST -u DOCKER_CONTEXT docker --host=unix:///var/run/docker.sock "$@"
}
image='postgres@sha256:f9cf3e1f0066f0eb0c48707d864f0ac5941e9ff454a072077d97a4d278d07d73'
container=''
scratch=$(mktemp -d "$(dirname -- "$archive")/orbital-restore-report.XXXXXXXX")
cleanup() {
  if [[ -n "$container" ]]; then local_docker rm -f "$container" >/dev/null || return 1; fi
}
trap cleanup EXIT

local_docker image inspect "$image" >/dev/null 2>&1 || local_docker pull "$image" >/dev/null
container=$(local_docker run --detach --network none --log-driver none \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev,size=384m \
  --env POSTGRES_HOST_AUTH_METHOD=trust "$image")
[[ $(local_docker inspect --format '{{.HostConfig.NetworkMode}} {{index .HostConfig.Tmpfs "/var/lib/postgresql/data"}}' "$container") == 'none rw,nosuid,nodev,size=384m' ]]

for attempt in {1..30}; do
  if local_docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
db() {
  local_docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -U postgres "$@"
}
db -d postgres > "$scratch/bootstrap.log" 2>&1 <<'SQL'
DO $roles$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY[
   'anon','authenticated','authenticator','cli_login_postgres','dashboard_user','pgbouncer',
   'service_role','supabase_admin','supabase_auth_admin','supabase_etl_admin',
   'supabase_privileged_role','supabase_read_only_user','supabase_realtime_admin',
   'supabase_replication_admin','supabase_storage_admin'
  ] LOOP
    EXECUTE format('CREATE ROLE %I NOLOGIN', role_name);
  END LOOP;
END
$roles$;
CREATE DATABASE orbitalhr_restore TEMPLATE template0;
SQL
db -d orbitalhr_restore >> "$scratch/bootstrap.log" 2>&1 <<'SQL'
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION pg_stat_statements WITH SCHEMA extensions;
SQL

local_docker exec -i "$container" pg_restore --list < "$archive" > "$scratch/archive-list.log" 2> "$scratch/restore.log"
# template0 already contains public and its base ACL. Leave that schema in
# place, then apply any recorded ACL changes and all the archived objects.
sed -E '/^[0-9]+; [0-9]+ [0-9]+ SCHEMA - public /s/^/;/' \
  "$scratch/archive-list.log" > "$scratch/archive-restore-list.log"
local_docker exec -i "$container" sh -c 'umask 077; cat > /tmp/orbital-restore.list' < "$scratch/archive-restore-list.log"

# Keep privileges from this archive. Source owners are deliberately remapped to
# the isolated local restorer. Cluster-level credentials are never imported.
if ! local_docker exec -i "$container" pg_restore -U postgres --exit-on-error \
     --no-owner --no-publications --no-subscriptions --no-tablespaces \
     --use-list=/tmp/orbital-restore.list --dbname=orbitalhr_restore < "$archive" >> "$scratch/restore.log" 2>&1; then
  echo "RESTORE_FAILED. Detailed logs are on encrypted storage at $scratch."
  exit 1
fi
db -d orbitalhr_restore -A -t <<'SQL'
BEGIN READ ONLY;
DO $check$
BEGIN
  IF (SELECT count(*) FROM pg_namespace WHERE nspname IN ('public','auth','storage','privacy_operations','company_enrollment',
       'orbital_employee_pilot','orbital_internal')) <> 7
     OR to_regclass('auth.users') IS NULL
     OR to_regclass('public.employee_rosters') IS NULL
     OR to_regclass('public.legal_acceptances') IS NULL
     OR to_regclass('public.billing_paid_invoices') IS NULL
     OR to_regclass('company_enrollment.executions') IS NULL
     OR to_regclass('orbital_employee_pilot.pilot_approval') IS NULL
     OR to_regclass('orbital_internal.organization_closure_requests') IS NULL
     OR to_regprocedure('orbital_employee_pilot.pilot_status()') IS NULL
  THEN RAISE EXCEPTION 'Expected restored schema or table missing'; END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.employee_rosters'::regclass)
     OR NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='public.employee_rosters'::regclass)
     OR has_function_privilege('authenticated','public.operator_close_roster(uuid)','execute')
     OR has_function_privilege('anon','public.operator_close_roster(uuid)','execute')
  THEN RAISE EXCEPTION 'Restored roster or operator protection failed'; END IF;
END
$check$;
SELECT 'SEVEN_BACKUP_SCHEMAS_RESTORED';
SELECT 'ROSTER_AND_OPERATOR_PROTECTIONS_VERIFIED';
SELECT 'AUTH_USER_COUNT',count(*) FROM auth.users;
SELECT 'ROSTER_ROW_COUNT',count(*) FROM public.employee_rosters;
SELECT 'LEGAL_ACCEPTANCE_COUNT',count(*) FROM public.legal_acceptances;
SELECT 'PAID_INVOICE_COUNT',count(*) FROM public.billing_paid_invoices;
SELECT 'STORAGE_OBJECT_COUNT',count(*) FROM storage.objects;
SET LOCAL ROLE authenticated;
DO $check$
BEGIN
  IF EXISTS(SELECT 1 FROM public.employee_rosters)
  THEN RAISE EXCEPTION 'Authenticated role without a user claim could read roster rows'; END IF;
END
$check$;
RESET ROLE;
SELECT 'NO_UNSCOPED_ROSTER_ACCESS';
ROLLBACK;
SQL
local_docker rm -f "$container" >/dev/null
container=''
echo 'RESTORE_VERIFIED; isolated database removed.'
echo "Private restore logs are at $scratch."
