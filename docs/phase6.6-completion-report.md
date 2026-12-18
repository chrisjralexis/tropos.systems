# Phase 6.6 completion report: ecosystem QA, bug hunting, UI/UX refinement and pre-handover acceptance

**Branch:** `feature/tropos-phase6.6-quality-ux`.
- From the Phase 6.5 head `faaeb99`.
- Draft PR against `feature/tropos-phase6.5-pilot-safety`.
- Nothing merged, force-pushed or rewritten.

**Date:** 6 December 2026.

**Progress log:** [phase6.6-progress.md](phase6.6-progress.md).

**Defects:** [qa/defect-register.md](qa/defect-register.md).

## 1 · Summary

Phase 6.6 found and fixed **22 defects**: 2 P0, 6 P1, 11 P2, 3 P3. No critical defect is open.

**The most important:**
- **P0:** a provider lookup with conflicting records could be settled on the first match (D66-06).
- **P0:** CSV exports could run spreadsheet formulas (D66-07).
- **P1:** disputed payments read as "failed" and could still produce a receipt (D66-01, D66-02).
- **P1:** Operations showed a fictional person as the signed-in user (D66-18).
- **P1:** a post-action reload did not pause money actions (D66-05).

**New test systems now guard the whole interface:**
- an every-screen sweep: errors, failed requests, overflow, headings, axe WCAG 2.0–2.2;
- a failure-injection matrix;
- keyboard checks;
- a cross-browser CI job;
- opt-in visual snapshots.

**Results:**
- PostgreSQL: 507/507.
- The browser suite: §8.

**Owner acceptance is pending.** Real-world pilot or production readiness is **not** claimed (§25).

## 2 · Scope and constraints honoured

**Not done, as required:**
- no merge to main, and no merging of earlier pull requests;
- no force-push or history rewrite;
- no change to visibility or licence;
- no purchases;
- no public deployment;
- no real payments, charging control or public government reporting;
- no invented settlement or billing rules: D-13 and D-14 remain owner decisions;
- the Conference facility stays **planned**.

**Test discipline:**
- No check was weakened.
- Retries stay at 1, to detect flakiness, with `failOnFlakyTests`.
- Visual baselines are never written automatically.
- Diagnostic artefacts are synthetic and kept outside the repository.

## 3 · Baseline

| | |
|---|---|
| Commit | `faaeb99` |
| CI | #220 and #221 green |
| Tests | PostgreSQL 498/498; browser 104/104; PGlite 496 + 2 skipped; shared 60; Driver 46; scripts 10 |

## 4 · Method

The QA in this phase was:
- source review of the specific findings A–G;
- automated browser exploration of every screen;
- failure injection;
- API workflow tests;
- axe and keyboard automation;
- screenshots I reviewed myself.

**No person performed manual exploratory testing in this phase,** and no assistive technology or real device was used. Each defect was:
1. reproduced;
2. fixed at its root cause;
3. given a regression test;
4. where practical, confirmed by running that test against the old code.

## 5 · Screen coverage

There are **79 screens**: 34 Operations role screens, the Experience Centre, the Energy portfolio plus 24 site tabs, 10 Transition sections and 9 Driver screens. They are listed in [qa/screen-coverage.md](qa/screen-coverage.md).

Driver flows reached only by action (scan, session, receipt and so on) are covered by the Driver specs.

## 6 · Defects by severity

| Sev | IDs | Open |
|---|---|---|
| P0 | D66-06, D66-07 | 0 |
| P1 | D66-01, 02, 03, 05, 08, 18 | 0 |
| P2 | D66-04, 09, 10, 12, 14, 15, 17, 19, 20, 21, 22 | 0 |
| P3 | D66-11, 13, 16 | 0 |

The register holds reproduction, expected/actual, root cause, fix and test for each defect.

## 7 · Specific findings A–G

| | Finding | Outcome |
|---|---|---|
| A | Driver payment status | `payments.under_review_since` (migration 0036) is read everywhere; no receipt and no top-up prompt while under review (D66-01…04) |
| B | Operations quiet refresh | A post-action reload is marked "Updating…" and pauses money actions (D66-05) |
| C | Provider lookup with several records | Conflicts are recorded, with evidence "unknown"; they cannot settle (D66-06) |
| D | Missing Energy regression tests | 3 tests added, 2 shown to fail on the old code |
| E | Export coverage and formula injection | Shared `csvCell`; grid export; disabled exports with a reason (D66-07…09) |
| F | Time zones | Operations formats in the organisation's zone from `/v1/me` (D66-10) |
| G | Technical debt | CI actions on Node 24 (D66-11); advisories reviewed (§18) |

