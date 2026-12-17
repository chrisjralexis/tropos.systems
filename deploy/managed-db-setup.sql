-- Managed PostgreSQL 16 set-up for Tropos (C.8.4; runtime identity C.9V VG-04). Run ONCE as the provider's administrator
-- role, in psql:
--   psql "<admin connection URL>" -v owner_password="<from the secret store>" -v runtime_password="<from the secret store>" \
--        -f deploy/managed-db-setup.sql
-- Never commit a password. Two logins, two URLs in the secret store:
--   tropos_owner    owns the schema. Used ONLY by the migrate job (MIGRATION_DATABASE_URL).
--   tropos_runtime  the API and worker (DATABASE_URL). Owns nothing; cannot create or alter objects, bypass row-level
--                   security, create roles or dispose of evidence. Block E. Production refuses to start as the owner.
-- Migrations create the NOLOGIN roles tropos_app (requests, 0005), tropos_evidence_custodian (0066) and tropos_system
-- (system paths, 0068) unless they already exist (block B creates them here on providers without CREATEROLE).
--
-- Why non-superusers: superusers and roles with BYPASSRLS ignore row-level security. Neither login may have either.

-- A. Owner role and database
CREATE ROLE tropos_owner LOGIN PASSWORD :'owner_password' NOSUPERUSER NOBYPASSRLS CREATEROLE;
CREATE DATABASE tropos OWNER tropos_owner;

-- B. Only if CREATEROLE is not permitted: pre-create the NOLOGIN roles and let the owner switch to the request role.
-- CREATE ROLE tropos_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
-- CREATE ROLE tropos_system NOLOGIN NOSUPERUSER NOBYPASSRLS;           -- (C.9V) system paths of the runtime login
-- GRANT tropos_app TO tropos_owner;
-- ALTER ROLE tropos_owner NOCREATEROLE;
-- (C.9R) also pre-create the evidence custodian role used by migration 0066:
-- CREATE ROLE tropos_evidence_custodian NOLOGIN NOSUPERUSER NOBYPASSRLS;

-- B2. (C.9R RC-01) Evidence custodian login, only when the owner approves the retention procedure (OA-C963-02).
-- Disposal of retained commissioning evidence is possible ONLY from a login granted tropos_evidence_custodian; the
-- application login (tropos_owner) must never be granted it. Create it with a password held by the custodian, use it
-- only for an approved, two-person disposal, and record the reference:
-- CREATE ROLE tropos_custodian_<initials> LOGIN PASSWORD :'custodian_password' NOSUPERUSER NOBYPASSRLS VALID UNTIL '<date>';
-- GRANT tropos_evidence_custodian TO tropos_custodian_<initials>;
-- Then, connected as that login:  SELECT tropos_dispose_evidence('<document id>', '<organisation id>',
--   '<authorisation reference>', '<reason, 10+ characters>', '<requested by>', '<approved by>');

-- E. (C.9V VG-04) Runtime login for the API and worker. Run after block A (and B where used). If the roles do not exist
--    yet because the owner will create them in migrations, run the two GRANT lines again AFTER the first migrate job.
CREATE ROLE tropos_runtime LOGIN PASSWORD :'runtime_password' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
-- GRANT tropos_system TO tropos_runtime;                       -- inherited: table access for the system paths
-- GRANT tropos_app TO tropos_runtime WITH INHERIT FALSE;       -- SET ROLE only (PostgreSQL 16 syntax)
-- Never: GRANT tropos_owner / tropos_evidence_custodian TO tropos_runtime.
-- Check from the API host:  node services/core-api/dist/cli.mjs verify   → "runtime identity separated from owner: PASS"
ALTER ROLE tropos_runtime CONNECTION LIMIT 40;
ALTER ROLE tropos_runtime SET statement_timeout = '30s';
ALTER ROLE tropos_runtime SET idle_in_transaction_session_timeout = '60s';

-- C. Connection hygiene (adjust to the plan's connection limit: API replicas × DB_POOL_MAX + worker + migrations + 5)
ALTER ROLE tropos_owner CONNECTION LIMIT 60;
ALTER ROLE tropos_owner SET statement_timeout = '30s';
ALTER ROLE tropos_owner SET idle_in_transaction_session_timeout = '60s';

-- D. Verification (expect: f, f for owner; f, f for app; and the DATABASE_URL must use ?sslmode=require or verify-full)
-- SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('tropos_owner', 'tropos_runtime', 'tropos_app', 'tropos_system');
-- After migrations, as tropos_owner:  SELECT count(*) FROM pg_policies;   -- > 0
--                                     SELECT relname FROM pg_class WHERE relrowsecurity AND relkind = 'r' LIMIT 5;
