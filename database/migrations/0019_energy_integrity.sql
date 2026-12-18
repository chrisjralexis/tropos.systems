-- 0019 — Energy data integrity (Phase 5.2).
-- 1. Raw-payload de-duplication is per source and site, not global: an identical payload for another
--    customer's plant (e.g. an all-zero night) is that plant's data, not a duplicate.
ALTER TABLE telemetry_raw DROP CONSTRAINT IF EXISTS telemetry_raw_adapter_sha256_key;
CREATE UNIQUE INDEX telemetry_raw_dedupe ON telemetry_raw (adapter, source_ref, (coalesce(energy_site_id, '')), sha256);

-- 2. One data-source precedence rule for every writer (docs/53 §1). An interval row is replaced only by a
--    source of equal or higher rank; simulated and missing rows never displace real data. Mirrors
--    INTERVAL_RANK in packages/shared/src/domain/data-precedence.ts (tested together).
CREATE FUNCTION tropos_interval_rank(source TEXT, quality TEXT, provider TEXT) RETURNS INT
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN quality IN ('missing', 'simulated') THEN 0
    WHEN source = 'measured' THEN 50
    WHEN source = 'reported' AND provider NOT IN ('csv_import', 'manual') THEN 40
    WHEN source = 'reported' THEN 30
    WHEN source = 'calculated' THEN 20
    WHEN source = 'estimated' THEN 10
    ELSE 0 END
$$;
