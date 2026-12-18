# ADR-0004 · Telemetry separated from business records
Status: accepted

**Decision.** High-frequency data goes in narrow tables keyed by (entity, timestamp): `energy_intervals` (15-min KPI source of truth), `device_readings`, `session_meter_values` and `vehicle_telemetry`. These are kept separate from transactional tables. Start as plain tables. When volume requires it, convert to native monthly partitions or TimescaleDB hypertables without changing the API. Retention: raw data for 13 months, rollups indefinitely (proposed; confirm with legal and clients).

**Rationale.** A 250 kWp site at 15-minute resolution is ~35k rows/year, and 1,000 sites ≈ 35M rows/year: comfortably within Postgres with partitioning. A separate time-series database isn't justified yet.
