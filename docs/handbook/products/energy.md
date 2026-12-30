# Tropos Energy (apps/energy)

**Purpose:** monitoring and asset management for solar and storage, for:
- REAP's energy managers;
- client owners;
- O&M technicians.

It covers portfolio and site performance, data import, equipment, commissioning, alarms, maintenance, inspections, documents
and controlled client reports. It is also the office side of [Field](field.md) and [Edge](edge.md).

## Workflows

1. **Bring a facility in:** register it, import or connect its data, complete the onboarding list, commission it (one person records, another accepts).
2. **Find what waits for you:** `src/Waiting.tsx`, above the portfolio, shows only what this person can decide (`/v1/energy/waiting`).
3. **See what needs attention:** the portfolio and Maintenance use one list (`src/attention.ts`). "No action needed" appears only when nothing waits for the reader.
4. **Maintain:** alarm → work order → assign → do → customer accepts or disputes.
5. **Report:** prepare → submit → approve (another person) → issue → the customer accepts or disputes that exact document. A correction is a new revision; an issued document never changes.
6. **Follow a low output:** the output check on *Performance* → a work order with the finding → the visit in Tropos Field → seven days later, what the
   readings show ([docs/119](../../119-shared-intelligence.md)). Completed is not recovered.
7. **Ask:** the Copilot explains a site's figures ([Intelligence](intelligence.md); off outside the demo).

## Entry points and modules

| File (`apps/energy/`) | Role |
|---|---|
| `src/EnergyApp.tsx` | Routing, data loading, the frame of every page |
| `src/Template.tsx` | Layout from the original design |
| `src/PortfolioWorkspace.tsx`, `AttentionCard.tsx`, `attention.ts` | Portfolio and the list of what needs attention |
| `src/Waiting.tsx`, `OrganisationCopy.tsx` | What waits for this person; the copy of the organisation's records |
| `src/SiteStatus.tsx`, `series.ts` | A facility at a glance; daily series with gaps |
| `src/Commissioning.tsx`, `Onboarding.tsx`, `SetupSummary.tsx` | Setup and commissioning |
| `src/Maintenance.tsx`, `EnergyExtras.tsx`, `Inspections.tsx` | Maintenance; data import, documents, alarms, schedules; inspections and warranty |
| `src/Reports.tsx` | Controlled reports |
| `src/FieldWork.tsx`, `FieldDispatch.tsx`, `FieldReview.tsx`, `EdgeConnectivity.tsx` | Field work and Edge |
| `src/OutputCheck.tsx` | The output check, its jobs, and which service company may see a finding |
| `src/Copilot.tsx`, `SolarResource.tsx`, `Reporting.tsx` | Copilot, solar resource, consent for cross-product reporting |
| `src/load.ts`, `dates.ts` | Loading states; dates at the facility |
| `server.mjs` | Production server (CSP, `/bff`, `/api` proxy) |

## Screen → code → API