## 8 · Test results

See [qa/test-results.md](qa/test-results.md).

| Suite | Result |
|---|---|
| `npm run check` (PGlite API, shared, api-client, Driver, scripts, docs, types, secrets) | Pass |
| PostgreSQL 16 with RLS | **507/507** |
| Browser suite, CI mode | **154 passed, 4 skipped** (opt-in visual), 0 flaky (Phase 6.5: 104) |
| Sweep at 8 widths | 632 visits; the 2 findings at 320/375 were fixed (D66-17) and are re-verified |
| CI | Green on the pushed head (see the PR) |

**8a · Final local browser run** (6 Dec 2026): 154 passed, 4 skipped, 0 flaky; the sweep had 0 findings.

## 9 · Failure injection

**Cases:** ten kinds × three applications after sign-in, 30 cases in all.

**Before:**
- raw server text was shown;
- Transition errors looked like loading text;
- a corrupted body read as "could not be reached".

**After:** a plain message per kind, with retry (D66-14, D66-15).

**Covered elsewhere:**
- 401 expiry;
- partial outage (503);
- Driver offline and declined payments;
- double submit, which is refused by the server's decision claims.

## 10 · Cross-application workflows

**A–G all pass:**
- EV charging;
- tariffs, including a **new** test for a tariff published mid-session;
- fleet;
- Energy maintenance;
- Energy data integrity;
- Transition reporting;
- organisation and access.

The table is in the progress log.

## 11 · Exploratory sweep

**Before the fixes:** 158 visits, 29 findings:
- Transition overflow at 390 px;
- Driver tab screens had no headings;
- 2 navigation entries the sweep script itself named wrongly.

**With axe added:** a further 41 serious findings. **After the fixes: 0.** The sweep is now a regression gate in the browser suite.

## 12 · Responsive

All 79 screens were checked at 320, 375, 390, 430, 768, 1024, 1440 and 1920 px.
- **Fixed:** Transition wide tables (D66-12) and the Experience Centre (D66-17).
- Wide tables scroll inside a keyboard-focusable region.

## 13 · Cross-browser

| Engine | Evidence |
|---|---|
| Chromium | Full suite |
| Pixel 7 emulation | Sweep clean (local) |
| Firefox, WebKit, iPhone 13 emulation | The new CI job "Cross-browser smoke". These engines are not installed locally. **First runs:** Firefox and Pixel 7 emulation clean; WebKit and iPhone emulation found D66-21 (Energy Data tab overflow) and D66-22 (overlapping map pins). Both fixed; CI run 47612182019 is green on all four engines and emulations (sweep: 0 findings) |

Emulation is not real iPhone, Safari or Android device testing.

## 14 · Accessibility

**Working toward WCAG 2.2 AA:**
- axe WCAG 2.0, 2.1 and 2.2 A/AA on every screen, with 0 serious or critical findings;
- headings on every screen (D66-13, D66-16);
- label-in-name (D66-19);
- contrast (D66-20);
- keyboard Tab walks;
- keyboard table scrolling.

**No conformance or certification is claimed.** The manual checks still to do are in [qa/ux-audit.md](qa/ux-audit.md) §6.

## 15 · Design language

`packages/shared/src/design-tokens.ts` records the existing palette under semantic names, with type, radii, targets and widths. Tests keep Driver and Transition in step with it and check text contrast. It is documented in [handbook/14-design-language.md](handbook/14-design-language.md).

**This is not a redesign.**

## 16 · UI/UX refinement

Corrections only, keeping the Claude Design direction:
- plain, specific failure messages with retry;
- disabled exports that say why;
- the account menu shows the real person;
- contrast-safe text tones;
- table scrolling;
- headings;
- wrapping role links on the Experience Centre.

## 17 · Performance

| | |
|---|---|
| Bundle change since 6.5 | At most +1.1 KB gzipped (Operations) |
| First-screen content, locally | 74–194 ms |
| Optimisation | None made |
| Not yet measured | Slow networks and low-end devices (backlog) |

## 18 · Security and dependencies

- **CSV formula injection** closed in all six encoders (D66-07, D66-08).
- **`npm audit --omit=dev`:** 3 moderate advisories (`minimatch` through Expo build tooling), 0 high or critical. They are tracked in the backlog.
- **New privileged paths:** none.
- **New endpoints:** none. The `/v1/me` membership `timezone` field is additive and documented.

