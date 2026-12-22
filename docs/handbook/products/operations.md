# Tropos Operations (apps/operations)

**Purpose:** the web console for everyone who runs or oversees part of the network:
- charge-point operators;
- fleet managers;
- organisation administrators;
- ministry analysts;
- site owners;
- REAP platform staff.

**Structure:**

| File | Role |
|---|---|
| `src/OpsApp.tsx` | The shell: role bar, navigation, toasts, exports, provenance, organisation switching |
| `src/Template.tsx` + `src/views/*.tsx` | The faithful port of the original Tropos design prototype. **Do not redesign** |
| `src/live.ts` | Loads Tropos Core data per role (`loadLive`) and maps it onto the template's values (`applyLive`) |
| `src/model/*.ts` | Pure, tested view models: `sessions`, `chargers`, `finance`, `cases` (disputes and support), `periods` (local reporting periods), `datasets` (data states), `format`, `screens` (navigation), `live-state` |
| `src/PlatformConsole.tsx` | Platform screens and the payment reconciliation screens |
| `server.mjs` | Production server: strict CSP, `/bff` cookie session, `/api` proxy |

**Modes:**
- **Live** (the default): only Tropos Core data. Until Core has answered for the role and the selected organisation, the screen says "Connecting…" or "Tropos Core is unavailable", with no figures (Phase 6.3).
- **Demo** (`?mode=demo`): the design samples, labelled as such.

**Organisation switching** clears the previous organisation's data; only the latest load for a role may apply (`model/live-state.ts`).

**Data states (Phase 6.4, `model/datasets.ts`, `model/live-state.ts`).** Every load records, per dataset, whether it loaded and when.

| State | What the person sees | Actions |
|---|---|---|
| loading | "Connecting to Tropos Core…", no figures | none |
| current | the data | allowed |
| partial | the data; the notice names the datasets that could not be loaded; their figures are "—", lists are empty with an explanation (never zero, never design samples) | allowed |
| refreshing | the data, labelled with the time it was loaded | allowed |
| stale | the data, labelled "Not current: last updated HH:MM" with the error | refunds, charger commands, tariff publishing and support replies are **paused** |
| unavailable | "Tropos Core is unavailable", no figures; retry, other roles, or demo mode | none |
| unauthorised (401/403) | "Your access has ended"; the role's data is cleared from the page | none |

**Rules.**
- Optional datasets (support cases, disputes, payments, revenue report, tariffs, schedule, depots, matrix, invitations, emissions, grid, plans, privacy, recommendations, audit) are tracked with `track()` and are `null` when they fail, never `[]`.
- **Samples are removed before live data is laid over the screen** (C.10.3C, B46). `src/model/samples.ts` lists every value of
  the prototype as either a sample or a state of the screen. A live screen starts from `withoutSamples()`. What Tropos Core
  does not supply is empty or "—". `tests/no-samples-live.test.ts` renders every live screen of every role for an empty, a failed
  and a sparse answer and fails when a sample appears, or when a new value is in neither list.
- **Amounts** are shown in the currency they were recorded in (`src/model/money.ts`). Nothing is converted.
- **Commands:** the charger dialog offers what it can send (hard reset). An unanswered command is "outcome unknown".
- **Support:** a reply is written in the case panel. The driver receives it as a notification in Tropos Driver. Tropos sends
  nothing to WhatsApp or by telephone, and the panel says so.
- **Site selection.**
  - Tariffs list the sites of the organisation in scope; there is no fixed operator or site.
  - The Energy view loads the organisation's own energy sites, with a site selector when there are several; there is no fixed demonstration site.

## Screen → code → API

