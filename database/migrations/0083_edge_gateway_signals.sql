-- Tropos Edge monitoring (staging gap ST-05). Allocation block 0080–0089.
--
-- One row per problem and gateway, from the moment it is noticed until it is over. The worker opens and resolves them;
-- an operator is alerted when one opens and once when it ends, not every few minutes in between. A signal is an
-- observation about communication and data flow. It is never a diagnosis of the equipment.
CREATE TABLE edge_gateway_signals (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  gateway_id       TEXT NOT NULL REFERENCES edge_gateways(id),
  tenant_id        TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id   TEXT NOT NULL REFERENCES energy_sites(id),
  signal           TEXT NOT NULL CHECK (signal IN ('offline', 'telemetry_stale', 'equipment_unreachable', 'deliveries_rejected', 'queue_backlog', 'data_loss')),
  detail           JSONB NOT NULL DEFAULT '{}'::jsonb,
  opened_at        TIMESTAMPTZ NOT NULL,
  last_observed_at TIMESTAMPTZ NOT NULL,
  resolved_at      TIMESTAMPTZ,
  CHECK (last_observed_at >= opened_at AND (resolved_at IS NULL OR resolved_at >= opened_at))
);
CREATE UNIQUE INDEX edge_gateway_signals_one_open ON edge_gateway_signals (gateway_id, signal) WHERE resolved_at IS NULL;
CREATE INDEX edge_gateway_signals_recent ON edge_gateway_signals (gateway_id, opened_at DESC);
ALTER TABLE edge_gateway_signals ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON edge_gateway_signals USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
CREATE POLICY system_access ON edge_gateway_signals AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
-- People read them; only the worker (system path) writes them.
GRANT SELECT ON edge_gateway_signals TO tropos_app;
REVOKE INSERT, UPDATE, DELETE ON edge_gateway_signals FROM tropos_app;
REVOKE DELETE ON edge_gateway_signals FROM tropos_system;

-- The monitor looks at the last minutes of each gateway.
CREATE INDEX edge_batches_received ON edge_batches (gateway_id, received_at DESC);
CREATE INDEX edge_data_loss_reported ON edge_data_loss (gateway_id, reported_at DESC);

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0083_edge_gateway_signals.sql', '0080_edge_gateways.sql', 'additive', 'additive: one new table and two indexes; earlier builds neither read nor write it');

COMMENT ON TABLE edge_gateway_signals IS 'ST-05: open and past communication problems of an Edge gateway, opened and resolved by the worker. Not a diagnosis of equipment.';
