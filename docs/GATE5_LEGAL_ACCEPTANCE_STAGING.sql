-- Review and test in staging only. No approved releases seeded.
begin;
create table public.legal_releases (
 release_id text primary key,
 terms_sha256 text not null check (terms_sha256 ~ '^[0-9a-f]{64}$'),
 privacy_sha256 text not null check (privacy_sha256 ~ '^[0-9a-f]{64}$'),
 effective_at timestamptz not null,
 approved boolean not null default false
);
create unique index legal_single_approved_release on public.legal_releases (approved) where approved;
create table public.legal_acceptances (
 user_id uuid not null references auth.users(id) on delete restrict,
 organization_id uuid not null references public.organizations(id) on delete restrict,
 release_id text not null references public.legal_releases(release_id) on delete restrict,
 terms_accepted boolean not null check (terms_accepted),
 privacy_acknowledged boolean not null check (privacy_acknowledged),
 accepted_at timestamptz not null default now(),
 primary key(user_id,organization_id,release_id)
);
create table public.legal_dpa_executions (
 organization_id uuid not null references public.organizations(id) on delete restrict,
 dpa_version text not null,
 document_sha256 text not null check(document_sha256 ~ '^[0-9a-f]{64}$'),
 authorized_signatory text not null,
 executed_at timestamptz not null,
 primary key(organization_id,dpa_version)
);
alter table public.legal_releases enable row level security;
alter table public.legal_acceptances enable row level security;
alter table public.legal_dpa_executions enable row level security;
revoke all on public.legal_releases,public.legal_acceptances,public.legal_dpa_executions from public,anon,authenticated,service_role;
-- No client grants, no service grants, no approval or acceptance RPC yet.
-- Operator review required before exposing any access.
commit;
