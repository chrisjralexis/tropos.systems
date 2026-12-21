-- Tropos Edge delivery integrity (C.9I closure; docs/98 §4). Allocation block 0080–0089.
--
-- 1. A gateway repeats its health report when the response is lost. Each loss record now carries the gateway's own
--    stable id, so a repeated report is recorded once instead of overstating the loss.
-- 2. A gateway deletes its copy of a batch when the batch is acknowledged. The content hash lets Tropos Core refuse a
--    used batch id that arrives with different observations, instead of acknowledging readings it never stored.
-- Rows written before this migration keep NULL in both columns.

ALTER TABLE edge_data_loss ADD COLUMN loss_ref TEXT CHECK (loss_ref ~ '^[A-Za-z0-9_-]{8,64}$');
ALTER TABLE edge_data_loss ADD CONSTRAINT edge_data_loss_once UNIQUE (gateway_id, loss_ref);
ALTER TABLE edge_batches ADD COLUMN content_sha256 TEXT CHECK (content_sha256 ~ '^[0-9a-f]{64}$');

COMMENT ON COLUMN edge_data_loss.loss_ref IS 'The gateway''s stable id of the loss record; a repeated report is recorded once. NULL for agents that do not send one.';
COMMENT ON COLUMN edge_batches.content_sha256 IS 'SHA-256 of the observations acknowledged under this batch id.';

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0082_edge_delivery_integrity.sql', '0080_edge_gateways.sql', 'additive',
   'additive: two nullable columns and one unique constraint that never applies to NULL; an earlier build inserts without them');
