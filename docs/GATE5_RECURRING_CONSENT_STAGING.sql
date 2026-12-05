begin;
create table public.founding_recurring_consents (
 attempt_id uuid primary key references public.founding_reservations(attempt_id) on delete restrict,
 user_id uuid not null references auth.users(id),
 consent_version text not null check(length(trim(consent_version))>0),
 consent_sha256 text not null check(consent_sha256 ~ '^[0-9a-f]{64}$'),
 price_id text not null check(price_id ~ '^price_[A-Za-z0-9]+$'),
 accepted_at timestamptz not null default now()
);
alter table public.founding_recurring_consents enable row level security;
revoke all on public.founding_recurring_consents from public,anon,authenticated,service_role;
create function public.guard_founding_recurring_consent() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Recurring consent immutable'; end $$;
revoke all on function public.guard_founding_recurring_consent() from public,anon,authenticated,service_role;
create trigger founding_recurring_consent_guard before update or delete on public.founding_recurring_consents for each row execute function public.guard_founding_recurring_consent();
commit;