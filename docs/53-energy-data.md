# 53 · Energy data integrity and CSV import/export (Phase 5)

The rules every energy reading follows, wherever it comes from (ADR-0008). Code:
- `services/core-api/src/modules/energy-import.ts`
- `packages/shared/src/provenance.ts`

Tests: `services/core-api/test/energy-import.test.ts`.

## 1 · Principles

| Rule | How it is enforced |
|---|---|
| **Missing is not zero** | Empty cells, gaps, suspect values and meter resets are stored as `NULL` and shown as "—". KPIs say how many intervals they rest on, and they are not computed when coverage is too low. |
| **Every value has a source** | Each interval carries:<ul><li>`source`: measured / reported / calculated / estimated</li><li>`quality`</li><li>`provider`</li></ul> |
| **No invented resolution** | Hourly data split into 15-minute rows is marked `calculated`, never `measured` or `reported`. |
| **Live data wins** | Intervals written by a live connector (`measured`) are never overwritten by an import. They are counted in the result as `keptMeasured`. |
| **Corrections are visible** | Re-importing over an earlier import counts each replaced interval as `corrected` and writes an audit entry with the file's SHA-256. |
| **Read-only** | No import, export or connector can change equipment settings (`ENERGY_CONTROL_ENABLED = false`). |

## 2 · Import: `POST /v1/energy/sites/{id}/import`

Requires `energy.write` on the site. The body is `text/csv`, at most 100 000 rows; split larger files.

| Query | Values | Meaning |
|---|---|---|
| `interval` | `15` (default) or `60` | The interval length of the rows in the file |
| `mode` | `interval` (default) or `cumulative` | `interval`: energy in each interval. `cumulative`: register readings, differenced row to row |
| `dryRun` | `1` | Validate and return the report without writing anything |

**Columns.** The file needs `timestamp` and one or more of:
- `generation_kwh`
- `consumption_kwh`
- `grid_import_kwh`
- `grid_export_kwh`
- `battery_charge_kwh`
- `battery_discharge_kwh`
- `poa_irradiation_kwh_m2`

Unknown columns are reported.

**Timestamps.**
- Use ISO 8601 with an offset, or local time. Local time is read in the site's IANA time zone (Grenada: `America/Grenada`, UTC−4, no DST).
- Each row must start on an interval boundary.
- Duplicate timestamps are rejected. Out-of-order rows are accepted.

**Rejected rows.** The following are reported with their line number, and nothing is written while any error remains:
- a misaligned timestamp;
- an unparseable value;
- a negative interval value (use separate import and export columns).

**Cumulative registers.** A register that decreases is treated as a reset or a meter replacement. That interval is stored as missing, and `report.resets` counts it.

**Provenance on write:**

| Rows | Stored as | Provider |
|---|---|---|
| 15-minute rows | `reported` | `csv_import` |
| Hourly rows | Four `calculated` quarters, each a quarter of the hourly value | `csv_import` |

The response holds the validation report, plus the counts `written`, `corrected` and `keptMeasured`.

## 3 · Export: `GET /v1/energy/sites/{id}/intervals.csv`

Requires `energy.read`. It returns one row per interval, with UTC start, every metric, `source`, `quality`
and `provider`. Missing values are empty cells, never zero. The export round-trips through the import
for 15-minute data.

## 4 · Reports

Client reports (`/v1/energy/sites/{id}/report`):
- state each KPI's provenance and data basis;
- return `x-report-sha256` (the digest of the CSV form).

A customer acknowledges or disputes a report against that digest (docs/49 and §5). If the data
changes after review, the acknowledgement is refused.

## 5 · Maintenance workflow (alarm → work order → customer acknowledgement)

1. An alarm (from a connector, or raised manually) is linked to a corrective work order, either "Raise work order" on the alarm or `alarmId` on `POST /v1/work-orders`.
2. The technician schedules the work, starts it and closes it **with findings**, which are required. Closing clears the linked alarm and returns the device to service.
3. The customer (energy owner) confirms or disputes the completed work once (`POST /v1/work-orders/{id}/customer-acknowledgement`, permission `reports.acknowledge`; the staff who did the work cannot). A dispute needs a reason and alerts REAP. It never alters the technician's record.

Evidence:
- e2e "workflow 6" and "asset manager … runs a work order to closure";
- `test/acknowledgement.test.ts`.

## 6 · What is not claimed

- No vendor connector has been verified against real equipment. See docs/54 and docs/56.
- Emissions figures use the territory's configured factor, with its source and year. They are estimates of avoided emissions, not measured savings, and no factor is invented for territories without one (docs/47).