Addresses: `#/` portfolio, `#/maintenance`, `#/field`, `#/edge`, `#/site/<id>/<tab>`. The tabs are `SITE_TABS` in `EnergyApp.tsx`.
Every file with its endpoints: [client → API map](../reference/client-api-map.md#tropos-energy).

| Screen | Code | Main API |
|---|---|---|
| Portfolio | `PortfolioWorkspace.tsx`, `AttentionCard.tsx` | `/v1/energy/sites`, `/v1/energy/maintenance/portfolio` |
| Maintenance | `Maintenance.tsx` | `/v1/energy/maintenance/portfolio` |
| Site · `overview` | `SiteStatus.tsx`, `SetupSummary.tsx` | `/v1/energy/sites/{id}` |
| Site · `performance` | `EnergyApp.tsx`, `Copilot.tsx`, `OutputCheck.tsx` | `/v1/energy/sites/{id}?bucket&from&to` (site time zone; gaps stay gaps), `/recommendations`, `/copilot`, `/output-check` |
| Site · `resource` | `SolarResource.tsx` | `/v1/public-data/solar-resource` |
| Site · `equipment` | `EnergyApp.tsx`; `HistoryCard` | `/v1/energy/sites/{id}/devices`, `/v1/energy/devices/{id}/history` |
| Site · `commissioning` | `Commissioning.tsx`, `Onboarding.tsx` | `/v1/energy/sites/{id}/commissioning`, `/v1/energy/commissioning/{id}/submit`, `/decision`; `/onboarding` |
| Site · `maintenance` | `EnergyExtras.tsx` (`MaintenanceCard`, `AlarmActions`) | `/v1/work-orders`, `/assign`, `/state`, `/v1/maintenance/plans`, `/v1/alarms/{id}/acknowledge` |
| Site · `inspections` | `Inspections.tsx` | `/v1/inspections`, `/findings`, `/submit`, `/close`, `/v1/findings/{id}/*` |
| Site · `documents` | `DocumentsCard`, `WarrantyCard` | `/v1/documents`, `/v1/documents/upload` (scanned), `/v1/warranty-claims` |
| Site · `reports` | `Reports.tsx`, `ScheduleReport` | `/v1/energy/sites/{id}/reports`, `/v1/energy/reports/{id}/*`, `/v1/energy/report-revisions/{id}/*`, `/v1/reports/schedules` |
| Site · `data` | `EnergyDataCard` | `POST /v1/energy/sites/{id}/import` (check, then import with the token), `/intervals.csv`, `/v1/integrations/adapters`, `/v1/integrations/raw` |

**In Core:** `modules/energy*.ts`, `assets.ts`, `maintenance.ts`, `portfolio-maintenance.ts`; `services/energy-report.ts`,
`energy-connectors.ts`, `commissioning-report.ts`. **Tables:** [Energy and maintenance](../reference/schema.md#energy-and-maintenance).

## Roles

| Role | Can |
|---|---|
| `energy_manager` | Everything except control. Two people are needed for a report and for commissioning: nobody approves their own work |
| `energy_owner` | Read their own sites; accept or dispute reports and finished work, which nobody else can do for them; approve a service provider's access |
| `energy_owner` for every facility | Besides: the copy of the organisation's records, when it is turned on ([112](../../112-organisation-copy-and-leaving.md)) |
| `om_technician` | Assigned work orders and inspections on named sites |
| Field roles | [Field guide](field.md#permissions-and-boundaries) |
| `site_owner` | Read access where the site is shared |

**`energy.control` (equipment control) is held by no role and is disabled by design.**

## Data and calculations

- **Source data:** 15-minute intervals (`energy_intervals`, kWh, with source and quality).
- **KPIs** are computed in `packages/shared/src/domain/energy.ts` and `modules/energy.ts`, in the site's time zone:
  - performance ratio;
  - specific yield;
  - self-consumption, the solar share of the consumption, savings from solar energy and the change of the bill with a battery: one policy, `domain/solar-use.ts` ([53 §2a](../../53-energy-data.md));
  - expected generation;
  - avoided CO₂.
- **Coverage:** below `MIN_COVERAGE` a value is marked incomplete; gaps are never filled. A source without readings at night is recognised (`onlyNightsMissing`) and named, not corrected.
- **Which source wins** when several supply the same value: `domain/data-precedence.ts`, settable per site.
- **Importing:** [docs/53](../../53-energy-data.md) and [docs/73](../../73-energy-pilot-onboarding.md) (synthetic samples in `docs/samples/energy`).

## Rules that must stay

- Missing days are drawn as gaps and named in reports ("no data"), never added as zero.
- An estimate is called an estimate. Savings need confirmed tariffs.
- A figure that the readings do not prove is "—" with its reason, on the page, in the report and for the assistant. Never compute it a second time somewhere else.
- A report is not submitted, approved or issued when its figures or its method have changed since it was prepared.
- An issued report is never changed. The customer accepts a stored document with its checksum.
- An issued report states its status today beside the unchanged original.
- Dates are days at the facility (`onDay`), not of the browser.
- **Closing is not deleting.** A facility is closed and reopened by two people (`modules/energy-lifecycle.ts`). The database refuses new work, equipment, inspections, visits, gateways and later readings for a closed facility, whoever writes them (migration 0093), and any change of what gives its history its meaning: capacity, tariffs, time zone, commissioning (0094). It is in no list of operating facilities and in no total of a period after its last day. In the totals of earlier periods it stays, with what it produced; the last month counts to its last day. It still counts as one of the customer's licensed sites (`modules/saas.ts`): a decision of the owner, OA-C106-01 (d).
- **Figures of the past do not change by what happens later.** Yield, availability and missing data are judged over the days on which the facility was in service (`serviceWindow` in `packages/shared`), and availability with the equipment that stood there then, replaced inverters included.
- **Replaced equipment is accepted on its own.** The checklist and the two people are those of commissioning. The facility's commissioning date and records are never touched.

## Configuration

`TROPOS_API_URL` (web server), `VITE_TROPOS_API_URL` (only for a build that calls Core directly). In Core: `CAP_*` for the energy
capabilities, `ENERGY_CONNECTORS=off`, `UPLOAD_SCANNER`, `REPORTS_INCLUDE_SYNTHETIC` ([all settings](../../57-reference.md)).

## Integration status

CSV import is approved for production. Every manufacturer's feed is simulated or tested against a synthetic counterpart and off ([08](../08-integrations.md)).

## Limitations

- The REAP 200 kW AC / 223.2 kWp DC facility is a planned record with no telemetry.
- Expected yield uses a fixed reference, not measured weather (B24).
- What a facility must fulfil before it is closed, and which tests replaced equipment needs, is REAP's to decide (OA-C106-01). Tropos asks for a reason, a date, evidence and two people, and judges nothing.
- Who may approve which kind of report is not differentiated yet (B36, OA-C963-01).

## Tests

- **API:** `services/core-api/test/energy*.test.ts`, `report-integrity`, `energy-samples`, `c94-energy-commissioning`, `c96*`, `c962-*`, `c963-*`, `c9r-*`.
- **Calculations against worked examples:** `packages/shared/test/c9-kpi-reference.test.ts`.
- **App:** `apps/energy/tests`. **Browser:** `tests/e2e/energy.spec.ts`, `energy-phase-c1.spec.ts`, `c91-energy-access.spec.ts`, `c103a-product.spec.ts`, `c103b-product.spec.ts`.
- **Fixtures:** `packages/shared/src/fixtures/ecosystem.ts`, sample files in `docs/samples/energy`.

## Extending it safely

| To add | Do |
|---|---|
| **An indicator** | The calculation in `packages/shared/src/domain/energy.ts` with a worked example as test; coverage and source with the value; then the tile and the report |
| **A site tab** | `SITE_TABS`, one file per area, components from `@tropos/ui-web` |
| **Something that needs attention** | `attention.ts` only, so that the portfolio and Maintenance agree |
| **A report section** | `services/energy-report.ts`; say what is missing; `scripts/gen-report-samples.mjs` renews the samples |
| **A manufacturer** | [08 · Integrations](../08-integrations.md) |
