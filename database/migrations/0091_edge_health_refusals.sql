-- Edge: a refused health report is visible in Energy (B49), and damages of unknown size are found quickly (B50).
-- Block 0090–0099, shared maintenance (docs/98 §1).
--
-- Only Tropos Core writes these columns, and only for a request whose signature it has verified. The reason is one of
-- this list: no text of a gateway, and no error message, is ever stored or shown. A request that is not signed by the
-- gateway's approved key leaves nothing here, because it could have come from anybody.
ALTER TABLE edge_gateways
  ADD COLUMN health_refused_at TIMESTAMPTZ,
  ADD COLUMN health_refused_reason TEXT CHECK (health_refused_reason IN ('unsupported_protocol', 'invalid_report', 'conflicting_loss')),
  ADD CONSTRAINT edge_gateways_health_refusal CHECK ((health_refused_at IS NULL) = (health_refused_reason IS NULL));
COMMENT ON COLUMN edge_gateways.health_refused_at IS 'When Tropos Core last refused a signed health report of this gateway. Compare with receivedAt in last_health: the later one says what holds now.';
COMMENT ON COLUMN edge_gateways.health_refused_reason IS 'Why, from a fixed list: unsupported_protocol, invalid_report, conflicting_loss. Never text sent by the gateway.';

-- A damaged gateway queue is an audit event (its size is unknown, so it is no row of edge_data_loss). The page of one
-- gateway and the monitor read them without going through an organisation's whole audit trail.
CREATE INDEX audit_events_edge_queue_damaged ON audit_events (target_id, occurred_at DESC) WHERE action = 'edge.queue.damaged';

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0091_edge_health_refusals.sql', '0080_edge_gateways.sql', 'additive', 'additive: two nullable columns that earlier builds neither read nor write, and one partial index');
