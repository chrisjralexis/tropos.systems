-- Phase C.9.5 F1: close the commissioning bypass.
--
-- Before: POST /v1/energy/sites and /v1/energy/sites/:id/update accepted `commissionedOn` and wrote
-- energy_sites.commissioned_on directly, so one energy.write user could make a planned facility "operating"
-- without the two-person acceptance of 0058. Now the actual commissioning date has a recorded basis:
--   commissioning_record  — an accepted energy_commissioning_records row with that operational-acceptance date;
--   legacy_attested       — an audited attestation for a facility commissioned before Tropos (no record invented);
--   legacy_unverified     — dates that existed before this migration, and synthetic demonstration assets.
-- A planned facility carries only target_commissioning_on, which never makes it operating.
-- A trigger enforces the basis for every writer, including reviewed system code.
ALTER TABLE energy_sites
  ADD COLUMN target_commissioning_on DATE,
  ADD COLUMN commissioning_basis TEXT CHECK (commissioning_basis IN ('commissioning_record', 'legacy_attested', 'legacy_unverified'));

CREATE TABLE energy_legacy_commissioning (
  id                    TEXT PRIMARY KEY CHECK (id ~ '^elc_[A-Za-z0-9_-]+$'),
  tenant_id             TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id        TEXT NOT NULL UNIQUE REFERENCES energy_sites(id),
  in_service_on         DATE NOT NULL,
  statement             TEXT NOT NULL CHECK (length(statement) BETWEEN 20 AND 2000),
  evidence_document_id  TEXT REFERENCES documents(id),
  attested_by           TEXT NOT NULL REFERENCES users(id),
  attested_at           TIMESTAMPTZ NOT NULL
);
ALTER TABLE energy_legacy_commissioning ENABLE ROW LEVEL SECURITY;
CREATE POLICY energy_legacy_commissioning_tenant ON energy_legacy_commissioning USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
GRANT SELECT, INSERT ON energy_legacy_commissioning TO tropos_app;
REVOKE UPDATE, DELETE ON energy_legacy_commissioning FROM tropos_app;

-- Existing dates: an accepted record with the same date proves the basis; anything else is legacy_unverified.
UPDATE energy_sites s SET commissioning_basis = CASE
  WHEN EXISTS (SELECT 1 FROM energy_commissioning_records r WHERE r.energy_site_id = s.id AND r.status = 'accepted' AND r.operational_acceptance_date = s.commissioned_on)
  THEN 'commissioning_record' ELSE 'legacy_unverified' END
WHERE s.commissioned_on IS NOT NULL;

ALTER TABLE energy_sites ADD CONSTRAINT energy_sites_commissioning_basis_present
  CHECK ((commissioned_on IS NULL) = (commissioning_basis IS NULL));

CREATE FUNCTION energy_sites_commissioning_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.commissioned_on IS NOT DISTINCT FROM OLD.commissioned_on AND NEW.commissioning_basis IS NOT DISTINCT FROM OLD.commissioning_basis THEN
    RETURN NEW;
  END IF;
  IF NEW.commissioned_on IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.commissioned_on IS NOT NULL THEN
    RAISE EXCEPTION 'energy site %: a commissioning date is never moved once recorded', NEW.id USING ERRCODE = '23514';
  END IF;
  IF NEW.commissioning_basis = 'commissioning_record' THEN
    IF NOT EXISTS (SELECT 1 FROM energy_commissioning_records r WHERE r.energy_site_id = NEW.id AND r.status = 'accepted' AND r.operational_acceptance_date = NEW.commissioned_on) THEN
      RAISE EXCEPTION 'energy site %: no accepted commissioning record with operational-acceptance date %', NEW.id, NEW.commissioned_on USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.commissioning_basis = 'legacy_attested' THEN
    IF NOT EXISTS (SELECT 1 FROM energy_legacy_commissioning l WHERE l.energy_site_id = NEW.id AND l.in_service_on = NEW.commissioned_on) THEN
      RAISE EXCEPTION 'energy site %: no legacy attestation with in-service date %', NEW.id, NEW.commissioned_on USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.commissioning_basis = 'legacy_unverified' THEN
    IF NEW.record_kind <> 'synthetic' THEN
      RAISE EXCEPTION 'energy site %: an unverified commissioning date is allowed only for synthetic demonstration assets', NEW.id USING ERRCODE = '23514';
    END IF;
  ELSE
    RAISE EXCEPTION 'energy site %: a commissioning date needs a basis', NEW.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_sites_commissioning_guard BEFORE INSERT OR UPDATE ON energy_sites
  FOR EACH ROW EXECUTE FUNCTION energy_sites_commissioning_guard();

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0059_energy_commissioning_basis.sql', '0059_energy_commissioning_basis.sql', 'breaking',
   'older builds write commissioned_on without a basis; the trigger and CHECK refuse those writes, so the app must ship with this schema');

COMMENT ON TABLE energy_legacy_commissioning IS 'C.9.5 F1: audited in-service attestation for facilities commissioned before Tropos; never a commissioning record.';
COMMENT ON COLUMN energy_sites.target_commissioning_on IS 'C.9.5 F1: planned commissioning target; never makes a facility operating.';
