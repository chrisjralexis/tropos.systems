> **Historical (Phase 2).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [the Operations guide](handbook/products/operations.md) in the [developer handbook](handbook/README.md).

# 13 · Tropos Operations: design parity, API wiring and UAT

Status as of 30 Nov 2026, branch `feature/tropos-ecosystem-beta-readiness`.

## What changed

Tropos Operations is now a React/TypeScript app (`apps/operations/src`). It was converted from the
original Tropos design prototype source (`design/claude-design-2026-11-30/Tropos Operations.dc.html`) with
`tools/dc-to-react`, then maintained by hand. The design's layout, inline styles, copy and
interaction logic were kept. The app has no runtime dependency on the design runtime:

- The production bundle runs under a strict CSP with no `unsafe-eval` (`apps/operations/server.mjs`).
- The original prototype and the Phase 1 live console are still served, for reference only, under
  `/prototype/` (`/live` redirects to the console).

## Visual parity

`tests/parity/operations-parity.cjs` renders each of the 27 views in the prototype and in the React
app at 1440 px and diffs the pixels (`tests/parity/diff.py`). Results are in
`docs/evidence/operations-parity.json`: every view differs by between 0.045% and 0.114% of pixels,
and every view has the same page height. The remaining differences come from font hinting and
anti-aliasing, not from layout.

The parity run uses **demo mode** (`?mode=demo`), which shows the design samples. In live mode, screens
show Core data, so their pixels differ by design.

## Modes

| URL | Behaviour |
|---|---|
| `/?role=<role>` (default **live**) | Signs in to Tropos Core with the development account for that role. Connected screens read and write the API. A green notice names the signed-in account. |
| `/?mode=demo` | Design samples only, marked "Demo mode". This mode is for design reviews and usability tests. |
| API unreachable | Shows the design samples behind an amber "Tropos Core unavailable" notice that includes the error. The console doesn't pretend to be live. |

Development sign-in accounts (synthetic, `@example.invalid`): fleet → `fleet.manager@`, operator →
`operator@`, organisation → `org.admin@`, ministry → `ministry@`, site owner and energy → `host@`,
admin → `admin@`, fleet driver → `fleet.driver@`. Production authentication uses OIDC (ADR-0005). The
development sign-in endpoint is disabled outside development and test.

## Screen-by-screen wiring

The adapter is `apps/operations/src/live.ts`. It rebuilds the design's lists from Core records, in
the shapes the template renders. Each KPI keeps its provenance badge (MEASURED, REPORTED,
CALCULATED, ESTIMATED or NO DATA). A value that Core doesn't hold is shown as "—", with a note
saying why.

| Role · screen | Source | Actions wired to the API |
|---|---|---|
| Operator · Overview | `/v1/chargers`, `/v1/sessions?scope=tenant`, `/v1/reports/operator`, disputes | — |
| Operator · Chargers | `/v1/chargers` (heartbeat freshness, unknown ≠ available, 30-day utilisation) | Hard reset → `POST /v1/chargers/:id/commands`. The modal shows the real lifecycle (submitted, accepted, completed, rejected or timeout). Remote start and stop are driven from a Driver session, and the console says so. |
| Operator · Sessions | `/v1/sessions?scope=tenant` with receipt number and payment status | CSV export |
| Operator · Refunds & disputes | `/v1/support/cases?kind=disputes` with meter evidence | Full or partial refund and decline-with-reason → `POST /v1/support/cases/:id/decision` (payment outbox). "Ask the driver" → `/reply` |
| Operator · Support inbox | `/v1/support/cases` | A written reply → `POST /v1/support/cases/:id/reply`, and a notification to the driver (C.10.3C) |
| Operator · Tariffs | `/v1/tariffs` (versions, current flag) | **Publish new version** → `POST /v1/sites/:id/tariffs`. VAT comes from the territory, no back-dating is allowed, and published versions can't be changed. Drivers see the new price at once (e2e-tested). |
| Operator · Revenue | Operator report and payments | Gross, VAT and refunds come from records. Energy cost, card fees and host share are not yet in Core and are shown as "—". |
| Fleet · Overview, Vehicles | `/v1/fleet/readiness`, `/v1/fleet/costs` | Depot, needs-charge and priority filters |
| Fleet · Vehicle readiness | `/v1/fleet/readiness` (stale telemetry first, flagged) | Departure time, required charge and the driver → `POST /v1/fleet/assignments`. The driver sees the change. A driver whose account is deactivated, or who is no longer a fleet driver of the organisation, cannot be given a vehicle; what they already have stays on record and the vehicle is ACTION REQUIRED until another driver has it. |
| Fleet · Cost analytics | `/v1/fleet/costs`: complete, known part, not known, several currencies or a genuine zero, in words | CSV export of every vehicle, with the number of sessions without a price |
| Organisation · Portfolio, Departments, Users | `/v1/sites`, `/v1/departments`, `/v1/users` | — (invitations and roles are API-complete; their UI is in the backlog) |
| Ministry · National overview | `/v1/reports/national` (small counts suppressed below 5) | — |
| Site owner · Site performance | `/v1/reports/host-statement` (share of net, per agreement) | Statement export (CSV, audited) |
| Admin · Organisations, Health, Audit | `/v1/tenants`, `/healthz` detail, `/v1/audit` | Audit filters |
| Fleet driver · My vehicle | `/v1/vehicles`, `/v1/sessions` | — |
| Energy · Energy flow | `/v1/energy/sites/esite_coral_resort` (hourly) | — (control stays disabled) |

