-- Rollback rehearsal only; not a deployment. Target staging clijflnmtyqjexocbjqq
begin;
-- REVIEW ONLY. Staging project clijflnmtyqjexocbjqq; verify target externally. Schema checks do not prove project identity.
-- Deliberately rollback-only until operator authorizes persistent migration.

do $$ begin
if to_regclass('public.checkout_legal_evidence') is not null or to_regprocedure('public.enforce_roster_capacity()') is not null or to_regprocedure('public.coordinate_legal_release_write()') is not null or to_regprocedure('public.prepare_legal_checkout(uuid,text,text)') is not null then raise exception 'Unexpected existing migration objects'; end if;
if not exists(select 1 from pg_constraint where conrelid='public.billing_acceptances'::regclass and conname='billing_acceptances_terms_version_check' and pg_get_constraintdef(oid) = 'CHECK ((terms_version = ''founding-12-standard-v1''::text))') then raise exception 'Unexpected acceptance baseline'; end if;
end $$;
-- STAGING REVIEW ONLY. Preserve v1 evidence; commercial checkout RPC requires v2.

alter table public.billing_acceptances drop constraint billing_acceptances_terms_version_check;
alter table public.billing_acceptances add constraint billing_acceptances_terms_version_check check (terms_version in ('founding-12-standard-v1','commercial-screening-v2'));
create or replace function public.record_billing_acceptance(p_user uuid,p_attempt uuid,p_plan text,p_terms text)
returns boolean language plpgsql security invoker set search_path='' as $fn$
declare a public.billing_accounts; actual uuid;
begin
select * into a from public.billing_accounts where user_id=p_user for update;
if not found or a.billing_hold or a.offered_plan is distinct from p_plan or a.subscription_status<>'none' or p_terms is null or p_terms not in ('founding-12-standard-v1','commercial-screening-v2') then raise exception 'Invalid acceptance'; end if;
if p_plan='founding' then select attempt_id into actual from public.founding_reservations where user_id=p_user and state='reserved'; elsif p_plan='standard' then select attempt_id into actual from public.standard_checkout_attempts where user_id=p_user and state='reserved'; end if;
if actual is null or actual is distinct from p_attempt then raise exception 'Attempt mismatch'; end if;
insert into public.billing_acceptances(user_id,attempt_id,plan,terms_version) values(p_user,p_attempt,p_plan,p_terms) on conflict(attempt_id) do nothing;
return exists(select 1 from public.billing_acceptances where user_id=p_user and attempt_id=p_attempt and plan=p_plan and terms_version=p_terms);
end $fn$;
revoke all on function public.record_billing_acceptance(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.record_billing_acceptance(uuid,uuid,text,text) to service_role;
-- Apply only alongside verified transactional commercial checkout; never rebind old attempts.

-- Review draft only. Do not apply to production.
-- Staging rollback probe: service_role acquired (724105,1) and had no UPDATE
-- privileges on either release table. Existing SHARE table lock failed 42501.
-- Use READ COMMITTED; checkout acquires this lock in a separate PL/pgSQL
-- statement BEFORE reading release readiness. Do not use a pre-lock snapshot.

create function public.coordinate_legal_release_write()
returns trigger language plpgsql security invoker set search_path='' as $fn$
begin
 if not pg_catalog.pg_try_advisory_xact_lock(724105,1) then
   raise exception 'Legal release coordination busy' using errcode='55P03';
 end if;
 return null;
end $fn$;
revoke all on function public.coordinate_legal_release_write() from public,anon,authenticated,service_role;
create trigger coordinate_legal_release_write
before insert or update or delete or truncate on public.legal_releases
for each statement execute function public.coordinate_legal_release_write();
create trigger coordinate_dpa_release_write
before insert or update or delete or truncate on public.legal_dpa_releases
for each statement execute function public.coordinate_legal_release_write();

-- In prepare_legal_checkout, replace SHARE table lock with:
-- if not pg_catalog.pg_try_advisory_xact_lock(724105,1) then
--   raise exception 'Legal release coordination busy' using errcode='55P03';
-- end if;
-- Acquire after canonical organization lock and before readiness reads.
-- No privilege expansion. Existing immutability triggers remain intact.
-- Before deployment: verify trigger execution permissions, lock namespace
-- uniqueness, two-session contention in both directions, rollback, and
-- absence of bypass via privileged DDL/disabled triggers. Restrict writer
-- paths; account for time-based effective_at changes and external Stripe
-- calls separately. Do not claim full closure safety from this patch.

-- Staging review draft; no production activation.

-- Rollback-tested staging draft; not deployed. Requires shared closure and release writer protocol.
create function public.lock_checkout_readiness(p_user uuid)
returns uuid language plpgsql security invoker set search_path='' as $fn$
declare org uuid;
begin
 select b.organization_id into org from public.organization_billing_owners b where b.user_id=p_user;
 if org is null then raise exception 'Legal readiness required'; end if;
 perform 1 from public.organizations o where o.id=org and o.lifecycle_state='active' for update;
 if not found then raise exception 'Legal readiness required'; end if;
 if not pg_catalog.pg_try_advisory_xact_lock(724105,1) then raise exception 'Legal coordination busy' using errcode='55P03'; end if;
 if not exists(select 1 from public.organization_billing_owners b where b.user_id=p_user and b.organization_id=org) or public.has_current_legal_acceptance(p_user) is distinct from true or public.has_current_dpa_execution(p_user) is distinct from true then raise exception 'Legal readiness required'; end if;
 return org;
end $fn$;
revoke all on function public.lock_checkout_readiness(uuid) from public,anon,authenticated,service_role;
grant execute on function public.lock_checkout_readiness(uuid) to service_role;
-- Invoke before allocation in the same transaction; do not expose as separate preflight.
-- Owner mapping and membership changes and legacy closure must coordinate on the same organization lock.
-- Positive path and simultaneous contention remain unverified; no Stripe call authorized.

create table public.checkout_legal_evidence (
 attempt_id uuid primary key,
 user_id uuid not null,
 organization_id uuid not null,
 release_id text not null,
 dpa_version text not null,
 bound_at timestamptz not null default now(),
 foreign key(user_id,organization_id,release_id) references public.legal_acceptances(user_id,organization_id,release_id) on delete restrict,
 foreign key(organization_id,dpa_version) references public.legal_dpa_executions(organization_id,dpa_version) on delete restrict
);
alter table public.checkout_legal_evidence enable row level security;
revoke all on public.checkout_legal_evidence from public,anon,authenticated,service_role;
grant select,insert on public.checkout_legal_evidence to service_role;
create trigger checkout_legal_evidence_append_only before update or delete on public.checkout_legal_evidence for each row execute function public.guard_legal_evidence_mutation();
create function public.prepare_legal_checkout(p_user uuid,p_plan text,p_terms text)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare a jsonb; org uuid; rel text; dpa text; attempt uuid;
begin
 -- Serialize release changes during this transaction. External Stripe calls remain outside it.
 if p_terms is distinct from 'commercial-screening-v2' then raise exception 'Current commercial acceptance required'; end if;
 org:=public.lock_checkout_readiness(p_user);
 select release_id into strict rel from public.legal_releases where approved and effective_at<=now();
 select dpa_version into strict dpa from public.legal_dpa_releases where approved and effective_at<=now();
 a:=public.prepare_allocated_attempt(p_user);
 if a->>'plan'='waitlist' then return a; end if;
 if a->>'plan' is distinct from p_plan or a->>'state' is distinct from 'reserved' then raise exception 'Attempt mismatch'; end if;
 attempt:=(a->>'attempt_id')::uuid;
 if public.record_billing_acceptance(p_user,attempt,p_plan,p_terms) is distinct from true then raise exception 'Commercial acceptance required'; end if;
 insert into public.checkout_legal_evidence(attempt_id,user_id,organization_id,release_id,dpa_version) values(attempt,p_user,org,rel,dpa) on conflict(attempt_id) do nothing;
 if not exists(select 1 from public.checkout_legal_evidence e where e.attempt_id=attempt and e.user_id=p_user and e.organization_id=org and e.release_id=rel and e.dpa_version=dpa) then raise exception 'Existing attempt requires legal reconciliation'; end if;
 return a;
end $fn$;
revoke all on function public.prepare_legal_checkout(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.prepare_legal_checkout(uuid,text,text) to service_role;
-- Before applying: verify lock privileges, closure race, DPA artifact model, and
-- payment reconciliation. Existing checkout attempts must not be silently rebound.

-- Rollback-tested unknown-account rejection and EXECUTE grants only. Requires release writer triggers, closure coordination, positive path and reconciliation tests before deployment.


create function public.enforce_roster_capacity() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' then
   if new.user_id is distinct from old.user_id then raise exception 'Roster ownership cannot change'; end if;
   return new;
 end if;
 if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Roster insertion requires read committed'; end if;
 perform pg_catalog.pg_advisory_xact_lock(724106,pg_catalog.hashtext(new.user_id::text));
 if (select count(*) from public.employee_rosters where user_id=new.user_id)>50 then raise exception 'Roster capacity is 50 employees' using errcode='23514'; end if;
 return new;
end $$;
revoke all on function public.enforce_roster_capacity() from public,anon,authenticated,service_role;
create trigger enforce_roster_capacity after insert or update of user_id on public.employee_rosters for each row execute function public.enforce_roster_capacity();

do $$ begin
if not (select relrowsecurity from pg_class where oid='public.checkout_legal_evidence'::regclass) or has_function_privilege('authenticated','public.prepare_legal_checkout(uuid,text,text)','EXECUTE') or has_function_privilege('anon','public.prepare_legal_checkout(uuid,text,text)','EXECUTE') or not has_function_privilege('service_role','public.prepare_legal_checkout(uuid,text,text)','EXECUTE') then raise exception 'Postflight security mismatch'; end if;
end $$;
select 'Package preflight and postflight passed' as result;

-- Review only: mapped single-owner closure lock; mapping mutations and concurrent tests pending.

create or replace function public.operator_close_roster(p_user_id uuid)
returns integer language plpgsql security invoker set search_path='' as $fn$
declare n integer; org uuid;
begin
 if p_user_id is null or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'Unknown closure subject'; end if;
 perform pg_catalog.set_config('lock_timeout','5s',true);
 select organization_id into org from public.organization_billing_owners where user_id=p_user_id;
 if org is not null then
   perform 1 from public.organizations where id=org for update;
   if not found or not exists(select 1 from public.organization_billing_owners where user_id=p_user_id and organization_id=org) then raise exception 'Closure mapping changed'; end if;
 end if;
 lock table public.employee_rosters in share row exclusive mode;
 insert into public.manual_account_closures(user_id) values(p_user_id) on conflict(user_id) do nothing;
 delete from public.employee_rosters where user_id=p_user_id;
 get diagnostics n=row_count;
 update public.manual_account_closures set erased_at=coalesce(erased_at,now()) where user_id=p_user_id;
 return n;
end $fn$;
revoke all on function public.operator_close_roster(uuid) from public,anon,authenticated,service_role;

-- Sequential rollback-tested only. NOWAIT avoids waiting on organization lock after row acquisition. Mapping creation versus unmapped closure and concurrent tests remain pending.

create function public.coordinate_owner_mutation() returns trigger language plpgsql security invoker set search_path='' as $$
declare org uuid;
begin
 if tg_op='UPDATE' then
 if new.organization_id is distinct from old.organization_id or new.user_id is distinct from old.user_id then raise exception 'Ownership identity immutable'; end if;
 end if;
 if tg_op='DELETE' then org:=old.organization_id; else org:=new.organization_id; end if;
 perform 1 from public.organizations where id=org for update nowait;
 if not found then raise exception 'Organization unavailable'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.coordinate_owner_mutation() from public,anon,authenticated,service_role;
create trigger coordinate_billing_owner before insert or update or delete on public.organization_billing_owners for each row execute function public.coordinate_owner_mutation();
create trigger coordinate_membership before insert or update or delete on public.organization_memberships for each row execute function public.coordinate_owner_mutation();

-- Rollback-only tested. Operator closure marker insertion queues existing attempts including missing session IDs. Late allocations, existing closure backfill, worker transitions and concurrent tests pending.

create table public.closure_checkout_tasks (
 attempt_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete restrict,
 plan text not null check(plan in ('founding','standard')),
 status text not null default 'unresolved' check(status in ('unresolved','expired-unpaid','payment-review-required')),
 created_at timestamptz not null default now()
);
alter table public.closure_checkout_tasks enable row level security;
revoke all on public.closure_checkout_tasks from public,anon,authenticated,service_role;
grant select on public.closure_checkout_tasks to service_role;
create function public.queue_closure_checkout_tasks() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.closure_checkout_tasks(attempt_id,user_id,plan)
 select attempt_id,user_id,'founding' from public.founding_reservations where user_id=new.user_id
 union all select attempt_id,user_id,'standard' from public.standard_checkout_attempts where user_id=new.user_id
 on conflict(attempt_id) do nothing;
 return new;
end $$;
revoke all on function public.queue_closure_checkout_tasks() from public,anon,authenticated,service_role;
create trigger queue_closure_checkout_tasks after insert on public.manual_account_closures for each row execute function public.queue_closure_checkout_tasks();

-- Apply after queue draft. Service role is trusted and has direct status-column update permission; positive transition and concurrency tests pending.

create function public.load_closure_checkout_task(p_attempt uuid) returns jsonb language sql security invoker set search_path='' as $$
select jsonb_build_object('attemptId',t.attempt_id,'userId',t.user_id,'plan',t.plan,'status',t.status,'closed',true,'sessionId',a.stripe_session_id,'customerId',a.bound_customer_id)
from public.closure_checkout_tasks t join public.manual_account_closures c on c.user_id=t.user_id
left join (select attempt_id,user_id,'founding'::text plan,stripe_session_id,bound_customer_id from public.founding_reservations union all select attempt_id,user_id,'standard'::text,stripe_session_id,bound_customer_id from public.standard_checkout_attempts) a on a.attempt_id=t.attempt_id and a.user_id=t.user_id and a.plan=t.plan
where t.attempt_id=p_attempt
$$;
create function public.record_closure_checkout_result(p_attempt uuid,p_user uuid,p_plan text,p_session text,p_customer text,p_result text) returns boolean language plpgsql security invoker set search_path='' as $$
declare s text; c text;
begin
if p_result is null or p_result not in ('expired-unpaid','payment-review-required') or p_session is null or p_session !~ '^cs_test_[A-Za-z0-9]+$' or p_customer is null or p_customer !~ '^cus_[A-Za-z0-9]+$' then return false; end if;
if p_plan='founding' then
select stripe_session_id,bound_customer_id into s,c from public.founding_reservations where attempt_id=p_attempt and user_id=p_user for update;
elsif p_plan='standard' then
select stripe_session_id,bound_customer_id into s,c from public.standard_checkout_attempts where attempt_id=p_attempt and user_id=p_user for update;
else return false; end if;
if s is distinct from p_session or c is distinct from p_customer then return false; end if;
update public.closure_checkout_tasks set status=p_result where attempt_id=p_attempt and user_id=p_user and plan=p_plan and status='unresolved' and exists(select 1 from public.manual_account_closures where user_id=p_user);
return found;
end $$;
grant update(status) on public.closure_checkout_tasks to service_role;
revoke all on function public.load_closure_checkout_task(uuid),public.record_closure_checkout_result(uuid,uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.load_closure_checkout_task(uuid),public.record_closure_checkout_result(uuid,uuid,text,text,text,text) to service_role;

-- Apply after queue and RPC drafts. Tested in rollback transaction. Protects terminal state even against direct service-role update; initial direct transition remains possible and must be restricted before release.

create function public.guard_closure_task_transition() returns trigger language plpgsql security invoker set search_path='' as $$
begin
if old.status <> 'unresolved' or new.status not in ('expired-unpaid','payment-review-required') or new.attempt_id is distinct from old.attempt_id or new.user_id is distinct from old.user_id or new.plan is distinct from old.plan or new.created_at is distinct from old.created_at then raise exception 'Invalid closure task transition'; end if;
return new;
end $$;
revoke all on function public.guard_closure_task_transition() from public,anon,authenticated,service_role;
create trigger guard_closure_task_transition before update on public.closure_checkout_tasks for each row execute function public.guard_closure_task_transition();

do $$ begin
if not (select relrowsecurity from pg_class where oid='public.closure_checkout_tasks'::regclass) or has_table_privilege('authenticated','public.closure_checkout_tasks','SELECT') or has_function_privilege('anon','public.record_closure_checkout_result(uuid,uuid,text,text,text,text)','EXECUTE') or not has_function_privilege('service_role','public.record_closure_checkout_result(uuid,uuid,text,text,text,text)','EXECUTE') then raise exception 'Closure security mismatch'; end if;
end $$;
select 'Expanded package rehearsal passed' as result;
rollback;