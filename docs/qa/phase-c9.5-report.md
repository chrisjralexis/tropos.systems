# Phase C.9.5 report: premium UI/UX, Design System 2.0, product experience and functional assurance

Baseline `22ca61e` (1.0.0-rc.1, C.9.4 final; CI 48461408875 green). Branch `release/1.0`, draft PR #26. All work used
synthetic demonstration data. Nothing was deployed, purchased or connected to real equipment, payments or paid AI.

**Headline.** The mandatory **commissioning bypass is fixed and enforced by the database** (not left as a release
blocker). A shared Design System 2.0 (one token source, React web components, Driver primitives, a showcase) was
introduced and adopted on the screens reworked this phase. Driver home charging was rebuilt with paged history and
period-correct totals. Operations lost its stacked banners and gained plan comparison. Transition stopped showing raw
identifiers. Energy's site overview became concise, and commissioning became a real workflow.

## 1. What was built, by workstream

| Workstream | Result | Evidence |
|---|---|---|
| C.9.5.1 Rendered-interface audit | 33 screens × 3 widths captured at `22ca61e` with a deterministic script; inventory with deficiencies, proposals and acceptance criteria | [audit and plan](c9.5-ui-audit-and-plan.md), `scripts/ui-gallery.mjs`, `docs/screenshots/c95/before/` |
| C.9.5.2 Design System 2.0 | One source (`@tropos/design-tokens` 2.0): type roles, space, layout, radii, elevation, motion, focus, controls, states, breakpoints, z-index, chart palettes; generated CSS; `@tropos/ui-web` (29 components and hooks, plus formatting helpers); Driver primitives (`components/ds.tsx`); showcase at Operations `/design-system.html` | [handbook §5](../handbook/14-design-language.md#5--design-system-20-c95), `test/design-tokens.test.ts` |
| C.9.5.3 Navigation | Demo personas moved into the sandbox banner (“View as”), separate from production navigation; single-role accounts see no role switcher; Energy site tab and Transition period live in the URL (existing); new Energy tab is URL-addressable | [navigation register](#7-navigation-register) |
| C.9.5.4 Energy | **F1 bypass fixed**; concise Overview with a setup summary; “Setup & commissioning” tab; commissioning workflow with grouped checks, notes, evidence, unsaved indicator, reviewer workspace, acceptance confirmation, history; legacy attestation; distinct document scan states | [commissioning assurance](c9.5-commissioning-assurance.md) |
| C.9.5.5 Operations | Shell declutter; SOC-guarantee wording replaced; plan detail with vehicles, data quality, version history and revision comparison; plan statuses distinct from charging; one money-label convention (EC$, not EC$ and XCD side by side); short schedule bars keep readable labels | `apps/operations/src/FleetPlanDetail.tsx`, `model/plan-compare.ts` |
| C.9.5.6 Driver | Home charging: period selector, whole-period totals, monthly summary, paged entries, edit, confirmed delete, 48 px primary button, prototype moved to a collapsed labelled preview; API paging beyond the old 500-row cap | [Driver home log](#8-driver-history-and-home-log) |
| C.9.5.7 Transition | Human technology labels with identifiers as secondary text; one “not comparable” explanation per year | `TECHNOLOGY_LABELS` in `@tropos/shared` |
| C.9.5.8 Admin and Intelligence | Safe orphan reconciliation (dry run, confirmation, protections, audit); document “awaiting malware scan” distinct from accepted; AI unchanged (external AI off; no chatbot) | `modules/storage-reconcile.ts` |
| C.9.5.9 Data visualisation | `ChartFrame` standard (title, unit, period, legend, source, freshness, missing-data note, required table alternative); chart palette with fixed order and 3:1 contrast test; money/number/date conventions | handbook §5 |
| C.9.5.10 Accessibility, responsiveness, performance | axe sweep clean on changed screens; targets ≥ 24 px (web 36 px controls, Driver 44–48 px); no horizontal overflow at 390/768/1440 on 34 screens; bundle sizes measured | §4–§6 |
| C.9.5.11 Website and Experience Centre | Website screenshots refreshed (6, synthetic, provenance updated); Experience Centre “New in C.9.5”, showcase link, known limitations | `apps/website/assets/PROVENANCE.md`, `start.html#new-in-c95` |
| C.9.5.12 Release maintenance | Attribution settings unchanged; no derived images (OA-42 still open); remaining work and critical path recalculated | [remaining work](remaining-developer-work.md#c95-changes-and-totals) |

## 2. Defects found and fixed

| ID | Severity | Defect | Fix | Test |
|---|---|---|---|---|
| F1 | **High (integrity)** | Site create/update accepted `commissionedOn`, bypassing two-person acceptance | 400 at the API; database trigger and CHECK require an accepted record or a legacy attestation for any date | `c95-commissioning-bypass` (8) |
| F1-b | Medium | Submit/decision validated a record read outside the transaction | Lock-and-validate in the same transaction | same suite |
| D-HC1 | Medium | Home-charging history capped at 500 with totals over loaded rows; app showed 10 | Keyset paging; SQL aggregates over the period | `c95-home-charging-pages` (5), Driver period tests (4) |
| D-HC2 | Low | Compressed primary button (≈12 px high on web) | 48 px full-width button | browser check (316 × 48) |
| O-W1 | Medium (claim) | “Every vehicle reaches its minimum state of charge” | Qualified advisory wording; no control verbs | e2e unchanged; screens |
| O-M1 | Low | EC$ and XCD mixed on one screen | One symbol convention | Operations tests |
| T-L1 | Low | Raw identifiers (`solar_distributed`) as labels | Human labels, identifiers secondary | `technology-labels` (2), e2e |
| DOC-1 | Medium | Upload awaiting scan shown as “NOT STORED” | Distinct states | — (UI) |
| A11Y-1 | Serious | `aria-pressed` on `role=radio` (48 nodes) | Removed; style follows `aria-checked` | axe sweep |
| A11Y-2 | Minor | “Back to the Experience Centre” links under 24 px | ≥ 24 px | small-target check |
| A11Y-3 | Serious (found by CI QA sweep) | Driver period chips (`role=radio`) did not expose `aria-checked` on the web; the design-preview toggle's accessible name did not match its visible text | `aria-checked`; hint instead of a replacing label | `qa-sweep.spec.ts` |
| CI-1 | — (test fixture) | An older e2e fixture created an operating bench site with `commissionedOn`, the path F1 closes | Fixture uses the legacy attestation | `energy-phase-c1.spec.ts` |
| PLAN-TZ | Low | Saved-plan times in browser time, detail in Grenada time | Grenada time in both | browser check |

## 3. Capability assessment (unchanged method; **not raised for visual polish**)

The C.9.4 method counts capabilities built and tested in this repository. C.9.5 completed one counted capability
(Energy commissioning now includes evidence in the UI, B26, already counted as “commissioning and acceptance”) and one
Core item outside the count (A19). **No percentage changes**: Core 83 %, Energy 67 %, Operations 73 %, Driver 67 %,
Transition 80 %, Intelligence 60 %. Better screenshots do not change these figures.

## 4. Separate assessments

| Dimension | Assessment | Basis |
|---|---|---|
| **Functionality** | Improved in targeted areas; integrity strengthened (F1). No capability percentage changes | §2, §3, tests |
| **Visual maturity** | Improved on reworked screens (Energy setup and overview, Operations shell and plan detail, Driver home charging, Transition periods, showcase). Most other screens keep pre-C.9.5 inline styling that matches the tokens; adoption continues (B27) | gallery |
| **Journey completeness** | 11 journeys: 7 complete in the browser, 4 complete with a documented gap (see §9) | §9 |
| **Accessibility** | Automated: axe (WCAG 2.0/2.1/2.2 A and AA rules) reports **0 violations** on 7 changed screens at 1440 and 390 after two fixes; keyboard patterns in components (tabs, dialogs, radios). **Not claimed:** manual screen-reader session, keyboard-only walk-through by a person, WCAG conformance | `docs/screenshots/c95/a11y-results.json` |
| **Performance** | Gzip payload per main page: Operations 178.5 → 193.2 KiB (+8.2 %), Energy 116.4 → 126.9 KiB (+9.0 %), Transition 106.9 → 109.5 KiB (+2.5 %); showcase loads separately (88.6 KiB). No new third-party runtime dependency | §5 |
| **External validation** | **None.** No device testing, no user research, no accessibility auditor, no commissioning engineer review | — |

## 5. Performance comparison (like-for-like `vite build`, same machine)

| App | Before (`22ca61e`) raw / gzip | After raw / gzip | Gzip change |
|---|---|---|---|
| Operations (main page: JS + CSS) | 645.3 / 178.5 KiB | 691.6 / 193.2 KiB | +14.7 KiB (+8.2 %) |
| Operations showcase page (separate entry) | — | 88.6 KiB gzip | new, not loaded by the app |
| Energy | 366.1 / 116.4 KiB | 404.3 / 126.9 KiB | +10.5 KiB (+9.0 %) |
| Transition | 356.1 / 106.9 KiB | 365.8 / 109.5 KiB | +2.7 KiB (+2.5 %) |

The growth is the shared components and token CSS (Operations, Energy) and the Transition domain module now reached by
the label import (B27 follow-up: move labels to a light module, about −2 KiB). Driver web export size was not compared
(its build depends on the live/demo flags); the Driver changes add no dependency. The measurement note: the demo's own
build mode produces larger, unminified-equivalent bundles; only like-for-like builds are compared here.

## 6. Responsive results

`scripts/ui-gallery.mjs` checked 34 screens at 1440, 768 and 390 px: **no horizontal overflow and no page errors**
(manifest in `docs/screenshots/c95/after/manifest.json`). The showcase was additionally checked at 320 px (no
overflow, after a shell fix found during the phase). Widths 375, 430, 1024, 1280 and 1920 are in the token set and the
handbook but were **not all captured** this phase.

## 7. Navigation register

| Item | Before | After |
|---|---|---|
| Demo persona switching | Separate role row of 8 chips under the product header (looked like production navigation) | Inside the sandbox banner as “View as”, scrolling sideways on phones; absent outside the sandbox |
| Real multi-role accounts | Same row | Compact role row only when the account has more than one role |
| Energy site sections | 10 tabs; onboarding and commissioning stacked on Overview | 11 tabs; “Setup & commissioning” has its own URL (`#/site/<id>/commissioning`); Overview links to it |
| Fleet plan detail | Not available | Opened from the saved plan; version history navigable in place |
| Return to the Experience Centre | Present | Unchanged, now ≥ 24 px |
| Cross-product access | Per account | Unchanged: no unrestricted cross-product access |

## 8. Driver history and home log

API: `GET /v1/me/home-charging?from&to&limit&cursor`; totals and months over the whole period; `totals.complete: true`;
inclusive local dates in America/Grenada. App: reporting period (this month, 3 months, 12 months, all time),
summary (energy, entries, spend per currency, entries without a cost “not counted as zero”), monthly breakdown,
entries newest first with “Show more”, edit and delete with a bottom-sheet confirmation. Expo SDK 57 APIs used from the
installed packages (expo 57.0.34, react-native 0.86.3, react-native-safe-area-context 5.7.0): safe areas from
`react-native-safe-area-context` (React Native's `SafeAreaView` is deprecated), `AccessibilityInfo.isReduceMotionEnabled`,
in-app confirmation because `Alert.alert` does not render on React Native web. **docs.expo.dev was not reachable from
this environment** (network policy); the installed package sources were read instead.

## 9. The 11 journeys

| # | Journey | State | Evidence or gap |
|---|---|---|---|
| 1 | Energy manager: portfolio → site → performance → alarm → work order → report | Complete | e2e `energy.spec.ts` (portfolio, site, alarms, work orders); reports tab captured in the gallery; report generation covered by Core tests |
| 2 | Commissioning engineer: planned site → checklist → evidence → submission | Complete | API tests; browser check of the workflow; evidence needs an accepted (scanned) document |
| 3 | Asset owner: review → decision → operational status | Complete | `c91-energy-journey` (owner accepts), `c95-commissioning-bypass` |
| 4 | Charging operator: dashboard → charger → session → reconciliation | Complete (simulated chargers and payments) | e2e `operations.spec.ts` |
| 5 | Fleet manager: readiness → schedule → save plan → compare revisions → decide | Complete | browser check (save, revise, compare, history); plan tests |
| 6 | EV driver: discovery → simulated charge → completion → receipt | Complete (simulated) | e2e `driver.spec.ts` |
| 7 | EV driver: analytics → home charging → add → history → edit or delete | Complete | browser check; e2e updated |
| 8 | Institutional contributor: submission → validation → correction → resubmission | Complete | existing Transition e2e |
| 9 | Reviewer and publisher: evidence → review → approval → publication | Complete | existing Transition e2e |
| 10 | Platform administrator: organisation → user → entitlement → issue → resolution | Gap: orphan reconciliation has an API but no console screen yet | B29 / console follow-up |
| 11 | Owner: Experience Centre → app → guided workflow → return | Complete | Experience Centre “New in C.9.5”; return links |

## 10. Deliverables index (20)

1 report (this) · 2 [checkpoint](phase-c9.5-checkpoint.md) · 3 [audit and implementation register](c9.5-ui-audit-and-plan.md) ·
4 [DS 2.0 documentation](../handbook/14-design-language.md#5--design-system-20-c95) · 5 component inventory (handbook §5) and showcase (`/design-system.html`) ·
6 product visual evidence (`docs/screenshots/c95/after/`) · 7 navigation register (§7) · 8 [before-and-after gallery](../screenshots/c95/gallery.html) ·
9 responsive results (§6) · 10 accessibility assessment (§4, `a11y-results.json`) · 11 performance comparison (§5) ·
12 [commissioning assurance](c9.5-commissioning-assurance.md) · 13 Driver history and home log (§8) · 14 fleet plan UX (§1, §7) ·
15 Transition visualisation (§1) · 16 website screenshots (`apps/website/assets/`) · 17 [owner acceptance package](c9.5-owner-acceptance-package.md) ·
18 capability (§3) and defect (§2) registers · 19 [revised critical path](remaining-developer-work.md#c95-changes-and-totals) · 20 final commit, PR and CI (§11).

## 11. Final verification

Recorded after the last commit of the phase, in the PR #26 description and the checkpoint.
