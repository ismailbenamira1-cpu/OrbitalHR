-- Applied to OrbitalHR-Staging; not production.
create extension if not exists btree_gist with schema extensions;
set local search_path = pg_catalog,extensions;
alter table billing_schedule_private.scheduled_paid_evidence add constraint scheduled_paid_evidence_no_overlap exclude using gist (attempt_id with =, tstzrange(coverage_start,coverage_end,'[)') with &&);
