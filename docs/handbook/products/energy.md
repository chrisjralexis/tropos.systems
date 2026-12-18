# Tropos Energy (apps/energy)

**Purpose:** monitoring and asset management for solar and storage, for:
- REAP's energy managers;
- client owners;
- O&M technicians.

It covers portfolio and site performance, data import, equipment, alarms, maintenance, inspections, documents and client reports.

**Structure:**

| File | Role |
|---|---|
| `src/EnergyApp.tsx` | Routing (`#/` portfolio; `#/site/<id>/<tab>`), data loading, site tabs |
| `src/Template.tsx` | Design port |
| `src/EnergyExtras.tsx` | Cards: data import, documents, maintenance, alarms, history, report scheduling, report acknowledgement |
| `src/Inspections.tsx` | Inspections and warranty |
| `src/Onboarding.tsx` | Onboarding checklist |
| `server.mjs` | Production server (CSP, `/bff`, `/api` proxy) |

## Screen → code → API

The full list is in [reference/client-api-map.md](../reference/client-api-map.md#tropos-energy).

| Screen | Code | Main API |
|---|---|---|
| Portfolio (`#/`) | `EnergyApp.tsx`, `Template.tsx` | `GET /v1/energy/sites` (KPIs per site; synthetic facilities excluded outside demo) |
| Site · Overview | `EnergyApp.tsx`; `Onboarding.tsx` (`OnboardingCard`); site form in `EnergyExtras.tsx` (`SiteForm`) | `/v1/energy/sites/{id}`, `/recommendations`, `/onboarding`, `/update` |
| Site · Performance | `EnergyApp.tsx` (tiles, chart; `PeriodChips`) | `/v1/energy/sites/{id}?bucket=day\|month\|year&from&to` (site time zone; gaps stay gaps) |
| Site · Equipment | `EnergyApp.tsx`; `HistoryCard` | `/v1/energy/sites/{id}/devices`, `/v1/energy/devices`, `/v1/energy/devices/{id}/history` |
| Site · Data & integrations | `EnergyDataCard` | `POST /v1/energy/sites/{id}/import?interval&mode&dryRun` (check, then import with the validation token), `/intervals.csv`, `/v1/integrations/adapters`, `/v1/integrations/raw` |
| Site · Maintenance | `MaintenanceCard`, `AlarmActions` | `/v1/work-orders`, `/assign`, `/assignees`, `/state`, `/v1/maintenance/plans`, `/v1/alarms/{id}/acknowledge` |
| Site · Inspections | `Inspections.tsx` (`InspectionsCard`) | `/v1/inspections`, `/findings`, `/submit`, `/close`, `/v1/findings/{id}/*` |
| Site · Documents | `DocumentsCard`, `WarrantyCard` | `/v1/documents`, `/v1/documents/upload` (scanned), `/v1/warranty-claims` |
| Site · Reports | `ScheduleReport`, `ReportAcknowledgementCard` | `/v1/energy/sites/{id}/report` (HTML/PDF, CSV), `/report/acknowledgements`, `/v1/reports/schedules`, `/v1/work-orders/{id}/customer-acknowledgement` |

## Roles

| Role | Can |
|---|---|
| `energy_manager` | Everything except control |
| `energy_owner` | Read their own sites; acknowledge reports and work |
| `om_technician` | Assigned work orders and inspections |
| `site_owner` | Read access where the site is shared |

**`energy.control` (equipment control) is held by no role and is disabled by design.**

## Data and calculations

- **Source data:** 15-minute intervals (`energy_intervals`, kWh, with source and quality).
- **KPIs** are computed in `packages/shared/src/domain/energy.ts` and `modules/energy.ts`, in the site's time zone:
  - performance ratio;
  - specific yield;
  - self-consumption and self-sufficiency;
  - expected generation;
  - savings, only with confirmed tariffs;
  - avoided CO₂.
- **Coverage:** below `MIN_COVERAGE` a value is marked incomplete; gaps are never filled.
- **Importing:** [docs/53](../../53-energy-data.md) and [docs/73](../../73-energy-pilot-onboarding.md) (synthetic samples in `docs/samples/energy`).

## Limitations

- No live vendor feed is enabled (§8 of the handbook).
- The REAP 200 kW AC / 223.2 kWp DC facility is a planned record with no telemetry.

## Tests

- **API:** `services/core-api/test/energy*.test.ts`, `report-integrity.test.ts`, `energy-samples.test.ts`.
- **Browser:** `tests/e2e/energy.spec.ts`.
- **App:** `apps/energy/tests`.
