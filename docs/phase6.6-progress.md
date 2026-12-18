# Phase 6.6 progress: ecosystem QA, bug hunting, UI/UX refinement and pre-handover acceptance

| | |
|---|---|
| **Branch** | `feature/tropos-phase6.6-quality-ux`, from `faaeb99` (Phase 6.5 head; CI #220/#221 green) |
| **Draft PR** | against `feature/tropos-phase6.5-pilot-safety` |
| **Current micro-phase** | 6.6C complete: final run and handover documents. Owner acceptance pending |
| **Defects** | [qa/defect-register.md](qa/defect-register.md) |
| **Resuming** | continue with the first checklist item that is not **Done** |

## Baseline (verified 5 Dec 2026)

`faaeb99` is the latest commit on every branch. PRs #1–#16 are open and in draft. CI runs #220/#221 are green.

Test baseline (Phase 6.5 final run, same commit):

| Suite | Result |
|---|---|
| PostgreSQL | 498/498 |
| Browser | 104/104 |
| PGlite | 496 + 2 skipped |
| Shared | 60 |
| Driver unit | 46 |

## 6.6A checklist

| # | Item | Status |
|---|---|---|
| A | Driver payment status consistency (`under_review`, receipts, top-up) | **Done** (D66-01…04) |
| B | Operations quiet refreshes vs sensitive actions | **Done** (D66-05); server-side claims verified: a concurrent second decision gets 409 |
| C | Provider lookup: multiple disagreeing records | **Done** (D66-06) |
| D | Energy regression tests missing from Phase 6.5 | **Done**. See below |
| E | Operations export coverage (10 screens) and formula injection | **Done** (D66-07…09). Grid exports; 9 screens (driver, notice, approvals, incidents, integrations, territories, reconciliation, subscriptions, csms-review) disabled with the reason. The platform consoles load their own data and have no table to export |
| F | Time zones and regional formatting | **Done** (D66-10). Remaining, recorded: Energy chart default 'from' dates in UTC (at most one day, P3); subscription dates and the provider settlement day await owner decisions (D-13) |
| G | Debt: CI action deprecations, advisories, types | **Done** (D66-11; CI green, no annotations) |
| — | Screen inventory (docs/qa/screen-coverage.md) and exploratory browser run with console/network capture | **Done**. `qa-sweep.spec.ts`: 158 visits at 390 and 1440 px, 29 findings → 0 (D66-12, D66-13); now a regression gate |
| — | Failure injection (HTTP codes, slow, offline, double submit) | **Done for HTTP codes, malformed bodies, proxy pages and network resets** (D66-14…16): `failure-matrix.spec.ts`, 10 failure kinds × Operations, Energy, Transition. Already covered elsewhere: 401 expiry, 503 partial outage (operations.spec), Driver offline and decline (driver-*.spec), double submit of money actions (server claims, 6.5/6.6 B). Slow responses: covered by the Phase 6.5 late-answer tests |
| — | Cross-application workflows | **Done**. Mapped below; one gap filled (B, tariff published mid-session) |

## D. Energy regression coverage for the Phase 6.5 fixes

| Phase 6.5 fix | Test (e2e `energy.spec.ts`, "Phase 6.6") | Fails on pre-6.5 code? |
|---|---|---|
| Values typed for one site carrying to another | "a value typed for one site (ingestion day) …" | **Yes.** Forms reset when opened, so the reachable carry-over was the Data tab's ingestion day: a simulated ingest could be sent for the new site with the old site's date |
| Temporary account-request failure signing the person out | "a temporary failure of the account request …" (a 503 on `/v1/me`, then a reload) | **Yes** |
| Late report-acknowledgement answer | "a late report-acknowledgement answer for the previous site …" | **No.** The card remounts per site, so React already discards the late answer; kept as a guard. The 6.5 cancellation is defence in depth |
| Wrong-site mutation guard | Covered by the Phase 6.5 "late answer for the previous site" test (data on screen always matches the selected site) | The guard is defence in depth and cannot be triggered from the interface |

Energy browser suite: 22/22.

## Cross-application workflows A–G

Each workflow is exercised **through the public API** across the applications' roles on the same records, in the API suites (PGlite and PostgreSQL) and, where a screen is involved, in the browser suite. These are automated tests, not manual exploration.

| Workflow | Tests | Result |
|---|---|---|
| A · EV charging: Driver start → Core → payment → receipt → Operations → reconciliation | `cross-platform` (session list, receipt/payment/ledger agree), `interop` A, `workflows` 1, `recon-cases` (incl. Phase 6.6 under review), `driver-charging.spec` | Pass |
| B · Tariff updates: Operations publishes → Driver sees → session priced → receipt | `interop` A; **new** `interop` "Phase 6.6 workflow B" (published mid-session: running session keeps its version, next session uses the new one); `charging` "tariff_changed" at start | Pass (no defect) |
| C · Fleet: assignment → Driver → fleet-account charging → readiness, costs | `interop` B, `cross-platform` fleet assignments, `charging` fleet depot | Pass |
| D · Energy maintenance: alarm → work order → technician → closure | `cross-platform` Energy, `interop` D, `workflows` 8, `energy.spec` | Pass |
| E · Energy data integrity: import → gaps stay gaps → KPIs → report | `energy-import`, `energy-integrity`, `report-integrity`, `energy.spec` (Phase 6.6 D) | Pass |
| F · Transition reporting: submission → review → two-person release → manifest → reports | `transition-governance`, `transition-release`, `transition-reports`, `transition.spec` | Pass |
| G · Organisation and access: deactivate/reactivate, roles, cross-organisation refusal | `cross-platform` deactivation, `isolation-matrix`, `platform-orgs`, Operations 403/401 e2e | Pass |

## 6.6B checklist

| Item | Status |
|---|---|
| Visual baseline and UX audit | **Done**: [qa/ux-audit.md](qa/ux-audit.md). Screenshots were reviewed and kept outside the repository; 4 visual baselines are committed (opt-in) |
| Design language (semantic tokens, handbook) | **Done**: `packages/shared/src/design-tokens.ts`, [handbook/14](handbook/14-design-language.md); drift and contrast tests |
| UI polish per app | **Done** as corrections only (D66-12, 13, 15–20); no redesign |
| Responsive 320–1920 px | **Done**: 632 visits; D66-17 fixed |
| Cross-browser | Chromium and Pixel 7 emulation local; Firefox, WebKit and iPhone emulation in the new CI job |
| Accessibility: axe on every screen (WCAG 2.0–2.2 A/AA), keyboard | **Done**: 41 serious findings → 0 (D66-19, D66-20); `keyboard.spec.ts` |
| Performance before/after | **Done**: bundle sizes and first-screen timings ([qa/test-results.md](qa/test-results.md) §3); no optimisation needed for this phase's changes |

## 6.6C checklist

| Item | Status |
|---|---|
| Reusable QA system | **Done**: sweep, failure matrix, keyboard, visual (never auto-updated), cross-browser job |
| Final full run | PostgreSQL 507/507; `npm run check` pass; browser suite: see "Final run" below |
| Owner acceptance guide (A, B, C) | **Done**: [qa/owner-acceptance-testing.md](qa/owner-acceptance-testing.md). **Acceptance itself pending** |
| Handover backlog | **Done**: completion report §24 |
| Completion report (25 sections) | **Done**: [phase6.6-completion-report.md](phase6.6-completion-report.md) |

## Final run

6 Dec 2026, local, Chromium, `CI=1` (flaky tests fail the run):
- browser suite **154 passed, 4 skipped** (the opt-in visual suite), 0 flaky;
- sweep 158 visits, 0 findings;
- PostgreSQL **507/507**;
- `npm run check` pass.

The browser suite was 104 at Phase 6.5. The 50 new tests are 9 sweep, 30 failure matrix, 5 keyboard, and the regression tests.

## Resume instructions

If this phase is resumed:
1. Check out the branch.
2. Run `npm ci`, then `npm run e2e:prepare`.
3. Run `CI=1 npm run test:e2e`.
4. Check the PR's CI.

The remaining work is in the completion report §24, and owner acceptance.
