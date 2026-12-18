-- 0024 — Per-channel provenance for energy intervals (Phase 5.5; resolves the "row-level provenance" limitation).
-- An interval row has one source/quality/provider. Mixed-source sites (vendor-reported generation from an inverter
-- portal + consumption imported from utility CSV) could not hold both: the higher-ranked row blocked the import.
-- channel_provenance records, per channel, a source that differs from the row's own, e.g.
--   {"consumption": {"source": "measured", "quality": "good", "provider": "csv_import"}}
-- Readers use coalesce(channel_provenance->channel, row provenance). The precedence rule (tropos_interval_rank) is
-- unchanged and now applies per channel: an import fills only channels the row does not already hold.
ALTER TABLE energy_intervals ADD COLUMN channel_provenance JSONB NOT NULL DEFAULT '{}'::jsonb;
