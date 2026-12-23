-- Energy: what was true of a facility stays true after it is closed (C.10.7; completes 0093).
-- Block 0090–0099, shared maintenance (docs/98 §1).
--
-- Found by trying it: at a closed facility the capacity could still be changed, its commissioning date cleared and a new commissioning
-- begun, which changes what every earlier figure means; and a reading after the last day was accepted when a row marked "missing"
-- already stood in its place. Nothing here touches a facility that is open.

-- Commissioning, its corrections and the acceptance of equipment are work at the facility: none begins after the closing.
CREATE TRIGGER energy_site_must_be_open BEFORE INSERT ON energy_commissioning_records     FOR EACH ROW EXECUTE FUNCTION energy_site_must_be_open();
CREATE TRIGGER energy_site_must_be_open BEFORE INSERT ON energy_commissioning_corrections FOR EACH ROW EXECUTE FUNCTION energy_site_must_be_open();
CREATE TRIGGER energy_site_must_be_open BEFORE INSERT ON energy_legacy_commissioning      FOR EACH ROW EXECUTE FUNCTION energy_site_must_be_open();
CREATE TRIGGER energy_site_must_be_open BEFORE INSERT ON energy_recommissioning_records   FOR EACH ROW EXECUTE FUNCTION energy_site_must_be_open();
-- A connection to a data source is switched on only at an open facility.
CREATE TRIGGER energy_site_must_be_open_new BEFORE INSERT ON integration_connections FOR EACH ROW WHEN (NEW.enabled) EXECUTE FUNCTION energy_site_must_be_open();
CREATE TRIGGER energy_site_must_be_open_on  BEFORE UPDATE ON integration_connections FOR EACH ROW WHEN (NEW.enabled AND NOT OLD.enabled) EXECUTE FUNCTION energy_site_must_be_open();

-- The facts that give the earlier figures their meaning. Its name, coordinates and portfolio may still be corrected.
CREATE FUNCTION energy_sites_closed_history_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.tenant_id, NEW.dc_kwp, NEW.ac_kw, NEW.ref_yield_kwh_per_kwp_day, NEW.import_tariff_minor_per_kwh, NEW.export_credit_minor_per_kwh, NEW.tariffs_confirmed, NEW.timezone, NEW.territory, NEW.commissioned_on, NEW.commissioning_basis)
     IS DISTINCT FROM (OLD.tenant_id, OLD.dc_kwp, OLD.ac_kw, OLD.ref_yield_kwh_per_kwp_day, OLD.import_tariff_minor_per_kwh, OLD.export_credit_minor_per_kwh, OLD.tariffs_confirmed, OLD.timezone, OLD.territory, OLD.commissioned_on, OLD.commissioning_basis) THEN
    RAISE EXCEPTION 'This facility was closed on %. Its capacity, tariffs, time zone and commissioning are kept as they were. Reopen it first to correct them.', OLD.closed_on USING ERRCODE = 'TR001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_sites_closed_history_guard BEFORE UPDATE ON energy_sites FOR EACH ROW WHEN (OLD.closed_on IS NOT NULL) EXECUTE FUNCTION energy_sites_closed_history_guard();

-- The rule of 0093 for readings, also when a row is already there (an upsert fires the triggers of UPDATE for those rows).
CREATE TRIGGER energy_intervals_not_after_closing_update AFTER UPDATE ON energy_intervals REFERENCING NEW TABLE AS added
  FOR EACH STATEMENT EXECUTE FUNCTION energy_intervals_not_after_closing();

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0094_closed_facility_history.sql', '0080_edge_gateways.sql', 'additive', 'additive: guards that act only on a closed facility, which only a build that knows 0093 can close; no column, table or value changes');
