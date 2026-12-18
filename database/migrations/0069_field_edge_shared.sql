-- Field and Edge shared foundation (docs/98 §1–2; ADR-0009, ADR-0010). Allocation block 0069–0070.
--
-- 1. Equipment identity: energy_devices stays the ONE equipment register. Each device gets a non-secret asset reference
--    for QR labels. A reference grants nothing: resolving it re-checks the caller's access, and a reference can be
--    reissued (the old one stops resolving). No second asset registry.
-- 2. Service delegation: a provider organisation (e.g. REAP) may work on named installations of a customer organisation,
--    for named activities, within a time window, after the customer approves. Delegation never adds membership in the
--    customer tenant. Records are permanent: approve, decline and revoke are state changes; nothing is deleted.
-- 3. Source precedence: which acquisition source supplies a parameter when several report it (revenue meter, Edge,
--    manufacturer cloud, CSV, manual). Read by Edge ingestion and reconciliation (C.9E.1); defaults in packages/shared.

-- ── 1. Asset references ──
ALTER TABLE energy_devices ADD COLUMN asset_ref TEXT;
UPDATE energy_devices SET asset_ref = 'TA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)) WHERE asset_ref IS NULL;
ALTER TABLE energy_devices ALTER COLUMN asset_ref SET DEFAULT ('TA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)));
ALTER TABLE energy_devices ALTER COLUMN asset_ref SET NOT NULL;
ALTER TABLE energy_devices ADD CONSTRAINT energy_devices_asset_ref_format CHECK (asset_ref ~ '^TA-[0-9A-F]{16}$');
CREATE UNIQUE INDEX energy_devices_asset_ref ON energy_devices (asset_ref);
-- The request role may update existing columns of devices already (0005 grant); asset_ref changes only through the
-- reissue endpoint, which audits it.

-- ── 2. Service delegations ──
CREATE TABLE service_delegations (
  id                 TEXT PRIMARY KEY,
  provider_tenant_id TEXT NOT NULL REFERENCES tenants(id),
  customer_tenant_id TEXT NOT NULL REFERENCES tenants(id),
  energy_site_ids    TEXT[] NOT NULL,
  activities         TEXT[] NOT NULL,
  reference          TEXT,                          -- service agreement or purchase-order reference (optional)
  effective_from     TIMESTAMPTZ NOT NULL,
  expires_at         TIMESTAMPTZ NOT NULL,
  status             TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'active', 'declined', 'revoked')),
  requested_by       TEXT NOT NULL REFERENCES users(id),
  requested_at       TIMESTAMPTZ NOT NULL,
  decided_by         TEXT REFERENCES users(id),
  decided_at         TIMESTAMPTZ,
  decision_note      TEXT,
  revoked_by         TEXT REFERENCES users(id),
  revoked_at         TIMESTAMPTZ,
  revoke_reason      TEXT,
  CHECK (provider_tenant_id <> customer_tenant_id),
  CHECK (cardinality(energy_site_ids) BETWEEN 1 AND 200),
  CHECK (cardinality(activities) >= 1 AND activities <@ ARRAY['service_visit', 'preventive_maintenance', 'corrective_maintenance', 'inspection',
    'commissioning_support', 'measurement', 'uav_inspection', 'energy_audit', 'diagnostic_session']::text[]),
  CHECK (expires_at > effective_from AND expires_at <= effective_from + interval '3 years'),
  CHECK (status <> 'active' OR (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
  CHECK (status <> 'declined' OR (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
  CHECK (status <> 'revoked' OR (revoked_by IS NOT NULL AND revoked_at IS NOT NULL AND length(btrim(coalesce(revoke_reason, ''))) >= 5)),
  CHECK (reference IS NULL OR length(reference) <= 120)
);
CREATE INDEX service_delegations_provider ON service_delegations (provider_tenant_id, status);
CREATE INDEX service_delegations_customer ON service_delegations (customer_tenant_id, status);

ALTER TABLE service_delegations ENABLE ROW LEVEL SECURITY;
-- Both parties see the delegation; nobody else does.
CREATE POLICY service_delegations_parties ON service_delegations
  USING (tropos_visible(provider_tenant_id) OR tropos_visible(customer_tenant_id))
  WITH CHECK (tropos_visible(provider_tenant_id) OR tropos_visible(customer_tenant_id));
CREATE POLICY system_access ON service_delegations AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON service_delegations TO tropos_app;
REVOKE DELETE ON service_delegations FROM tropos_app, tropos_system;

-- Scope and parties never change after the proposal; state moves only forward; nothing is deleted.
CREATE FUNCTION service_delegations_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'service delegations are permanent records; revoke instead' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'proposed' THEN RAISE EXCEPTION 'a delegation starts as proposed' USING ERRCODE = '23514'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.provider_tenant_id, NEW.customer_tenant_id, NEW.energy_site_ids, NEW.activities, NEW.effective_from, NEW.expires_at,
      NEW.requested_by, NEW.requested_at, NEW.reference)
     IS DISTINCT FROM (OLD.provider_tenant_id, OLD.customer_tenant_id, OLD.energy_site_ids, OLD.activities, OLD.effective_from, OLD.expires_at,
      OLD.requested_by, OLD.requested_at, OLD.reference) THEN
    RAISE EXCEPTION 'the parties, installations, activities and period of a delegation cannot change; propose a new one' USING ERRCODE = '23514';
  END IF;
  IF OLD.status = NEW.status THEN
    IF (NEW.decided_by, NEW.decided_at, NEW.revoked_by, NEW.revoked_at, NEW.revoke_reason, NEW.decision_note)
       IS DISTINCT FROM (OLD.decided_by, OLD.decided_at, OLD.revoked_by, OLD.revoked_at, OLD.revoke_reason, OLD.decision_note) THEN
      RAISE EXCEPTION 'a delegation decision cannot be rewritten' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT ((OLD.status = 'proposed' AND NEW.status IN ('active', 'declined', 'revoked')) OR (OLD.status = 'active' AND NEW.status = 'revoked')) THEN
    RAISE EXCEPTION 'a delegation cannot move from % to %', OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;
  IF OLD.decided_by IS NOT NULL AND (NEW.decided_by, NEW.decided_at, NEW.decision_note) IS DISTINCT FROM (OLD.decided_by, OLD.decided_at, OLD.decision_note) THEN
    RAISE EXCEPTION 'a delegation decision cannot be rewritten' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER service_delegations_guard BEFORE INSERT OR UPDATE OR DELETE ON service_delegations
  FOR EACH ROW EXECUTE FUNCTION service_delegations_guard();

-- ── 3. Source precedence ──
CREATE TABLE energy_source_precedence (
  id             TEXT PRIMARY KEY,
  tenant_id      TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id TEXT REFERENCES energy_sites(id),   -- NULL = organisation default
  parameter      TEXT NOT NULL CHECK (parameter IN ('generation_energy', 'consumption_energy', 'export_energy', 'import_energy', 'ac_power', 'irradiance', 'module_temperature')),
  sources        TEXT[] NOT NULL CHECK (cardinality(sources) BETWEEN 1 AND 5
                   AND sources <@ ARRAY['revenue_meter', 'edge', 'manufacturer_cloud', 'csv', 'manual']::text[]),
  updated_by     TEXT NOT NULL REFERENCES users(id),
  updated_at     TIMESTAMPTZ NOT NULL,
  UNIQUE NULLS NOT DISTINCT (tenant_id, energy_site_id, parameter)
);
-- No source listed twice.
CREATE FUNCTION energy_source_precedence_distinct() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT count(DISTINCT s) FROM unnest(NEW.sources) s) <> cardinality(NEW.sources) THEN
    RAISE EXCEPTION 'a source may appear only once in a precedence order' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_source_precedence_distinct BEFORE INSERT OR UPDATE ON energy_source_precedence
  FOR EACH ROW EXECUTE FUNCTION energy_source_precedence_distinct();
ALTER TABLE energy_source_precedence ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON energy_source_precedence USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
CREATE POLICY system_access ON energy_source_precedence AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON energy_source_precedence TO tropos_app;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0069_field_edge_shared.sql', '0068_runtime_identity.sql', 'additive',
   'new tables and a defaulted, generated column; a 0068 build never reads them and its device inserts receive a default reference');

COMMENT ON TABLE service_delegations IS 'ADR-0009: provider organisation access to named customer installations for named activities and a period, approved by the customer.';
COMMENT ON COLUMN energy_devices.asset_ref IS 'Non-secret QR/label reference; resolving it re-checks access; reissue invalidates the old one.';
