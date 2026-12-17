-- Managed PostgreSQL 16 set-up for Tropos (C.8.4). Run ONCE as the provider's administrator role, in psql:
--   psql "<admin connection URL>" -v owner_password="<from the secret store>" -f deploy/managed-db-setup.sql
-- Never commit the password. The Tropos API connects as tropos_owner; migrations then create the request role
-- tropos_app (0005) and the row-level-security policies. Verify afterwards with the queries at the end.
--
-- Why a separate owner: superusers and roles with BYPASSRLS ignore row-level security. tropos_owner must be
-- NOSUPERUSER NOBYPASSRLS. It needs CREATEROLE only to create tropos_app on first migration; if the provider does
-- not allow CREATEROLE for customer roles, create tropos_app here instead (block B) and drop CREATEROLE.

-- A. Owner role and database
CREATE ROLE tropos_owner LOGIN PASSWORD :'owner_password' NOSUPERUSER NOBYPASSRLS CREATEROLE;
CREATE DATABASE tropos OWNER tropos_owner;

-- B. Only if CREATEROLE is not permitted: pre-create the request role and let the owner switch to it.
-- CREATE ROLE tropos_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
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

-- C. Connection hygiene (adjust to the plan's connection limit: API replicas × DB_POOL_MAX + worker + migrations + 5)
ALTER ROLE tropos_owner CONNECTION LIMIT 60;
ALTER ROLE tropos_owner SET statement_timeout = '30s';
ALTER ROLE tropos_owner SET idle_in_transaction_session_timeout = '60s';

-- D. Verification (expect: f, f for owner; f, f for app; and the DATABASE_URL must use ?sslmode=require or verify-full)
-- SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('tropos_owner', 'tropos_app');
-- After migrations, as tropos_owner:  SELECT count(*) FROM pg_policies;   -- > 0
--                                     SELECT relname FROM pg_class WHERE relrowsecurity AND relkind = 'r' LIMIT 5;
