-- 0011 — Regional configuration and REAP technical services (inspections, findings, warranty).

-- ── Regional configuration (versioned, centrally managed) ─────────────────────────────────────
ALTER TABLE territories
  ADD COLUMN utc_offset_hours NUMERIC(4,2),
  ADD COLUMN locale           TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN utility_name     TEXT,
  ADD COLUMN config_version   INT NOT NULL DEFAULT 1,
  ADD COLUMN updated_at       TIMESTAMPTZ;
UPDATE territories SET utc_offset_hours = -4 WHERE timezone IN ('America/Grenada','America/St_Lucia','America/St_Vincent','America/Dominica','America/Antigua','America/St_Kitts','America/Barbados','America/Port_of_Spain');

ALTER TABLE energy_sites ADD COLUMN tariffs_confirmed BOOLEAN NOT NULL DEFAULT false;

-- ── Inspections and findings ──────────────────────────────────────────────────────────────────
CREATE TABLE inspections (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id  TEXT NOT NULL REFERENCES energy_sites(id),
  kind            TEXT NOT NULL CHECK (kind IN ('thermal_drone','electrical','power_quality','commissioning','performance_diagnostic','preventive','warranty_assessment')),
  title           TEXT NOT NULL,
  standard        TEXT,                               -- e.g. IEC TS 62446-3 (thermography), IEC 62446-1 (commissioning)
  performed_on    DATE NOT NULL,
  inspector_user_id TEXT REFERENCES users(id),
  irradiance_wm2  NUMERIC(6,1),                       -- plane-of-array irradiance during thermography
  ambient_c       NUMERIC(5,1),
  conditions      TEXT,
  summary         TEXT,
  validity_note   TEXT,                               -- e.g. irradiance below the thermography minimum
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','closed')),
  created_by      TEXT NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL,
  submitted_at    TIMESTAMPTZ,
  closed_at       TIMESTAMPTZ,
  closed_by       TEXT REFERENCES users(id)
);
CREATE INDEX inspections_site ON inspections (energy_site_id, performed_on DESC);

CREATE TABLE inspection_findings (
  id              TEXT PRIMARY KEY,
  inspection_id   TEXT NOT NULL REFERENCES inspections(id),
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id  TEXT NOT NULL REFERENCES energy_sites(id),
  device_id       TEXT REFERENCES energy_devices(id),
  equipment_ref   TEXT,                               -- e.g. INV2 / string S04 / module M12
  location        TEXT,                               -- array, row, roof section
  lat             DOUBLE PRECISION,
  lng             DOUBLE PRECISION,
  defect_class    TEXT NOT NULL CHECK (defect_class IN ('hotspot','bypass_diode','cell_crack','soiling','shading','string_offline','connector_overheating','inverter_fault','cabling','earthing','protection','labelling','vegetation','structural','pq_voltage','pq_harmonics','pq_flicker','documentation','other')),
  severity        TEXT NOT NULL CHECK (severity IN ('critical','major','minor','observation')),
  observation     TEXT NOT NULL,
  delta_t_c       NUMERIC(5,1),                       -- thermal anomaly ΔT versus reference (°C)
  recommendation  TEXT,
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','work_ordered','resolved','risk_accepted')),
  work_order_id   TEXT REFERENCES work_orders(id),
  evidence_document_id TEXT REFERENCES documents(id),
  resolution_note TEXT,
  created_by      TEXT NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL,
  resolved_at     TIMESTAMPTZ,
  resolved_by     TEXT REFERENCES users(id)
);
CREATE INDEX findings_inspection ON inspection_findings (inspection_id);
CREATE INDEX findings_open ON inspection_findings (energy_site_id) WHERE status IN ('open','work_ordered');

-- ── Warranty claims and equipment replacement ─────────────────────────────────────────────────
ALTER TABLE energy_devices
  ADD COLUMN decommissioned_on DATE,
  ADD COLUMN replaced_by       TEXT REFERENCES energy_devices(id);

CREATE TABLE warranty_claims (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id  TEXT NOT NULL REFERENCES energy_sites(id),
  device_id       TEXT NOT NULL REFERENCES energy_devices(id),
  finding_id      TEXT REFERENCES inspection_findings(id),
  fault_description TEXT NOT NULL,
  manufacturer_ref TEXT,                              -- RMA / case number issued by the manufacturer
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected','replaced','closed')),
  history         JSONB NOT NULL DEFAULT '[]',
  replacement_device_id TEXT REFERENCES energy_devices(id),
  created_by      TEXT NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL
);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['inspections','inspection_findings','warranty_claims'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO tropos_app', t);
  END LOOP;
END $$;

-- ── Client report family and scheduled preparation (delivery: download only; email disabled) ─
ALTER TABLE report_schedules DROP CONSTRAINT IF EXISTS report_schedules_cadence_check;
ALTER TABLE report_schedules ADD CONSTRAINT report_schedules_cadence_check CHECK (cadence IN ('monthly','quarterly','annual'));
ALTER TABLE report_schedules
  ADD COLUMN report_kind TEXT NOT NULL DEFAULT 'performance' CHECK (report_kind IN ('performance','annual','maintenance','inspection')),
  ADD COLUMN delivery    TEXT NOT NULL DEFAULT 'download' CHECK (delivery IN ('download'));  -- email added only after an approved mail provider

-- ── Versioned territory configuration (Caribbean expansion) ─────────────────────────────────
-- New territories start 'planned' with no factor until one is approved; activation is a two-person decision.
ALTER TABLE territories ALTER COLUMN emission_factor_id DROP NOT NULL;
ALTER TABLE territories ADD COLUMN source_note TEXT, ADD COLUMN vat_verified BOOLEAN NOT NULL DEFAULT false;
UPDATE territories SET utility_name='GRENLEC', source_note='Seed values from Phase 1–3 (VAT 15 % and CDM PSB0023 factor flagged for verification)' WHERE code='GD';
CREATE TABLE territory_versions (
  code        CHAR(2) NOT NULL REFERENCES territories(code),
  version     INT NOT NULL,
  snapshot    JSONB NOT NULL,
  reason      TEXT NOT NULL,
  changed_by  TEXT,                                  -- no FK: history must survive user erasure and dev reseeds
  changed_at  TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (code, version)
);
INSERT INTO territory_versions (code, version, snapshot, reason, changed_by, changed_at)
  SELECT code, config_version, to_jsonb(t) - 'updated_at', 'baseline at migration 0011', NULL, now() FROM territories t;
CREATE TRIGGER territory_versions_immutable BEFORE UPDATE OR DELETE ON territory_versions FOR EACH ROW EXECUTE FUNCTION tropos_block_delete();
ALTER TABLE approval_requests DROP CONSTRAINT approval_requests_kind_check;
ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_kind_check CHECK (kind IN ('support_access','tenant_suspend','tenant_reactivate','retention_shorten','territory_activate'));
