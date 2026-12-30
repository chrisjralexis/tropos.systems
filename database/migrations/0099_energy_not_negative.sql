-- Stage 5 (regression of the energy figures, R02 and R03): an amount of energy cannot be negative.
--
-- The import of a file refuses such a value, and the indicators leave it out. The page, the charts and the portfolio added it up, so that one issued report had
-- two figures for the same energy (46 and 47 kWh). It could come in by the connector of a manufacturer or by a direct write. The rule stands here, below every
-- door: import and export, charge and discharge are channels of their own, each from 0 up. A value that is not to be believed is kept as "suspect" without a
-- number, and the raw answer of the manufacturer stays in telemetry_raw.
--
-- NOT VALID: rows that are there already are left as they are, and the change needs no long lock. PREFLIGHT for a database with real readings:
--   SELECT energy_site_id, count(*) FROM energy_intervals WHERE least(generation_kwh, consumption_kwh, grid_import_kwh, grid_export_kwh, battery_charge_kwh, battery_discharge_kwh, poa_irradiation_kwh_m2) < 0 GROUP BY 1;
ALTER TABLE energy_intervals ADD CONSTRAINT energy_intervals_not_negative CHECK (
  coalesce(least(generation_kwh, consumption_kwh, grid_import_kwh, grid_export_kwh, battery_charge_kwh, battery_discharge_kwh, poa_irradiation_kwh_m2), 0) >= 0) NOT VALID;
COMMENT ON CONSTRAINT energy_intervals_not_negative ON energy_intervals IS 'No channel is negative. A doubtful reading has no value and the quality "suspect".';

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0099_energy_not_negative.sql', '0080_edge_gateways.sql', 'additive', 'one rule more: an earlier build never writes a negative amount from a file or a simulation; from a connector (off by default) it would now get an error instead of storing one');
