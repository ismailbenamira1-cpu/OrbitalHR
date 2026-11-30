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

-- Applied separately in staging; active and closed caller assertions passed with rollback.
begin;
do $patch$
declare d text;
begin
select pg_get_functiondef('public.consume_ai_daily_quota()'::regprocedure) into d;
if position('if caller is null then return false; end if;' in d)=0 then raise exception 'Unexpected function'; end if;
if position('public.manual_account_closures' in d)=0 then
execute replace(d,'if caller is null then return false; end if;','if caller is null then return false; end if; if exists (select 1 from public.manual_account_closures where user_id=caller) then return false; end if;');
end if;
end $patch$;
commit;

-- Sequential rollback rehearsal passed: authenticated insert denied, update/delete zero rows,
-- repeat scoped erasure, unchanged baseline roster and billing account counts.
-- Operator closure must serialize with roster writes: acquire SHARE ROW EXCLUSIVE lock
-- on public.employee_rosters before inserting the verified owner's closure marker and
-- deleting that owner's roster. Use a short lock_timeout and retry on timeout.
-- Verify exact organization/owner scope externally before any such transaction.
-- This is an operational design, not a tested concurrency guarantee. Existing AI requests
-- and billing endpoints require separate closure handling. No production deployment authorized here.

-- Applied in staging; rollback assertions passed for one deletion, repeat zero,
-- erasure timestamp and denied execution for anon/authenticated/service_role.
begin;
create or replace function public.operator_close_roster(p_user_id uuid)
returns integer language plpgsql security invoker set search_path='' as $fn$
declare n integer;
begin
 if p_user_id is null or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'Unknown closure subject'; end if;
 perform pg_catalog.set_config('lock_timeout','5s',true);
 lock table public.employee_rosters in share row exclusive mode;
 insert into public.manual_account_closures(user_id) values(p_user_id) on conflict(user_id) do nothing;
 delete from public.employee_rosters where user_id=p_user_id;
 get diagnostics n=row_count;
 update public.manual_account_closures set erased_at=coalesce(erased_at,now()) where user_id=p_user_id;
 return n;
end $fn$;
revoke all on function public.operator_close_roster(uuid) from public,anon,authenticated,service_role;
commit;
