-- Staging only. No real cases permitted. Operator SQL access only.
begin;
create schema privacy_operations;
revoke all on schema privacy_operations from public,anon,authenticated,service_role;
create table privacy_operations.cases (
 case_id uuid primary key default gen_random_uuid(),
 received_at timestamptz not null default now(),
 category text not null check(category in ('access','correction','deletion','closure','complaint','incident')),
 authority_status text not null default 'pending' check(authority_status in ('pending','verified','rejected','not_applicable')),
 status text not null default 'open' check(status in ('open','assessing','action_required','closed')),
 deadline timestamptz,
 closed_at timestamptz,
 synthetic boolean not null default true check(synthetic),
 check((status='closed')=(closed_at is not null))
);
alter table privacy_operations.cases enable row level security;
revoke all on privacy_operations.cases from public,anon,authenticated,service_role;
commit;