-- Edge monitoring: two more signals (B59). Block 0090–0099, shared maintenance (docs/98 §1).
--
--   health_refused   Tropos Core refuses the signed health reports of a gateway, and accepts none
--   health_missing   the gateway is in contact, but no health report has arrived
--
-- Nothing else changes: a problem still opens one row and is closed once, and only the worker writes them.
ALTER TABLE edge_gateway_signals DROP CONSTRAINT edge_gateway_signals_signal_check;
ALTER TABLE edge_gateway_signals ADD CONSTRAINT edge_gateway_signals_signal_check
  CHECK (signal IN ('offline', 'telemetry_stale', 'equipment_unreachable', 'deliveries_rejected', 'queue_backlog', 'data_loss', 'health_refused', 'health_missing'));

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0092_edge_health_signals.sql', '0080_edge_gateways.sql', 'additive', 'additive: the list of allowed signals grows by two; an earlier build writes only the first six, shows an unknown one by its name, and leaves an open one as it is');
