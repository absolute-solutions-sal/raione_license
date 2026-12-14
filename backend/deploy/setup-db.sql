-- One-time database setup. Run interactively as the postgres superuser:
--
--   sudo -u postgres psql -f /opt/raione-licenses/backend/deploy/setup-db.sql
--
-- You will be prompted for the new role's password (paste the one you put in
-- DATABASE_URL). It is never written to this file or to shell history.

-- A login role with no special powers: not superuser, cannot create databases or roles.
CREATE ROLE raione_licenses LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
\password raione_licenses

CREATE DATABASE raione_licenses OWNER raione_licenses ENCODING 'UTF8' TEMPLATE template0;

-- Nobody else may connect to or create objects in this database.
REVOKE ALL ON DATABASE raione_licenses FROM PUBLIC;
\connect raione_licenses
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO raione_licenses;
