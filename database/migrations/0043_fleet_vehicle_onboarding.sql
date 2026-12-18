-- 0043 — Customer fleet vehicle onboarding (Phase C.2.2D, defect C2-WF-01).
--
-- Fleet customers can now register and edit their own vehicles through the API (single and CSV), instead of a
-- developer inserting rows. Two schema additions support duplicate detection:
--   vin   optional 17-character vehicle identification number; unique across vehicles in use (a VIN identifies one
--         physical vehicle, whichever organisation registers it). Archived vehicles release their VIN and plate.
--   the existing per-organisation unique plate (0020) is kept.

ALTER TABLE vehicles ADD COLUMN vin TEXT CHECK (vin IS NULL OR vin ~ '^[A-HJ-NPR-Z0-9]{17}$');
CREATE UNIQUE INDEX vehicles_active_vin ON vehicles (vin) WHERE vin IS NOT NULL AND archived_at IS NULL;

COMMENT ON COLUMN vehicles.vin IS 'Vehicle identification number (ISO 3779, 17 characters, no I/O/Q), optional. Unique among vehicles in use.';
