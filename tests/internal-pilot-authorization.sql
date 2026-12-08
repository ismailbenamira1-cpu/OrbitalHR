-- Run against an isolated database with the production-like Gate 5 schema
-- and the internal pilot migration installed. All identities are fictional.
begin;

insert into auth.users (id,email,email_confirmed_at) values
  ('00000000-0000-4000-8000-000000000001','pilot@example.invalid',now()),
  ('00000000-0000-4000-8000-000000000002','other@example.invalid',now());
insert into public.organizations (id,display_name,verified_company_key,created_by) values
  ('00000000-0000-4000-8000-000000000011','Fictional pilot','internal:orbitalhr-employee-pilot','00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000012','Fictional customer','fictional:customer','00000000-0000-4000-8000-000000000002');
insert into public.organization_memberships (organization_id,user_id,role) values
  ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001','owner'),
  ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000002','owner');
insert into public.organization_billing_owners (organization_id,user_id)
  select organization_id,user_id from public.organization_memberships;
insert into public.legal_releases (release_id,approved,effective_at) values
  ('fictional-v3',true,now()-interval '1 day'),
  ('fictional-obsolete',false,now()-interval '2 days');

-- This helper is invoker rights, so the real policies still decide each write.
create function pg_temp.assert_denied(reference text, destination text) returns void
language plpgsql as $$
begin
  insert into public.employee_rosters (employee_name,home_country,host_region,role_level)
    values (reference,'Canada',destination,'Individual Contributor');
  raise exception 'Unexpected roster write succeeded';
exception when insufficient_privilege then null;
end;
$$;

set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$
begin
  if public.internal_pilot_status() <> 'blocked' then raise exception 'Unapproved pilot access'; end if;
  perform pg_temp.assert_denied('EMP-0001','United Kingdom');
end;
$$;
reset role;

insert into orbital_employee_pilot.pilot_approval
  (user_id,organization_id,release_id,approval_reference,approved_at,starts_at,expires_at)
values ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011',
  'fictional-v3','isolated fictional approval',now()-interval '1 hour',now()-interval '1 minute',now()+interval '1 day');

set local role authenticated;
do $$
begin
  if public.internal_pilot_status() <> 'blocked' then raise exception 'V3 acceptance was bypassed'; end if;
  if has_table_privilege('orbital_employee_pilot.pilot_approval','UPDATE') then raise exception 'User can alter approvals'; end if;
  if has_function_privilege('anon','public.internal_pilot_status()','EXECUTE') then raise exception 'Status exposed to anonymous'; end if;
end;
$$;
reset role;

insert into public.legal_acceptances (user_id,organization_id,release_id,terms_accepted,privacy_acknowledged,accepted_at) values
  ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011','fictional-v3',true,true,now()-interval '2 hours'),
  ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000012','fictional-v3',true,true,now()-interval '2 hours');

set local role authenticated;
do $$
begin
  if public.internal_pilot_status() <> 'active' or public.roster_commercial_authorized() then
    raise exception 'Pilot must be active independently of external DPA';
  end if;
  perform pg_temp.assert_denied('Fictional Employee Name','United Kingdom');
  perform pg_temp.assert_denied('EMP-0001','Mexico');
end;
$$;
insert into public.employee_rosters (employee_name,home_country,host_region,role_level)
  select 'EMP-'||lpad(n::text,4,'0'),'Canada','United Kingdom','Individual Contributor' from generate_series(1,5) n;
update public.employee_rosters set days_used=10 where employee_name='EMP-0001';
do $$
begin
  if (select count(*) from public.employee_rosters) <> 5 then raise exception 'Pilot roster not readable'; end if;
  if not exists (select 1 from public.employee_rosters where employee_name='EMP-0001' and days_used=10) then
    raise exception 'Pilot update failed';
  end if;
  perform pg_temp.assert_denied('EMP-0006','United Kingdom');
end;
$$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
do $$
begin
  if public.internal_pilot_status() <> 'standard' or exists (select from public.employee_rosters) then
    raise exception 'Isolation or external scope failed';
  end if;
  perform pg_temp.assert_denied('Fictional External Employee','United Kingdom');
end;
$$;
reset role;

-- Prove the normal external DPA and clearance still work.
insert into public.legal_dpa_releases (dpa_version,document_sha256,approved,effective_at)
  values ('fictional-dpa',repeat('a',64),true,now()-interval '1 day');
insert into public.legal_dpa_executions (organization_id,dpa_version,document_sha256,executed_at)
  values ('00000000-0000-4000-8000-000000000012','fictional-dpa',repeat('a',64),now()-interval '2 hours');
insert into privacy_operations.customer_clearances (user_id,organization_id,release_id,dpa_version,approved_at)
  values ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000012','fictional-v3','fictional-dpa',now()-interval '1 hour');
set local role authenticated;
insert into public.employee_rosters (employee_name,home_country,host_region,role_level)
  values ('Fictional External Employee','United States','Mexico','Individual Contributor');
do $$
begin
  if (select count(*) from public.employee_rosters)<>1 then raise exception 'External behavior changed'; end if;
end;
$$;
reset role;

set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
create function pg_temp.assert_inactive() returns void
language plpgsql as $$
begin
  if public.internal_pilot_status() <> 'blocked' or exists(select from public.employee_rosters) then
    raise exception 'Inactive approval exposes pilot records';
  end if;
  perform pg_temp.assert_denied('EMP-0007','United Kingdom');
end;
$$;

savepoint expiry;
update orbital_employee_pilot.pilot_approval set expires_at=statement_timestamp();
set local role authenticated;
select pg_temp.assert_inactive();
rollback to expiry;

savepoint revoked;
update orbital_employee_pilot.pilot_approval set revoked_at=now();
set local role authenticated;
select pg_temp.assert_inactive();
rollback to revoked;

savepoint changed_release;
update orbital_employee_pilot.pilot_approval set release_id='fictional-obsolete';
set local role authenticated;
select pg_temp.assert_inactive();
rollback to changed_release;

savepoint extra_membership;
insert into public.organization_memberships (organization_id,user_id,role)
  values ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000002','member');
set local role authenticated;
select pg_temp.assert_inactive();
rollback to extra_membership;

do $$
declare erased integer;
begin
  select public.operator_close_roster(auth.uid()) into erased;
  if erased<>5 or (select count(*) from public.employee_rosters)<>1 then
    raise exception 'Closure must erase five pilot rows and preserve the external roster';
  end if;
end;
$$;
set local role authenticated;
select pg_temp.assert_inactive();
reset role;
rollback;