## 19 · Reusable QA system

| Tool | What it does |
|---|---|
| `qa-sweep.spec.ts` | Every screen; configurable widths; JSON report |
| `failure-matrix.spec.ts` | Failure injection |
| `keyboard.spec.ts` | Tab walks and keyboard table scrolling |
| `visual.spec.ts` | Opt-in baselines; never auto-updated |
| CI "cross-browser" job | Firefox, WebKit and mobile emulation |
| `docs/qa/defect-register.md` | Record format and severity scale |

## 20 · Owner acceptance

See [qa/owner-acceptance-testing.md](qa/owner-acceptance-testing.md):
- **Part A:** a 30–45-minute executive overview;
- **Part B:** a detailed walkthrough per application;
- **Part C:** a technical checklist for an independent developer.

**Status: pending.** Owner acceptance has not taken place.

## 21 · Documentation

**New:**
- `docs/qa/screen-coverage.md`, `defect-register.md`, `ux-audit.md`, `test-results.md`, `owner-acceptance-testing.md`;
- `docs/handbook/14-design-language.md`;
- this report.

**Updated:**
- the handbook index;
- the technical-debt register (three items resolved);
- the README migration range.

## 22 · Files and commits

| Commit | Content |
|---|---|
| `4fe87cd` | A: payment status |
| `1ed6f4e` | B: refresh pause |
| `9617fad` | C: lookup conflicts |
| `c0b98ed` | D: Energy tests |
| `4b3cafc` | E: CSV and exports |
| `39a1d07` | F: time zones |
| `6ae8854` | G: CI actions |
| `5ae4442` | Sweep, Transition overflow, Driver headings |
| `4696056` | Failure matrix and messages |
| `5b585ca` | Workflow B |
| `f455704` | Cross-browser job |
| `d82036d` | Tokens, axe in the sweep, owner guide |
| (final commits) | Accessibility, contrast and identity fixes; keyboard and visual suites; reports |

Migration **0036** is the only schema change.

## 23 · Remaining limitations

- **Native Driver:** iOS and Android are not validated (no runtime or devices).
- **Cross-browser:** Firefox and WebKit run in CI only. Real Safari and iPhone are not tested.
- **Accessibility:** no screen-reader or zoom testing by a person.
- **Integrations:** payments, CSMS, inverter feeds and telematics are simulated or contract-tested only.
- **Performance:** not measured on slow networks or low-end devices.
- **Advisories:** 3 moderate (Expo toolchain).
- **Owner decisions:** D-1…D-15, notably D-13 (settlement day and billing zone) and D-14 (who resolves exception cases).

## 24 · Developer handover backlog

| # | Item | Why | Size |
|---|---|---|---|
| 1 | Screen-reader and zoom pass (ux-audit §6) | Needed for an AA claim | 2–3 days |
| 2 | Native Driver builds on real devices (docs/70) | Driver ships as native apps | 3–5 days plus device access |
| 3 | Resolve the `minimatch` advisory with the next Expo SDK upgrade | Moderate advisory | With the Expo upgrade |
| 4 | Moderate axe items (`region` landmarks in the Operations template) | Navigation by landmark | 1 day |
| 5 | Performance on throttled 3G and a low-end Android (Driver especially; 503 KB gzipped web bundle) | Caribbean mobile networks | 2 days |
| 6 | Live tables for the 9 Operations screens whose export is disabled | Export coverage | 1–2 days |
| 7 | Split `OpsApp.tsx` and `AppState.tsx` (handbook 11.1) | Maintainability | See handbook |
| 8 | Visual baselines for more screens once data rendering is stable across fonts | Regression safety | 0.5 day |
| 9 | Real provider lookup and settlement evidence (D-14), and settlement day and billing zone (D-13) | Owner decisions first | With the provider |

## 25 · Readiness statement

**Handover readiness (code quality): ready for owner acceptance testing.**
- No P0 or P1 defect is open.
- All suites pass.
- The QA tooling is in place.

**Not claimed:**
- owner acceptance, which is pending;
- WCAG conformance;
- native-device validation;
- real-world pilot readiness;
- production readiness.

Those depend on the external gates in [handbook/13-launch-prerequisites.md](handbook/13-launch-prerequisites.md) and, for Energy, [docs/74](74-energy-pilot-acceptance.md).

**Next step:** the owner runs Part A of the acceptance guide.
