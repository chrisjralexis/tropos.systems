-- Phase C.9.2.4: explicit schema compatibility for image rollback (replaces the bare "newer schema = ready" rule of
-- C.9.1 RB-01). A migration number greater than the one an application build expects is NOT, by itself, proof that
-- the build can run against it. From now on every migration declares, in this table, the OLDEST application schema
-- (the newest migration an older build knows) that may safely run against the database after it is applied.
--
--  • /readyz of a build whose own latest migration is E reports ready against a newer database only when EVERY applied
--    migration newer than E has a row here with min_app_schema <= E. A newer migration with no row (or a row requiring a
--    newer build) makes readiness fail CLOSED: the rollback is unsupported and needs the backup-restore path (docs/42).
--  • Additive migrations (new tables, nullable columns, new policies) normally declare the previous release's schema.
--    A breaking (contract) migration declares itself, so no older build can be put back in service against it.
--  • Every new migration file must insert its own row (enforced by test/c92-schema-compat.test.ts).
--
-- The rows for 0051 and 0052 record what C.9.1 VERIFIED, not an assumption: the C.8 image (expecting
-- 0050_outbound_messages.sql) completed the full onboarding, malware-scanning and tenant-isolation journey against the
-- 0052 schema (docs/qa/c9.1-deployment-rehearsal.md §7).
CREATE TABLE schema_compat (
  name           TEXT PRIMARY KEY CHECK (name ~ '^\d{4}_.+\.sql$'),
  min_app_schema TEXT NOT NULL CHECK (min_app_schema ~ '^\d{4}_.+\.sql$'),
  kind           TEXT NOT NULL CHECK (kind IN ('additive', 'breaking')),
  evidence       TEXT NOT NULL,
  CHECK (min_app_schema <= name),
  CHECK (kind = 'additive' OR min_app_schema = name)
);
INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0051_outbox_delivery_lease.sql', '0050_outbound_messages.sql', 'additive', 'C.9.1 rehearsal: C.8 image ran the full journey against 0052'),
  ('0052_ai_gateway.sql', '0050_outbound_messages.sql', 'additive', 'C.9.1 rehearsal: C.8 image ran the full journey against 0052'),
  ('0053_schema_compatibility.sql', '0050_outbound_messages.sql', 'additive', 'new table only; older builds never read it');
-- Read by /readyz through the API's own connection (no tenant data; no RLS needed). The request role may read it.
GRANT SELECT ON schema_compat TO tropos_app;
