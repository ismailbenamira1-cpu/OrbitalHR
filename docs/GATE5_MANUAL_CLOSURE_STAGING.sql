-- Applied in staging only; not a production activation script.
-- Read isolation, marker permissions and scoped erasure verified in rollback rehearsal.
-- API cutoff, concurrent writes, billing preservation and full company scope remain pending.
begin;
create table public.manual_account_closures (
 user_id uuid primary key references auth.users(id) on delete restrict,
 closed_at timestamptz not null default now(),
 erased_at timestamptz
);
alter table public.manual_account_closures enable row level security;
revoke all on public.manual_account_closures from public, anon, authenticated, service_role;
grant select on public.manual_account_closures to authenticated;
create policy closure_self_read on public.manual_account_closures for select to authenticated using (user_id=(select auth.uid()));
create policy closure_roster_block on public.employee_rosters as restrictive for all to authenticated
using (not exists (select 1 from public.manual_account_closures c where c.user_id=(select auth.uid())))
with check (not exists (select 1 from public.manual_account_closures c where c.user_id=(select auth.uid())));
commit;
