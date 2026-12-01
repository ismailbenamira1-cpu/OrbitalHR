create schema orbital_v3_probe;
revoke all on schema orbital_v3_probe from public,anon,authenticated,service_role;
create table orbital_v3_probe.roster(id int primary key,user_id uuid not null);
create table orbital_v3_probe.releases(id int primary key);
create function orbital_v3_probe.cap() returns trigger language plpgsql security invoker set search_path='' as $$
begin
if current_setting('transaction_isolation') <> 'read committed' then raise exception 'Roster insertion requires read committed'; end if;
perform pg_catalog.pg_advisory_xact_lock(724116,pg_catalog.hashtext(new.user_id::text));
if (select count(*) from orbital_v3_probe.roster where user_id=new.user_id)>50 then raise exception 'Roster capacity is 50 employees' using errcode='23514'; end if;
return new;
end $$;
create trigger cap after insert on orbital_v3_probe.roster for each row execute function orbital_v3_probe.cap();
create function orbital_v3_probe.release_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
if not pg_catalog.pg_try_advisory_xact_lock(724115,1) then raise exception 'Legal release coordination busy' using errcode='55P03'; end if;
return null;
end $$;
create trigger release_guard before insert or update or delete or truncate on orbital_v3_probe.releases for each statement execute function orbital_v3_probe.release_guard();
revoke all on all functions in schema orbital_v3_probe from public,anon,authenticated,service_role;
insert into orbital_v3_probe.roster select n,'fb000000-0000-4000-8000-000000000049'::uuid from generate_series(1,49) n;
-- Cleanup: drop schema orbital_v3_probe cascade; -- only this isolated schema
