-- 0015 — Indexes for hot lookups found by EXPLAIN ANALYZE on synthetic scale data (docs/evidence/phase4/perf-*.md).
CREATE INDEX IF NOT EXISTS sessions_site_ended_idx ON charging_sessions (site_id, ended_at DESC);   -- host statements, site reports
CREATE INDEX IF NOT EXISTS payments_session_idx ON payments (session_id) WHERE session_id IS NOT NULL;  -- receipts, finalise
CREATE INDEX IF NOT EXISTS payments_provider_ref_idx ON payments (provider, provider_ref);        -- webhooks, reconciliation
CREATE INDEX IF NOT EXISTS documents_owner_idx ON documents (owner_type, owner_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS energy_intervals_tenant_time_idx ON energy_intervals (tenant_id, interval_start);  -- portfolio aggregation
