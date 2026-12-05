begin;
create role orbital_webhook_server nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant orbital_webhook_executor to orbital_webhook_server with inherit false, set true;
commit;
