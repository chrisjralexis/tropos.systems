> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Tropos by REAP · Phase 5.3 completion report: enterprise application experience and product refinement

- **Branch:** `feature/tropos-phase5.3-enterprise-experience`
- **Draft pull request:** [#8](https://github.com/chrisjralexis/troposEVapp/pull/8), against `feature/tropos-phase5.2-integrity-polish`
- **Date:** 2 December 2026

Detailed findings tables are kept in `docs/phase5.3-progress.md`. This report summarises them.

## 1 · Starting condition

- Phase 5.2 head `a3169ad`; draft PR #7; all four CI jobs green.
- 317 Core API tests and 36 Operations and Energy browser tests were passing.
- Known issues carried in: "—" columns in the platform Organisations table, hard-coded "September (EC$)" labels, a long single-page Energy site view, a 1,511-line `OpsApp.tsx`, and no tablet or accessibility pass.

## 2 · Screen-by-screen review

**Method:**
- `npm run demo`, then an automated click-through of every sidebar screen for every Operations role: 31 screens across operator, fleet, host, organisation, government and platform admin.
- On each screen: a screenshot, console errors, horizontal overflow at 1440 and 1024 wide, hard-coded EC$, raw IDs, "—" density and placeholder text.
- Contact sheets were reviewed by eye.
- The Energy portfolio and every site section were reviewed in the same way.

**Result:** 0 console errors and 0 overflow on all 31 Operations screens.

| Screen | Finding | Action |
|---|---|---|
| Admin › Organisations | Sites, chargers and "MTD energy" were "—" for every organisation | **Fixed:** inventory counts from the API. "MTD energy" became "Energy sites", because platform staff have no standing access to customer usage |
| Operator › Revenue; Host › Site performance | "September (EC$)" hard-coded in live mode | **Fixed:** period from the report itself ("December 2026 to date"); site name from data |
| Operator › Tariffs | "EC$/kWh" hard-coded in the form and validation | **Fixed:** the tariff's own currency |
| Organisation › Portfolio | Energy, uptime, spend and CO₂ were "—" | **Fixed:** energy and utilisation from the tenant's operator report. The rest say why they are unavailable |
| Government › National, Grid; Operator overview; Fleet › Vehicles; Host | Live descriptions claimed "the whole country", "the national load curve" and connected vehicles | **Fixed:** honest live descriptions (Tropos network only; not national statistics or utility measurements; simulated telematics) |
| Energy site page | One long page | **Fixed:** 8 sections (see §5) |
| Audit log, Subscriptions, Payment reconciliation | Raw IDs and provider references | Kept: these are record references needed in those contexts |
| Demo mode | "September" sample values | Kept: demo mode only, labelled as samples |

## 3 · UX improvements

**Navigation**
- Operations screens are addressable: `?role=&view=` opens a screen; the URL follows navigation; reload, shared links and Back/Forward work.
- A view outside the role's navigation falls back to the overview.
- Energy site sections are in the URL (`#/site/<id>/<tab>`).

**Experience Centre (development only)**
- Seven guided demonstrations, each a sequence of deep links to exact screens and sections:
  1. hotel (Coral Cove);
  2. commercial energy customer (Harbour Foods);
  3. charging network operator;
  4. government fleet manager;
  5. REAP technician;
  6. government energy analyst;
  7. platform administrator.
- Each journey has a "Not yet" note saying what Tropos cannot do today.
- Energy persona links (`?as=`) now always switch persona and keep the requested section. Before, an existing session silently kept the previous persona and the section was lost.

**Wording and data honesty**
- Period labels and currencies are taken from the data. No currency conversion was added.
- Dashboard totals built on simulated intervals are labelled **Simulated**. They were previously labelled "Measured", because the seed stores `source=measured, quality=simulated`. Reports and exports carry the same label.

## 4 · Operations by role

| Role | Change |
|---|---|
| Charging operator | Real period and currency on Revenue and Tariffs; honest overview description; accessible alert tags |
| Fleet manager | Descriptions no longer imply live vehicle connectivity; contrast fixed on notes |
| Host | Site name and period from data |
| Organisation (multi-site customer) | Portfolio energy and utilisation from the tenant's own RLS-scoped report; explanations instead of "—" |
| Government and utility analyst | National and grid views state they show the Tropos network only, not national statistics or utility grid measurements; empty-state contrast fixed. Privacy suppression and territory scope from 5.2 are unchanged |
| Platform admin | Organisations table shows inventory counts (charging sites, chargers, energy sites, members) and no usage or money. The endpoint still requires `tenants.manage`; organisation admins, operators, customers, government analysts and drivers are refused (tested) |

Charger commands, payments and physical equipment remain simulated or disabled.

## 5 · Energy

- The site page is split into eight sections:
  1. Overview;
  2. Performance;
  3. Equipment;
  4. Alarms & maintenance, with an open-alarm count;
  5. Inspections;
  6. Documents & warranty;
  7. Reports;
  8. Data & integrations.
- Existing components were reused unchanged; each block declares which section shows it.
- The planned 223.2 kWp DC / 200 kW AC facility shows no telemetry in any section (e2e test).
- The equipment table scrolls inside its card on tablets and is keyboard-reachable.
- New provenance value `simulated` in the API, dashboards, reports and exports.

## 6 · Design consistency and accessibility

- The Tropos visual identity is unchanged: same palette, type, layout and components. No redesign.
- **Responsive and accessibility sweep:**
  - 15 pages × 5 sizes (1920×1080, 1440×900, 1280×800, 1024×768, 768×1024): 75 checks.
  - Checks: horizontal overflow and axe WCAG 2 A/AA.
- **Fixed:**
  - contrast of amber alert tags (3.99:1 to above 4.5:1);
  - fleet notes (opacity removed);
  - national "NO EV DATA" (2.7:1 to the A-25 grey);
  - wide tables were not keyboard-scrollable at 768 px; they are now focusable, labelled regions with a visible focus ring;
  - the Energy chart had `role="img"` around buttons; it is now `role="group"`.
- **Result:** 75/75 with no overflow and no serious or critical axe violations.
- **Not tested:** real screen readers, physical tablets, 200 % zoom.

## 7 · Maintainability

- Navigation per role, screen titles and live descriptions moved from `OpsApp.tsx` into a typed module, `apps/operations/src/model/screens.ts` (84 lines).
- `OpsApp.tsx` went from 1,511 to 1,455 lines. Behaviour is unchanged (e2e).
- **Deferred:** a view-model split of `OpsApp.tsx` per role and of `live.ts`. A wholesale rewrite was out of scope, and it would be risky without component-level tests.

## 8 · Testing (local, 2 December 2026)

| Suite | Result |
|---|---|
| `npm run check` (secret scan, bundle and reference freshness, typecheck, unit) | Pass: Core API **317**, shared 23, API client 4, Driver 23 |
| New Core tests | `platform-orgs.test.ts`: counts present with no usage fields; 5 roles refused. `energy-integrity`: simulated provenance |
| Core API on PostgreSQL 16 with RLS | `platform-orgs`, `energy-integrity`, `energy`: 26/26 |
| Playwright e2e, Operations and Energy | **39/39**. New tests: addressable screens; every guided demonstration link; live descriptions never claim national or utility data; Energy site sections (deep link, Back, 768 px, planned facility); persona links; responsive and axe checks for Operations (5 screens, 3 sizes) and Energy (4 sections, tablet) |
| Demo | `npm run demo:smoke`: every Experience Centre link resolves (28 Operations role links, 13 Energy personas, API, Driver); shutdown left zero processes |
| CI | See the PR checks; the full suite, including Driver e2e, runs there |

**Assertions changed:** none were weakened. Energy e2e tests now open the right section before their unchanged assertions. The technician test was strengthened.

**Not executed:** a real Replit workspace, physical devices, screen readers, load tests, penetration testing, and live equipment or payments (not permitted).

## 9 · Screenshots

`docs/screenshots/phase5.3/`:

| File | Shows |
|---|---|
| `before-ops-organisations.png` → `after-ops-admin-1440.png` | Organisations "—" columns → inventory counts |
| `before-ops-org-portfolio.png` → `after-ops-org-1440.png` | Portfolio "—" → energy, utilisation, explanations |
| `before-ops-host-site.png` → `after-ops-host-1440.png` | "September (EC$)" → period from data |
| `after-ops-national-1440.png` | Network-only wording; empty-state contrast |
| `after-ops-sessions-768.png`, `after-ops-fleet-1024.png` | Tablet layouts |
| `after-energy-overview-1440.png`, `after-energy-equipment-768.png`, `after-energy-reports-1024.png`, `after-energy-data-1440.png` | Energy site sections |
| `after-xc-1440.png` | Experience Centre guided demonstrations |

Earlier sets: `docs/screenshots/phase5.2/` and `phase5.1/`.

## 10 · Remaining defects and limitations

- **R-01 (release-blocking for multi-instance charging):** per-charger serialisation of CSMS frames works within one API process only. Charging concurrency is **not** resolved across multiple API instances. Live charging remains disabled.
- **API periods:** `from` and `to` are UTC calendar days, not the site's local days.
- **Row-level provenance:** an interval row has one source, so channels cannot be merged from different sources.
- **Replit:** compatibility is not verified in a real workspace.
- **Operations:** uptime per site needs charger status history; it is shown as unavailable with a reason. Audit and subscription screens show raw record IDs.
- **Driver:** not reviewed in this phase (5.4).
- **Accessibility:** automated checks only; no assistive-technology testing.

## 11 · Readiness

No gate changed. This phase improves presentation and honesty, not external validation.

| Gate | Status |
|---|---|
| Local development | Met |
| Internal sandbox | Met |
| Private staging | Partially met (not provisioned) |
| Energy-only pilot | Partially met (REAP actions from Phase 5 §17 remain) |
| Closed beta | Not met |
| Charging and payment field testing | Not met (R-01) |
| Commercial production | Not met |

## 12 · Recommendations

**Phase 5.4 (Driver)**
- Tab-bar icons; station sheet on small phones; offline banner placement.
- Remove EC$ wording from app copy.
- Device and screen-reader testing.
- Readable labels for raw IDs in the Operations audit and subscription screens.

**Phase 5.5 (Energy and cross-app)**
- Local-day periods in the API.
- A shared status and provenance badge component across the three apps.
- A view-model split of `OpsApp.tsx` and `live.ts`, with component tests first.
- Charger status history to support real uptime.
- Resolve R-01 (single CSMS ingest instance or advisory-lock transaction) before any multi-instance deployment.

## 13 · Commits and pull request

| Commit | Content |
|---|---|
| `8eaaa9d` | (1/5) Walkthrough fixes for Operations; Energy site sections |
| `fb51a9f` | (2/5) Guided demonstrations, addressable screens, simulated-data label |
| `cb5a8f6` | (3/5) Navigation and screen titles extracted; honest live descriptions |
| `653bd1a` | (4/5) Responsive and accessibility sweep; screenshots |
| this report | (5/5) Completion report, checkpoint and docs index |

Draft PR [#8](https://github.com/chrisjralexis/troposEVapp/pull/8) against Phase 5.2. Nothing is merged; `main` is untouched.

**Running it:**

```
git checkout feature/tropos-phase5.3-enterprise-experience
npm install
npm run demo        # open http://localhost:3000/start.html (Ctrl+C stops everything)
```

The demo uses synthetic data only and runs in development only.
