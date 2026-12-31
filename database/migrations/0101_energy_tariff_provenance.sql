-- What a tariff of a facility rests on (review of missing information, docs/qa/c9-calculation-verification.md §5).
--
-- A facility had two rates and one mark, "confirmed". Nothing said where the rates came from, from when to when they hold, and who compared them with a bill. A rate
-- confirmed for this year was called confirmed for every earlier year as well. Geography (territory), unit (minor units of the territory's currency for one kWh)
-- and value are there already. Nothing is filled in for a rate that is there: NULL is "not recorded". Issued reports keep the assumptions they were issued with.
ALTER TABLE energy_sites
  ADD COLUMN tariff_source         text CHECK (char_length(tariff_source) BETWEEN 3 AND 300),
  ADD COLUMN tariff_effective_from date,
  ADD COLUMN tariff_effective_to   date,
  ADD COLUMN tariffs_confirmed_by  text REFERENCES users(id),
  ADD COLUMN tariffs_confirmed_at  timestamptz,
  ADD CONSTRAINT energy_sites_tariff_period CHECK (tariff_effective_to >= tariff_effective_from);
COMMENT ON COLUMN energy_sites.tariff_source         IS 'Where both rates come from, for example the schedule or the bill of the utility. NULL: not recorded.';
COMMENT ON COLUMN energy_sites.tariff_effective_from IS 'First day on which both rates hold. NULL: not recorded.';
COMMENT ON COLUMN energy_sites.tariff_effective_to   IS 'Last day on which both rates hold. NULL: no end is known.';
COMMENT ON COLUMN energy_sites.tariffs_confirmed_by  IS 'Who compared both rates with a bill. NULL: nobody, or confirmed before migration 0101 (then see the audit log).';
COMMENT ON COLUMN energy_sites.tariffs_confirmed_at  IS 'When the rates were confirmed. NULL as for tariffs_confirmed_by.';

-- The rule of 0094, also for the new columns: at a closed facility they are kept as they were.
CREATE OR REPLACE FUNCTION energy_sites_closed_history_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.tenant_id, NEW.dc_kwp, NEW.ac_kw, NEW.ref_yield_kwh_per_kwp_day, NEW.import_tariff_minor_per_kwh, NEW.export_credit_minor_per_kwh, NEW.tariffs_confirmed, NEW.timezone, NEW.territory, NEW.commissioned_on, NEW.commissioning_basis,
      NEW.tariff_source, NEW.tariff_effective_from, NEW.tariff_effective_to, NEW.tariffs_confirmed_by, NEW.tariffs_confirmed_at)
     IS DISTINCT FROM (OLD.tenant_id, OLD.dc_kwp, OLD.ac_kw, OLD.ref_yield_kwh_per_kwp_day, OLD.import_tariff_minor_per_kwh, OLD.export_credit_minor_per_kwh, OLD.tariffs_confirmed, OLD.timezone, OLD.territory, OLD.commissioned_on, OLD.commissioning_basis,
      OLD.tariff_source, OLD.tariff_effective_from, OLD.tariff_effective_to, OLD.tariffs_confirmed_by, OLD.tariffs_confirmed_at) THEN
    RAISE EXCEPTION 'This facility was closed on %. Its capacity, tariffs, time zone and commissioning are kept as they were. Reopen it first to correct them.', OLD.closed_on USING ERRCODE = 'TR001';
  END IF;
  RETURN NEW;
END $$;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0101_energy_tariff_provenance.sql', '0080_edge_gateways.sql', 'additive', 'five nullable columns, one check on two of them and a guard that acts only on a closed facility; an earlier build neither reads nor writes them, and a rate that it changes keeps the older source until somebody corrects it');
