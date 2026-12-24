-- Managed PostgreSQL 16 set-up for Tropos (C.8.4; two logins C.9V; works for an administrator who is no superuser C.11A).
-- Run once as the provider's administrator, connected to any existing database, with psql 15 or later:
--
--   export TROPOS_OWNER_PASSWORD="$(openssl rand -hex 24)" TROPOS_RUNTIME_PASSWORD="$(openssl rand -hex 24)"   # into the secret store
--   psql -X "<administrator address>" -f deploy/managed-db-setup.sql
--
-- The passwords come from the environment, not from the command line: a command line is in the history of the shell and in the list of
-- processes. (-v owner_password=… -v runtime_password=… still works, for rehearsals.) The first error ends it with a status that is not 0;
-- after the cause is removed it can be run again: what exists already is left as it is, passwords too.
--
-- The administrator needs CREATEROLE and CREATEDB. No superuser is needed, and most providers do not give one.
--
--   tropos_owner    owns the schema. Used ONLY by the migrate job and the backup (MIGRATION_DATABASE_URL). Creates no roles.
--   tropos_runtime  the API and worker (DATABASE_URL). Owns nothing; cannot create or alter objects, bypass row-level security,
--                   create roles or dispose of evidence. Production refuses to start as the owner.
--   tropos_app, tropos_system, tropos_evidence_custodian   nobody can log in as these; migrations 0005, 0066 and 0068 use them.
--
-- Until C.11A the last three were created by the first migration and granted by hand after it. The administrator of a managed server cannot
-- grant a role that somebody else created, and cannot create a database for an owner that it may not act as: both failed with PostgreSQL 16.
\set ON_ERROR_STOP on

\if :{?owner_password}
\else
  \getenv owner_password TROPOS_OWNER_PASSWORD
\endif
\if :{?runtime_password}
\else
  \getenv runtime_password TROPOS_RUNTIME_PASSWORD
\endif
\if :{?owner_password}
\else
  \set owner_password ''
\endif
\if :{?runtime_password}
\else
  \set runtime_password ''
\endif
SELECT length(:'owner_password') >= 12 AND length(:'runtime_password') >= 12 AND :'owner_password' <> :'runtime_password' AS passwords_ok,
       current_setting('server_version_num')::int >= 160000 AS version_ok,
       (SELECT rolsuper OR (rolcreaterole AND rolcreatedb) FROM pg_roles WHERE rolname = current_user) AS rights_ok \gset
\if :passwords_ok
\else
  DO $$ BEGIN RAISE EXCEPTION 'set TROPOS_OWNER_PASSWORD and TROPOS_RUNTIME_PASSWORD: two different ones of at least 12 characters'; END $$;
\endif
\if :version_ok
\else
  DO $$ BEGIN RAISE EXCEPTION 'PostgreSQL 16 or later is needed'; END $$;
\endif
\if :rights_ok
\else
  DO $$ BEGIN RAISE EXCEPTION 'connect as the administrator: CREATEROLE and CREATEDB are needed'; END $$;
\endif

-- A. Roles. Superusers and roles with BYPASSRLS ignore row-level security: none of these may be either.
BEGIN;
SELECT format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB', r) FROM unnest(ARRAY['tropos_app', 'tropos_system', 'tropos_evidence_custodian']) r
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) \gexec
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB', r, p) FROM (VALUES ('tropos_owner', :'owner_password'), ('tropos_runtime', :'runtime_password')) v(r, p)
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) \gexec
GRANT tropos_app TO tropos_owner;
GRANT tropos_system TO tropos_runtime;                       -- inherited: table access for the system paths
GRANT tropos_app TO tropos_runtime WITH INHERIT FALSE;       -- SET ROLE only
-- Never: GRANT tropos_owner or tropos_evidence_custodian TO tropos_runtime.

-- B. Limits. Adjust to the plan of the provider: replicas of the API × DB_POOL_MAX + worker + migrations + 5.
ALTER ROLE tropos_runtime CONNECTION LIMIT 40;
ALTER ROLE tropos_runtime SET statement_timeout = '30s';
ALTER ROLE tropos_runtime SET idle_in_transaction_session_timeout = '60s';
ALTER ROLE tropos_owner CONNECTION LIMIT 60;
ALTER ROLE tropos_owner SET statement_timeout = '30s';
ALTER ROLE tropos_owner SET idle_in_transaction_session_timeout = '60s';
COMMIT;

-- C. Database. An administrator who is no superuser has to be able to act as the owner for this one statement, and only for it.
SELECT NOT rolsuper AS lend FROM pg_roles WHERE rolname = current_user \gset
\if :lend
  GRANT tropos_owner TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
\endif
SELECT 'CREATE DATABASE tropos OWNER tropos_owner' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'tropos') \gexec
\if :lend
  REVOKE tropos_owner FROM CURRENT_USER GRANTED BY CURRENT_USER;
\endif

-- D. The result. "ok" must be t in every line; anything else ends with an error.
SELECT rolname, rolcanlogin AS login, NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb) AS ok FROM pg_roles
  WHERE rolname IN ('tropos_owner', 'tropos_runtime', 'tropos_app', 'tropos_system', 'tropos_evidence_custodian') ORDER BY rolname;
SELECT bool_and(NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) AND count(*) = 5
       AND pg_has_role('tropos_runtime', 'tropos_system', 'USAGE') AND pg_has_role('tropos_runtime', 'tropos_app', 'SET')
       AND NOT pg_has_role('tropos_runtime', 'tropos_owner', 'MEMBER') AND NOT pg_has_role('tropos_runtime', 'tropos_evidence_custodian', 'MEMBER')
       AND (SELECT pg_get_userbyid(datdba) = 'tropos_owner' FROM pg_database WHERE datname = 'tropos') AS all_ok
  FROM pg_roles WHERE rolname IN ('tropos_owner', 'tropos_runtime', 'tropos_app', 'tropos_system', 'tropos_evidence_custodian') \gset
\if :all_ok
  \echo 'Tropos: roles and database are ready. Next: the migrate job.'
\else
  DO $$ BEGIN RAISE EXCEPTION 'the roles are not as they must be: see the table above. An older role with more rights has to be corrected by hand'; END $$;
\endif

-- E. Later, only when the owner has approved the retention procedure (OA-C963-02): a login that may dispose of retained evidence. It is held
--    by a person, used for one approved disposal by two people, and never given to the two logins above (docs/security/evidence-retention.md).
-- CREATE ROLE tropos_custodian_<initials> LOGIN PASSWORD '…' NOSUPERUSER NOBYPASSRLS VALID UNTIL '<date>';
-- GRANT tropos_evidence_custodian TO tropos_custodian_<initials>;
-- Then, connected as that login:  SELECT tropos_dispose_evidence('<document id>', '<organisation id>',
--   '<authorisation reference>', '<reason, 10+ characters>', '<requested by>', '<approved by>');
