begin;
alter table public.founding_schedule_bindings add column consent_version text not null check(length(trim(consent_version))>0), add column consent_sha256 text not null check(consent_sha256 ~ '^[0-9a-f]{64}$'), add column consent_at timestamptz not null, add column price_id text not null check(price_id ~ '^price_[A-Za-z0-9]+$'), add constraint founding_consent_before_start check(consent_at<=expected_start);
select count(*) as bindings from public.founding_schedule_bindings;
commit;