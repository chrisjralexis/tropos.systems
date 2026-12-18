> **Historical (Phase 2).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [the Energy guide](handbook/products/energy.md) in the [developer handbook](handbook/README.md).

# 14 · Tropos Energy: design integration and asset management

Status as of 30 Nov 2026, branch `feature/tropos-ecosystem-beta-readiness`.

## Design integration

`apps/energy` now renders the original Tropos Energy design
(`design/claude-design-2026-11-30/Tropos Energy.dc.html`). `tools/dc-to-react` converted it into
`src/Template.tsx` and `src/template.css`, which are maintained by hand from here on. Fonts are
self-hosted. The Phase 1 generic UI (`App.tsx`, `components.tsx`, `styles.css`, `format.ts`) has been
removed.

The design worked out its figures from an in-page synthetic series (`data()`, `alarmsFor()`).
`src/EnergyApp.tsx` builds the same values from Tropos Core instead. It keeps the design's labels,
its provenance badges (MEASURED, REPORTED, CALCULATED, ESTIMATED, NO DATA), the 30-day day-bar chart
with the selectable readout and table toggle, the status colours, the alarm list, the work-order
pills and the recommendation card.

## What reads and writes the API

| Area | Endpoint(s) | Who |
|---|---|---|
| Portfolio and KPIs | `GET /v1/energy/sites` | everyone with `energy.read`; savings are `null`, shown as "—", for roles without money access (O&M technician) |
| Site detail, chart, alarms, work orders | `GET /v1/energy/sites/:id`, `/recommendations` | site-scoped |
| Equipment register (warranty state, serial, service status) | `GET /v1/energy/devices`, `POST /v1/energy/sites/:id/devices`, `POST /v1/energy/devices/:id/update` | `energy.write` (asset manager) |
| Work orders: raise (site or device; corrective, preventive, inspection, thermal drone, power quality, commissioning) → schedule → start → close with findings | `POST /v1/work-orders`, `POST /v1/work-orders/:id/state` | `workorders.write` (asset manager, technician). Closing a work order requires findings, clears its linked alarm and puts the device back in service. |
| Client report: branded HTML (print to PDF) and formula-safe CSV | `GET /v1/energy/sites/:id/report?format=html\|csv` | `energy.read`; the export is audited |
| Simulated vendor ingestion: raw payload stored with SHA-256 (duplicates ignored), normalised to 15-minute REPORTED intervals | `POST /v1/integrations/:adapter/simulate`, `GET /v1/integrations/raw` | `energy.write`; only works while simulation is on |

There are 12 vendor adapters (Huawei, Fronius, SMA, Solis, Sungrow, Enphase, SolarEdge, GoodWe,
Deye/Sunsynk, Victron, Sigenergy, Modbus SunSpec). Each one reproduces the shape of that vendor's
payload and normalises it. No vendor account is connected, and every access path is marked "to
verify" (see `docs/06-integrations.md`).

## Planned 200 kWac facility

`esite_reap_200kwac` (St. David, 260 kWp DC, synthetic) has a target commissioning date of
2027-06-30. The API now returns `lifecycle: 'planned' | 'operating'`. A site counts as `operating`
only once it has been commissioned on or before the end of the reporting period. A planned site:

- is labelled **PLANNED · NO TELEMETRY** in the portfolio
- shows "—" with **NO DATA** for every performance figure, and never shows 0 kWh as if it were measured
- can't have telemetry ingested or equipment edited until it is commissioned.

## Data honesty rules enforced in the UI

- The performance ratio is shown only where irradiance is measured. Otherwise it is "—" with NO DATA,
  and the site status falls back to an estimated expected-yield ratio.
- Incomplete days are marked ◌, and the readout says that intervals are missing.
- Savings and avoided CO₂ are ESTIMATED. The grid emission factor `gd-grid-cm-2014` (0.634 kg/kWh) is
  marked "to verify".
- Recommendations are decision support only. Equipment control stays disabled
  (`POST /v1/energy/sites/:id/control` returns 403).

## Tests

- e2e (`tests/e2e/energy.spec.ts`, 6 tests): portfolio and provenance; planned site shows no data;
  equipment, work order to closure, and ingestion with duplicate rejection; client report; technician
  scope with no money and no asset edits; accessibility (axe, no serious or critical violations).
- API: `services/core-api/test/energy.test.ts`, `phase2-energy.test.ts`, `vendors.test.ts`.

## Known limitations

- Documents (datasheets, thermal images, power-quality reports) have API endpoints for registering
  metadata (`/v1/documents`) but no upload UI or object storage yet.
- Site creation and editing (`POST /v1/energy/sites`, `/update`) has no UI yet.
- Only a daily chart is shown. Hourly series exist in the API (`?bucket=hour`).
