-- C.9V VG-04: separate the API's runtime database login from the schema owner.
--
-- Until 0067 the API connected as the schema owner (tropos_owner). Ordinary requests already ran as tropos_app under
-- row-level security, but the "system" paths (db.sys: sign-in lookups, background jobs, adapters, readiness) ran with the
-- owner's full authority: it could ALTER or DROP tables, disable RLS, GRANT privileges and change any row.
--
-- From this migration the intended identities are:
--   tropos_owner             LOGIN   owns the schema; used ONLY by the migrate job (MIGRATION_DATABASE_URL).
--   tropos_runtime (or any)  LOGIN   the API and worker. Owns nothing. Member of tropos_system and tropos_app.
--   tropos_system            NOLOGIN data access for the API's system paths: SELECT/INSERT/UPDATE/DELETE on tables and an
--                                    explicit RLS policy, with the same append-only revocations as tropos_app. No DDL,
--                                    no ownership, no GRANT OPTION, no BYPASSRLS, no evidence custodian membership.
--   tropos_app               NOLOGIN the request role (0005), unchanged.
--   tropos_evidence_custodian NOLOGIN disposal exception (0066), unchanged; never granted to the runtime login.
--
-- The runtime LOGIN itself is created by the database administrator (deploy/managed-db-setup.sql block E), because a
-- migration must not hold or invent a password. Until it exists the API keeps working as the owner (the previous
-- behaviour); production refuses to start that way (services/core-api/src/db/identity.ts).
--
-- Policy for every later migration (enforced by test/c9v-runtime-identity.test.ts): a new table that enables RLS also
-- creates a `system_access` policy TO tropos_system; table grants come from the default privileges set below.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tropos_system') THEN
    CREATE ROLE tropos_system NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO tropos_system;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO tropos_system;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO tropos_system;
-- Objects the owner creates in later migrations get the same grants automatically (the owner runs every migration).
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO tropos_system;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO tropos_system;

-- Append-only records stay append-only for the system paths too (the owner could rewrite them; the runtime cannot).
REVOKE UPDATE, DELETE ON audit_events, ledger_entries FROM tropos_system;
-- Migration bookkeeping is read-only at runtime (readiness reads it; only the migrate job writes it). 0005 granted the
-- request role INSERT/UPDATE on every table that existed then, schema_migrations included; no request path writes it.
REVOKE INSERT, UPDATE, DELETE ON schema_migrations, schema_compat FROM tropos_system, tropos_app;
GRANT SELECT ON schema_migrations, schema_compat TO tropos_system;
-- The disposal ledger is written only by tropos_dispose_evidence() (SECURITY DEFINER, custodian only).
REVOKE INSERT, UPDATE, DELETE ON evidence_disposals, evidence_disposal_authorisations FROM tropos_system;

-- Functions whose EXECUTE was restricted to the request role (0065, 0066) are also called by triggers on the system
-- paths (a trigger function runs with the caller's privileges). tropos_dispose_evidence stays custodian-only.
GRANT EXECUTE ON FUNCTION energy_report_member(TEXT, TEXT), evidence_disposal_authorised(TEXT) TO tropos_system;

-- Every table with row-level security gets an explicit, named policy for the system role. (Previously the owner was
-- exempt from RLS by ownership; the runtime login is not an owner, so its access must be granted, visibly.)
DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relrowsecurity ORDER BY 1 LOOP
    EXECUTE format('CREATE POLICY system_access ON %I AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;

-- The runtime login receives the two NOLOGIN roles from the administrator (deploy/managed-db-setup.sql block E):
--   GRANT tropos_system TO <runtime>;                         -- inherited: the system paths' table access
--   GRANT tropos_app TO <runtime> WITH INHERIT FALSE;         -- SET ROLE only: request grants are not silently inherited

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0068_runtime_identity.sql', '0067_report_customer_notices.sql', 'additive',
   'new role, grants and permissive policies only; a 0067 build connected as the owner behaves exactly as before');