No live screen shows design samples. A value that Tropos Core does not supply is empty or "—" (C.10.3C,
[Operations handbook](handbook/products/operations.md)).

The organisation switcher in the header lists the signed-in user's real memberships. Switching
organisation sends `x-tropos-tenant`, and Core narrows the data and permissions to that
organisation.

## UAT: the design's 20-step tester script, run against live mode

"Automated" means an e2e test in `tests/e2e/operations.spec.ts` covers the step. "Manual" means the
step was run in a browser against a fresh development API on 30 Nov 2026, using the scripts kept in
the session scratchpad.

| # | Step | Result | Evidence |
|---|---|---|---|
| 1 | Fleet overview: find vehicles needing action | Pass. The figures are live, and stale telemetry is called out. | Manual |
| 2 | Vehicles: filter by depot, needs charge and priority | Pass. The filter chips are wired to live data. | Manual |
| 3 | Readiness: change departure and required charge | Pass. The change is saved through the API. Pausing a session is explained as not yet available to fleet managers. | Manual (assignment POST 201) |
| 4 | Stale telemetry clearly marked | Pass | Automated |
| 5 | Schedule: auto-optimise and manual override | Design sample only (labelled) | Automated (notice) |
| 6 | Fleet access: who can see location | Design sample only (labelled) | — |
| 7 | Hard reset a charger | Pass. The real command lifecycle is shown and the action is audited. | Manual; legacy console e2e |
| 8 | Command to an offline charger never reports success | Pass at the API level (`phase2-core.test.ts`). In the UI, offline chargers show OFFLINE with heartbeat UNAVAILABLE. | API test |
| 9 | Stale or unavailable heartbeat never shows AVAILABLE | Pass | Manual screenshot |
| 10 | Ministry: small counts suppressed | Pass | Automated, API test |
| 11 | Refund one case in full and decline another with a reason | Pass | Automated (refund); decline covered by API test |
| 12 | Support: send a standard reply | Pass (API reply) | Manual |
| 13 | EC$/USD switch converts tariffs and revenue | Pass. The display converts at the fixed peg; stored values stay in XCD minor units. | Manual |
| 14 | Department over budget | Pass (`overBudget` from Core) | Manual |
| 15 | Emissions report: generate and download workings | Design sample only (labelled) | — |
| 16 | Site owner: export the statement | Pass (CSV from Core, audited) | Manual |
| 17 | Audit log filters; your actions appear with correlation ids | Pass | Manual; legacy console e2e |
| 18 | Read and acknowledge the privacy notice | Design sample (the consent record lives in Driver) | — |
| 19 | Export CSV from any table | Pass. Connected screens export the data on screen. | Manual |
| 20 | Phone width: the section menu becomes a scrolling row | Pass (the design CSS was kept) | Parity run |

Summary: 15 steps pass in live mode, 4 are design-only and labelled, and 1 (offline command) is
verified at the API level only. None of the steps failed.

## Known limitations

- Live data refreshes every 20 s while the tab is visible. There is no push channel yet (see the
  telemetry architecture in `docs/02-architecture.md`).
- Remote start and stop aren't offered from Operations. Charging sessions start from Driver, and
  fleet sessions start via the API.
- Invitation and membership screens, and asset create and edit forms, exist as API endpoints only.