The navigation per role is in `src/model/screens.ts` (`navFor`). The full file → endpoint list is in [reference/client-api-map.md](../reference/client-api-map.md#tropos-operations).

| Role (role bar) | Screens | Code | Main API |
|---|---|---|---|
| Charge operator | Overview, Chargers, Sessions | `views/OpOverview.tsx`, `Chargers.tsx`, `Sessions.tsx`; `model/chargers.ts`, `model/sessions.ts` | `/v1/chargers`, `/v1/chargers/{id}/commands`, `/v1/commands/{id}`, `/v1/sessions?scope=tenant` (the latest 60), `/v1/reports/sessions-daily` (totals and charts of the whole period), `/v1/reports/operator` |
| | Refunds & disputes, Support inbox | `views/Disputes.tsx`, `Support.tsx` | `/v1/support/cases`, `/decision`, `/reply`, `/v1/payments/{id}/refunds` |
| | Tariffs, Revenue | `views/Tariffs.tsx`, `Revenue.tsx`; `model/finance.ts` | `/v1/tariffs`, `/v1/payments`, `/v1/reports/operator` |
| | Payment reconciliation | `PlatformConsole.tsx` (`PaymentReconciliation`, `ReconCases`) | `/v1/payments/reconciliation`, `/v1/payments/unconfirmed`, `/v1/payments/recon-cases/*` |
| | Charger transactions | `PlatformConsole.tsx` | `/v1/csms/transactions`, `/resolve` |
| Fleet manager | Overview, Vehicles, Vehicle readiness, Charging schedule, Roles & data access, Depot, Cost analytics | `views/FleetOverview.tsx`, `Vehicles.tsx`, `Readiness.tsx`, `Schedule.tsx`, `FleetAccess.tsx`, `Depot.tsx`, `Costs.tsx` | `/v1/vehicles`, `/v1/fleet/readiness`, `/v1/fleet/schedule`, `/accept`, `/v1/fleet/depots`, `/v1/fleet/drivers`, `/v1/fleet/assignments`, `/v1/fleet/costs` |
| Organisation / government | Portfolio, Departments & budget, Users & access | `views/Portfolio.tsx`, `Departments.tsx`, `Access.tsx`; `AdminForms.tsx` | `/v1/sites`, `/v1/departments`, `/v1/users`, `/v1/invitations`, `/v1/access/matrix` |
| Ministry / national | National overview, Decarbonisation report, Grid impact | `views/National.tsx`, `Emissions.tsx`, `Grid.tsx` | `/v1/reports/national`, `/v1/reports/emissions`, `/v1/reports/grid` (aggregates with suppression; network data, not national statistics) |
| Site owner | Site performance | `views/HostSite.tsx` | `/v1/reports/host-statement` |
| Tropos admin | Organisations, Approvals & access, Incidents & security, Integrations & jobs, Subscriptions, Territories, Audit log, System health | `views/Admin.tsx`, `Audit.tsx`, `Health.tsx`; `PlatformConsole.tsx` | `/v1/tenants`, `/v1/platform/*`, `/v1/territories`, `/v1/audit-events`, `/v1/system/health`, `/v1/integrations/register` |
| Fleet driver | My vehicle, Privacy notice | `views/Driver.tsx`, `Notice.tsx` | `/v1/vehicles`, `/v1/me/privacy` |
| Energy orchestration | Energy flow | `views/Energy.tsx` | `/v1/energy/sites/{id}`, `/recommendations` (design: FUTURE) |

## Roles

`charge_operator`, `fleet_manager`, `org_admin`, `gov_analyst` and `utility_analyst`, `site_owner`, `platform_admin`, and `fleet_driver`. Permissions are in [docs/57 §1](../../57-reference.md).

## Limitations

- Demo-mode samples are not reconciled between screens ([11-technical-debt.md](../11-technical-debt.md)).
- Times are displayed, and reporting periods (today, month, quarter, year) are calculated, in Grenada's zone (P-2).
- Payments, chargers and the CSMS are simulated.
- Energy orchestration is a design (FUTURE).

## Tests

- **Unit:** `apps/operations/tests/*.test.ts` and `*.test.mjs` (view models, finance, live state, BFF, server).
- **Browser:** `tests/e2e/operations.spec.ts`, including Experience Centre links, accessibility, reconciliation, and the unavailable-Core behaviour.
