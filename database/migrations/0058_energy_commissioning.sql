-- Phase C.9.4.4: a persisted commissioning checklist and operational-acceptance record for an Energy facility.
--
-- Before: a facility became "operating" the moment someone typed a commissioning date. Now a commissioning record holds
-- the checks (structured on the IEC 62446-1 categories; the edition must be confirmed by the engineer), their results,
-- the evidence documents, who prepared it and who accepted it. A record with a failed or untested item cannot be
-- accepted, and the person who prepared it cannot accept it. Acceptance with an operational-acceptance date sets the
-- site's commissioning date if none was recorded; it never moves an existing one. Records are kept, never deleted.
CREATE TABLE energy_commissioning_records (
  id                  TEXT PRIMARY KEY CHECK (id ~ '^ecr_[A-Za-z0-9_-]+$'),
  tenant_id           TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id      TEXT NOT NULL REFERENCES energy_sites(id),
  status              TEXT NOT NULL CHECK (status IN ('draft', 'submitted', 'accepted', 'rejected')),
  checklist           JSONB NOT NULL,
  standard_reference  TEXT NOT NULL,
  prepared_by         TEXT NOT NULL REFERENCES users(id),
  prepared_at         TIMESTAMPTZ NOT NULL,
  submitted_at        TIMESTAMPTZ,
  decided_by          TEXT REFERENCES users(id),
  decided_at          TIMESTAMPTZ,
  decision_note       TEXT CHECK (decision_note IS NULL OR length(decision_note) <= 2000),
  operational_acceptance_date DATE,
  CHECK (decided_by IS NULL OR decided_by <> prepared_by),
  CHECK ((status IN ('accepted', 'rejected')) = (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
  CHECK (status <> 'accepted' OR operational_acceptance_date IS NOT NULL)
);
CREATE INDEX energy_commissioning_site ON energy_commissioning_records (energy_site_id, prepared_at DESC);
-- One open (draft or submitted) record per facility at a time.
CREATE UNIQUE INDEX energy_commissioning_one_open ON energy_commissioning_records (energy_site_id) WHERE status IN ('draft', 'submitted');

ALTER TABLE energy_commissioning_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY energy_commissioning_tenant ON energy_commissioning_records USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
GRANT SELECT, INSERT, UPDATE ON energy_commissioning_records TO tropos_app;
REVOKE DELETE ON energy_commissioning_records FROM tropos_app;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0058_energy_commissioning.sql', '0053_schema_compatibility.sql', 'additive', 'new table only; older builds never read it');

COMMENT ON TABLE energy_commissioning_records IS 'C.9.4.4: commissioning checklist and operational acceptance (preparer and acceptor differ); never deleted.';
