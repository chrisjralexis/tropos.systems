# Tropos demonstration guide

Use this to show Tropos to clients, government stakeholders, investors and developers. Every demonstration runs the **real platform and its business logic** on synthetic data. Nothing connects to chargers, payment providers, vehicles or inverter portals.

## Launch

```
git checkout main                             # the current build
git pull --ff-only
npm ci
npm run demo                                  # prints "code revision <hash>"
```

**On Windows, or if it does not start:** [handbook §4.2](handbook/04-local-setup.md#windows-powershell).

**Check that you are looking at the latest code:** the revision printed by `npm run demo`, and `"build"` at http://localhost:4000/v1/meta, must equal `git log -1 --format=%h`. If a screen described below is missing, the browser is probably showing an older build: stop the demo, run `npm run e2e:prepare` (rebuilds Operations, Energy, Transition and the Driver web export) and start again.

**Cross-product reporting is disabled by default.** To demonstrate it, start the demo with `CROSS_PRODUCT_REPORTING=on npm run demo` (development and test profiles only; production refuses it).

**Replit or another authorised development environment:** follow [handbook §4.8](handbook/04-local-setup.md); the Experience Centre detects the preview address and links to the external ports.

**Isolated by design (C.9.3):** the demo ignores database, cloud, mail, identity-provider, AI and connector settings in your shell (it prints the names it ignored), runs on an in-memory database that resets on every start, and forces the AI model to the free in-process mock. Owner testing: [C.9.4 acceptance package](qa/c9.4-owner-acceptance-package.md) and the [C.9.3 guide](qa/c9.3-owner-browser-testing-guide.md). The Experience Centre lists what is new in this build.

Open **http://localhost:3000/start.html**, the Experience Centre (development only; it returns 404 outside the demo profile).

| App | Address | Best viewed |
|---|---|---|
| Tropos Operations | http://localhost:3000 | Desktop |
| Tropos Energy | http://localhost:5174 | Desktop or tablet |
| Tropos Transition | http://localhost:5176 | Desktop (institutional demonstrations) |
| Tropos Driver (web build of the mobile app) | http://localhost:8081 | Browser at phone width (DevTools device mode, 390 × 844) |
| Core API | http://localhost:4000 | — |

- **Stop:** Ctrl+C stops everything the command started.
- **Check every link without opening a browser:** `npm run demo:smoke`.
- **Accounts:** all fictional (`@example.invalid`). Persona links sign in directly in the demo profile only.

## What to say before you start

- **Simulated:** chargers, payments and vehicle data. The simulator runs **faster than real time** so a session completes in seconds.
- **Not a tax invoice:** receipts say "sandbox receipt".
- **Network data:** government views cover the Tropos network, not national statistics or utility grid measurements.
- **Data quality:** every Energy figure carries its source (measured, vendor-reported, imported, calculated, estimated, simulated). Missing data is shown as missing, never as zero.

## The nine demonstrations

| # | Demonstration | Experience Centre journey | What it proves today |
|---|---|---|---|
| 1 | Renewable-energy site onboarding | Ecosystem → *Solar site onboarding and data import* | Asset register, CSV import validated before writing, per-channel provenance (imported consumption beside vendor generation), local-time reporting |
| 2 | Solar generation and performance monitoring | Ecosystem → *Solar site onboarding* (Performance), Guided → *Hotel with solar PV* | Day/month/year series in the site's time zone, completeness flags, the planned 200 kWac facility with no telemetry |
| 3 | Fault detection and maintenance response | Ecosystem → *Fault detection and maintenance response* | Alarm → work order → assigned technician (sees only their sites, no money) → closure with findings → alarm cleared → client confirms |
| 4 | EV charger network management | Guided → *Charging network operator* | Faults, a simulated reset with acknowledgement, tariff publication reaching Driver, disputes and reconciliation |
| 5 | Driver charging from discovery to completion | Driver → *Finding a compatible charger*, *Simulated charging and payment* | Station list with prices in the station's currency, the "Fits CCS2" filter, start → charging → stop; "Complete · Paid" only when the payment was taken |
| 6 | Payments and receipts | Driver → *Billing dispute and refund* | Receipt = payment = wallet debit, one tariff version. Refund decided once in Operations; the driver is notified. The monthly spend groups currencies without converting them |
| 7 | Fleet vehicle management | Guided → *Government fleet manager*; Driver → *Fleet-assigned vehicle* | Readiness and advisory schedule; the assigned vehicle appears in Driver and charges on the fleet account; ending the assignment removes it |
| 8 | Organisation and user administration | Ecosystem → *Organisations, users and ecosystem reporting*; Guided → *Platform administrator* | Inventory without customer usage; roles; deactivation is immediate |
| 9 | Ecosystem reporting | Ecosystem → *Organisations…*; Guided → *Government energy analyst* | Operator revenue per currency, decarbonisation estimates with method, privacy suppression |

## Phase 6 guided journeys (the five requested)

| # | Journey | Where | What it proves |
|---|---|---|---|
| 1 | Solar plant onboarding and generation reporting | Energy → REAP St Andrew facility → Overview (Onboarding card); Ecosystem → *Solar site onboarding and data import* | The facility is a planned project record (no invented figures); 12-step owner checklist derived from records; CSV import, provenance and local-time reporting |
| 2 | EV charging and Operations reconciliation | Driver → *Simulated charging and payment*; Guided → *Charging network operator* | Receipt = payment = debit; an unconfirmed card outcome is never re-captured; revenue never mixes currencies |
| 3 | Energy alarm through maintenance closure | Ecosystem → *Fault detection and maintenance response* | Alarm → work order → technician → closure with findings → client confirms |
| 4 | Government data submission through verification and approved reporting | Energy transition → *Government data submission to approved report* | CSV validated before storage; reviewer, then publisher (never on your own submission); a revision supersedes, never overwrites; the report card cites approvals |
| 5 | National transition progress compared with synthetic countries | Energy transition → *National progress and regional comparison* | Generation share ≠ capacity share, each with numerator and denominator; NDC economy-wide progress never inferred; only opted-in, published countries in the regional view |

**What to say about Tropos Transition:**
- All data is synthetic. The figures of Grenada, Barbados, Saint Lucia and Jamaica are invented; Islands A and B are fictional. Do not present a country as a customer or a source of data.
- Nothing is official or supplied by any government.
- The product does not satisfy UNFCCC reporting obligations by itself.

## C.6 demonstrations

| # | Journey | Where (persona) | What to show |
|---|---|---|---|
| 1 | Support case | Operations → Support inbox (REAP Charge operator) | Pick a case. Assign it from the staff list, then reassign. A stale view gets "Someone else changed this meanwhile". Resolve with a note; the history shows names, never ids |
| 2 | Charger maintenance | Operations → Chargers → Charger maintenance (operator) | Alarm → Create work order → Manage → technician (notified) → Start work → Close with findings (required) → the alarm is cleared |
| 3 | Failed jobs | Operations → System health (Platform admin) | Failed jobs with attempts and redacted errors; Retry asks for confirmation. Operators have no such screen |
| 4 | Pilot checklist | Operations → Users & access (Organisation admin) | Getting started: entitlement, people, assets, integration availability. No prices are held in Tropos |
| 5 | Institutional invitation | Transition → Onboarding (Platform admin) → open a jurisdiction → Invite a person | Check, then Apply; the sandbox link; open it in a private window, accept, and see one jurisdiction only; the link cannot be reused |
| 6 | Reporting consent | Operations → Users & access → Reporting to institutions (Organisation admin; feature on) | Purpose and scope; Share; Your figures (own data only); where the data was used |
| 7 | Commercial contributions | Transition → Commercial contributions (contributor, then reviewer, then publisher; feature on) | Preview a year: withheld months and reasons, disclosure policy, provenance. Submit, review, accept: "Nothing was published". Viewers have no such section |

Each journey has a browser test: `tests/e2e/c6-operations.spec.ts`, `c6-reporting.spec.ts`, and the C.6.2 test in `transition.spec.ts`.

## Resilience demonstrations (Driver)

- **Lost connection:** start a session, then switch the browser offline (DevTools → Network → Offline). The session shows "Reconnecting" with the last update, and Stop stays reachable. Back online, it recovers.
- **App restart:** reload during a session. After sign-in it reopens the session ("Reconnected to your charging session").
- **Double taps:** a second tap on Start or Stop sends nothing. The server also enforces one active session per driver.

## Screenshots

- Phase 6: `docs/screenshots/phase6/`.
- Phase 5.5: `docs/screenshots/phase5.5/`.
- Earlier phases: `docs/screenshots/phase5.1` to `phase5.4`.
