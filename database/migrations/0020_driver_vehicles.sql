-- 0020 — Driver-registered vehicles (Phase 5.4).
-- 1. Drivers add their own vehicles in the app. Efficiency (km per kWh) is often unknown to the driver; it is
--    stored as unknown rather than guessed. Fleet vehicles keep their configured value.
ALTER TABLE vehicles ALTER COLUMN km_per_kwh DROP NOT NULL;
-- 2. A driver can remove a vehicle. The row is archived, not deleted: past sessions and receipts still
--    reference it. Archived vehicles are not listed and cannot be used to start charging.
ALTER TABLE vehicles ADD COLUMN archived_at TIMESTAMPTZ;
-- 3. Plates are unique per tenant among vehicles in use, so a plate can be registered again after removal.
ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_tenant_id_plate_key;
CREATE UNIQUE INDEX vehicles_active_plate ON vehicles (tenant_id, plate) WHERE archived_at IS NULL;
