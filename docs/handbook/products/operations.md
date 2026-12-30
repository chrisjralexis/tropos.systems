# Tropos Operations (apps/operations)

**Purpose:** the web console for everyone who runs or oversees part of the network:
- charge-point operators;
- fleet managers;
- organisation administrators;
- ministry analysts;
- site owners;
- REAP platform staff.

## Workflows

1. **Run the network:** watch chargers and sessions, reset a charger, answer support cases, decide refunds.
2. **Money:** publish tariffs, read revenue, resolve payments with an unknown outcome (two people).
3. **Fleet:** prepare vehicles for tomorrow, compare and accept a charging plan (advice only), costs, who may see what.
4. **Organisation:** people, departments, access.
5. **Institutions:** suppressed totals for ministries and utilities.
6. **Platform (REAP):** organisations, two-person approvals, incidents, jobs, storage, subscriptions, AI budgets, health.

## Entry points and modules

| File | Role |
|---|---|
| `src/OpsApp.tsx` | The shell: role bar, navigation, toasts, exports, provenance, organisation switching |
| `src/Template.tsx` + `src/views/*.tsx` | The faithful port of the original Tropos design prototype. **Do not redesign** |
| `src/live.ts` | Loads Tropos Core data per role (`loadLive`) and maps it onto the template's values (`applyLive`) |
| `src/model/*.ts` | Pure, tested view models: `sessions`, `chargers`, `finance`, `cases` (disputes and support), `periods` (local reporting periods), `datasets` (data states), `format`, `screens` (navigation), `live-state` |
| `src/PlatformConsole.tsx` | Platform screens and the payment reconciliation screens |
| `src/Workflows.tsx` | Case assignment, failed jobs, charger maintenance, messages |
| `services/core-api/src/services/charger-evidence.ts` | Which chargers need investigation: evidence of an outage, or only missing data ([docs/120](../../120-intelligence-of-every-product.md)) |
| `src/FleetPlanDetail.tsx`, `StorageReconciliation.tsx`, `AiControls.tsx`, `AdminForms.tsx`, `Invitation.tsx` | One screen or form each |
| `src/showcase.tsx` | The design system with every state: `/design-system.html` |
| `public/start.html` | The Experience Centre |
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
- **Lists:** Core orders what is open first and says `truncated` when it left something out; the screen repeats it with `endOfList` (`packages/shared`). A number is never counted from a list that has a limit: ask Core for it.
- **Sites of a role:** a membership can be limited to some sites. Core applies it to every list, session, payment, refund, price and report, and refuses what is about the whole organisation. No screen sends such a limit yet.
- **Depots:** the load is that of the vehicles that charge at the depot's recorded site. Without one it is "—", with the reason.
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
| Organisation / government | Portfolio, Departments & budget, Users & access | `views/Portfolio.tsx`, `model/portfolio.ts`, `Departments.tsx`, `Access.tsx`; `AdminForms.tsx` | `/v1/sites`, `/v1/departments`, `/v1/users`, `/v1/invitations`, `/v1/access/matrix` |
| Ministry / national | National overview, Decarbonisation report, Grid impact | `views/National.tsx`, `Emissions.tsx`, `Grid.tsx` | `/v1/reports/national`, `/v1/reports/emissions`, `/v1/reports/grid` (aggregates with suppression; network data, not national statistics) |
| Site owner | Site performance | `views/HostSite.tsx` | `/v1/reports/host-statement` |
| Tropos admin | Organisations, Approvals & access, Incidents & security, Integrations & jobs, Subscriptions, Territories, Privacy requests, Audit log, System health | `views/Admin.tsx`, `PrivacyRequests.tsx` (reads only, [why](../../19-privacy.md#3a--requests-and-who-sees-them-c108)), `AuditLog.tsx` (its own pages from Core), `Health.tsx`; `PlatformConsole.tsx` | `/v1/tenants`, `/v1/platform/*`, `/v1/territories`, `/v1/audit-events`, `/v1/system/health`, `/v1/integrations/register` |
| Fleet driver | My vehicle, Privacy notice | `views/Driver.tsx`, `Notice.tsx` | `/v1/vehicles`, `/v1/me/privacy` |
| Energy orchestration | Energy flow | `views/Energy.tsx` | `/v1/energy/sites/{id}`, `/recommendations` (design: FUTURE) |

**In Core:** `modules/charging.ts`, `network.ts`, `support.ts`, `payments.ts`, `recon-cases.ts`, `accounting.ts`, `csms.ts`, `fleet*.ts`,
`planning.ts`, `reports.ts`, `admin.ts`, `platform.ts`, `saas.ts`, `regional.ts`. **Tables:** [Charging and vehicles](../reference/schema.md#charging-and-vehicles),
[Payments](../reference/schema.md#payments-wallet-and-money), [Identity](../reference/schema.md#identity-organisations-and-access), [Platform](../reference/schema.md#platform-audit-and-operations).

## Roles and boundaries

`charge_operator`, `fleet_manager`, `org_admin`, `gov_analyst` and `utility_analyst`, `site_owner`, `platform_admin`, and `fleet_driver`. Permissions are in [docs/57 §1](../../57-reference.md).

- An operator sees sessions at its own sites, without the driver's profile.
- Ministry and utility analysts see totals only; small groups are suppressed.
- A platform administrator does **not** see customer data. That needs a support grant with an end, approved by a second person.
- The role bar at the top exists only with the development sign-in. In staging and production a person has the roles they were given.

## Configuration

`TROPOS_API_URL`, `PORT` (3000), `COOKIE_SECURE`, `HSTS`, `BFF_UPSTREAM_TIMEOUT_MS`, `OIDC_CLIENT_SECRET` (only if the identity provider needs one) for the
web server. Which screens exist follows Core's capabilities ([docs/57](../../57-reference.md)).

## Integration status

Chargers, the charging back-end (CitrineOS) and payments are simulated ([08](../08-integrations.md)). A support reply reaches the driver in the app; nothing goes to WhatsApp, e-mail or telephone.

## Limitations

- Demo-mode samples are not reconciled between screens ([11-technical-debt.md](../11-technical-debt.md)).
- Times are displayed, and reporting periods (today, month, quarter, year) are calculated, in Grenada's zone (P-2).
- Energy orchestration is a design (FUTURE).
- Most views still have inline styles (B27).

## Tests

- **Unit:** `apps/operations/tests/*.test.ts` and `*.test.mjs` (view models, finance, live state, BFF, server). `no-samples-live.test.ts` renders every live screen and looks for values of the design.
- **Browser:** `tests/e2e/operations.spec.ts`, `operations-phase-c2.spec.ts`, `c6-operations.spec.ts`, `c101-live-figures.spec.ts`, `c103c-operations.spec.ts`, `c106-operations.spec.ts`, `c106-navigation.spec.ts`, `failure-matrix.spec.ts`, `experience-centre.spec.ts`.
- **API:** `charging`, `payments`, `recon-cases`, `financial-integrity`, `accounting`, `csms*`, `c94-fleet-plans`, `c3-fleet-lifecycle`, `platform*`, `reports-privacy` in `services/core-api/test`.
- **Accounts:** `operator@`, `finance.controller@`, `fleet.manager@`, `org.admin@`, `ministry@`, `host@`, `admin@`, `admin2@` (`example.invalid`).

## Extending it safely

| To add | Do |
|---|---|
| **A figure on a live screen** | The API value → a mapping in `src/model/` with a test → `applyLive` in `live.ts`. Add it to `model/samples.ts`; the test fails until you do. Failed or missing is `null`, shown as "—" with the reason |
| **A total over a period** | Add it up in Core over the whole period. Never from a list that ends at a page |
| **A screen** | `model/screens.ts` (`navFor`), a view in `src/views/` with components from `@tropos/ui-web` |
| **A command to a charger** | A decision first. Then: permission, idempotency, "outcome unknown", and never without an authorised plan |
| **A platform action** | Two people where it matters (`approval_requests`), a reason, an audit entry |
