create table billing_schedule_private.setup_session_claims (
 attempt_id uuid primary key references public.founding_recurring_consents(attempt_id) on delete restrict,
 user_id uuid not null references auth.users(id),
 customer_id text not null check (customer_id ~ '^cus_[A-Za-z0-9]+$'),
 claimed_at timestamptz not null default now(),
 session_id text unique check (session_id ~ '^cs_test_[A-Za-z0-9]+$')
);
alter table billing_schedule_private.setup_session_claims enable row level security;
revoke all on billing_schedule_private.setup_session_claims from public, anon, authenticated, orbital_schedule_caller;
grant select, insert, update on billing_schedule_private.setup_session_claims to orbital_schedule_executor;
create policy setup_claim_executor on billing_schedule_private.setup_session_claims to orbital_schedule_executor using (user_id = auth.uid()) with check (user_id = auth.uid());
