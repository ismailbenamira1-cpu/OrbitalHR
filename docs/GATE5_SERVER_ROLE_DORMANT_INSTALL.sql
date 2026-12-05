begin;
create role orbital_schedule_server nologin noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
grant orbital_schedule_caller to orbital_schedule_server with inherit false,set true;
commit;