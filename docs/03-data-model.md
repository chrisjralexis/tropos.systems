> **Historical (Phase 1).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Database and the generated data dictionary](handbook/07-database.md) in the [developer handbook](handbook/README.md).

# 6 · Shared data model and database schema

Migrations: [`database/migrations`](../database/migrations). Applied by `npm run db:migrate` (tracked in `schema_migrations`). Conventions are in [standards/DATA-STANDARDS.md](standards/DATA-STANDARDS.md).

```mermaid
erDiagram
  TENANTS ||--o{ MEMBERSHIPS : has
  USERS ||--o{ MEMBERSHIPS : holds
  TENANTS ||--o{ DEPARTMENTS : has
  TENANTS ||--o{ SITES : operates
  TENANTS ||--o{ SITES : "hosts (host_tenant_id)"
  SITES ||--o{ CHARGERS : contains
  CHARGERS ||--o{ CONNECTORS : has
  SITES ||--o{ TARIFF_VERSIONS : priced_by
  SITES }o--|| ENERGY_SITES : "powered by (optional)"
  TENANTS ||--o{ VEHICLES : owns
  USERS ||--o{ VEHICLES : owns
  VEHICLES ||--o{ VEHICLE_ASSIGNMENTS : assigned
  USERS ||--o{ CONSENTS : grants
  CONSENTS ||--o{ VEHICLE_TELEMETRY : authorises
  CONNECTORS ||--o{ CHARGING_SESSIONS : serves
  TARIFF_VERSIONS ||--o{ CHARGING_SESSIONS : prices
  CHARGING_SESSIONS ||--o{ SESSION_METER_VALUES : meters
  CHARGING_SESSIONS ||--o{ PAYMENTS : paid_by
  PAYMENTS ||--o{ REFUNDS : refunded_by
  USERS ||--|| WALLETS : has
  WALLETS ||--o{ LEDGER_ENTRIES : "balance = Σ"
  CHARGERS ||--o{ CHARGER_COMMANDS : receives
  TENANTS ||--o{ PORTFOLIOS : has
  PORTFOLIOS ||--o{ ENERGY_SITES : groups
  ENERGY_SITES ||--o{ ENERGY_DEVICES : contains
  ENERGY_SITES ||--o{ ENERGY_INTERVALS : "15-min telemetry"
  ENERGY_DEVICES ||--o{ DEVICE_READINGS : telemetry
  ENERGY_SITES ||--o{ ALARMS : raises
  ALARMS ||--o{ WORK_ORDERS : triggers
  TENANTS ||--o{ INTEGRATION_CONNECTIONS : configures
  TENANTS ||--o{ AUDIT_EVENTS : logs
```

## Entity groups

| Migration | Entities | Notes |
|---|---|---|
| 0001 identity & tenancy | tenants, users (`auth_subject` = IdP subject), memberships (role per tenant, optional `site_ids` narrowing), departments, audit_events (append-only), idempotency_keys | No passwords are stored |
| 0002 charging | sites (operator + optional host tenant), chargers (OCPP id, protocol, adapter, last_seen), connectors, tariff_versions, vehicles, vehicle_assignments, consents (revocation by timestamp), charging_sessions (state machine, meter Wh, priced totals with `gross = net + tax` CHECK, one active session per connector), charger_commands, wallets, ledger_entries, payments, refunds, support_cases | Card data is never stored (hosted fields; ADR-0005) |
| 0003 energy | portfolios, energy_sites (`energy_management_mode` limited to monitor/recommend by CHECK), energy_devices (multi-brand, adapter key, warranty), integration_connections (`secret_ref` only, never secrets), alarms, work_orders (incl. thermal drone and power-quality kinds), documents (object-storage refs + sha256) | Hierarchy: organisation → client tenant → portfolio → site → device |
| 0004 telemetry | energy_intervals, device_readings, session_meter_values, vehicle_telemetry (requires consent_id) | Partition-ready (ADR-0004) |
| 0005 RLS | `tropos_app` role, `tropos_visible()` / `tropos_user()`, policies on every tenant table, append-only grants | See [05-security-privacy.md](05-security-privacy.md) |

## Seed data

`services/core-api/src/db/seed.ts` loads **synthetic** fixtures from `@tropos/shared/fixtures`: 8 tenants, 11 users (`@example.invalid`), the 22-site registry (the same data the Driver ships), 14 vehicles, 4 energy installations with mixed brands (SMA + Victron, Huawei + Sungrow, Fronius + BYD, Deye), 35 days of 15-minute telemetry (13,440 intervals), alarms, work orders and 420 historical sessions priced from tariff versions. Documented injected scenarios: an inverter trip (lost 50 kWp for six days), a 6-hour residential comms gap, an offline charger, and a faulted connector.

## Known data caveats

- The 22 charger locations are design-team proposals and plausible placements, **not a verified registry**. Coordinates are kept as designed.
- Green Power and Government of Grenada entries are sample data; confirm naming and permission before any public use.
- Parish names were normalised to the canonical list (this changed 19 records from "St. George's" to "St. George").
