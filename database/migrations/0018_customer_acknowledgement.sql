-- 0018 — Customer acknowledgement of completed maintenance and of periodic energy reports.
-- The customer (energy owner) accepts or disputes; a dispute alerts REAP and never edits the work record.
ALTER TABLE work_orders ADD COLUMN customer_ack_status TEXT CHECK (customer_ack_status IN ('accepted','disputed'));
ALTER TABLE work_orders ADD COLUMN customer_ack_by TEXT REFERENCES users(id);
ALTER TABLE work_orders ADD COLUMN customer_ack_at TIMESTAMPTZ;
ALTER TABLE work_orders ADD COLUMN customer_ack_note TEXT;

CREATE TABLE report_acknowledgements (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id  TEXT NOT NULL REFERENCES energy_sites(id),
  kind            TEXT NOT NULL CHECK (kind IN ('performance','annual','maintenance','inspection')),
  period_from     DATE NOT NULL,
  period_to       DATE NOT NULL CHECK (period_to > period_from),
  status          TEXT NOT NULL CHECK (status IN ('accepted','disputed')),
  note            TEXT,
  report_sha256   TEXT NOT NULL CHECK (report_sha256 ~ '^[a-f0-9]{64}$'),
  acknowledged_by TEXT NOT NULL REFERENCES users(id),
  acknowledged_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX report_ack_site ON report_acknowledgements (energy_site_id, period_from DESC);
ALTER TABLE report_acknowledgements ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON report_acknowledgements USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
GRANT SELECT, INSERT ON report_acknowledgements TO tropos_app;
