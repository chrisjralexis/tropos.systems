# Test results (Phase 6.6 final run)

**Branch:** `feature/tropos-phase6.6-quality-ux`.

**Environment:**
- a Linux container;
- Node 22;
- PostgreSQL 16 (local, port 55432, RLS as a non-superuser role);
- Chromium only. Firefox and WebKit run in CI.

**Data:** all synthetic.

**What these results are, and are not.** They are automated tests and automated browser exploration. They are **not** manual testing, owner acceptance, native-device testing or a WCAG conformance assessment.

## 1 · Suites

| Suite | Command | Phase 6.5 final | Phase 6.6 final |
|---|---|---|---|
| Repository check: secrets scan, script tests, generated docs, documentation links, types, unit and API tests on PGlite | `npm run check` | 496 + 2 skipped (API), shared 60, Driver 46, scripts 10 | API 505 + 2 skipped (incl. design-token drift and contrast); shared 62 (+ CSV); api-client 9 (+ failures); Driver 48; scripts 10 |
| API on PostgreSQL 16 (RLS) | `TEST_DATABASE_URL=… npm test -w @tropos/core-api` | 498/498 | **507/507** |
| Browser suite, CI mode (retry only to detect flakiness; a flaky test fails the run) | `CI=1 npm run test:e2e` | 104/104 | **154 passed, 4 skipped** (opt-in visual), 0 flaky |
| Every-screen sweep, 8 widths | `QA_SWEEP_WIDTHS=320,375,390,430,768,1024,1440,1920 npx playwright test tests/e2e/qa-sweep.spec.ts` | — (new) | see §2 |
| Cross-browser sweep: Firefox, WebKit, iPhone 13 and Pixel 7 emulation | CI job "Cross-browser smoke" (`PW_CROSS_BROWSER=1`) | — (new) | Pixel 7 emulation local: 158 visits, 0 findings. Others: see the CI run in the completion report |
| Visual snapshots (opt-in) | `VISUAL=1 npx playwright test tests/e2e/visual.spec.ts` | — (new) | 4/4 |
| Dependency advisories | `npm audit --omit=dev` | — | 3 moderate (`minimatch` through Expo build tooling); 0 high or critical |

## 2 · Browser suite detail

Final run, 6 Dec 2026: 154 passed, 4 skipped (`visual.spec.ts` without `VISUAL=1`), 0 flaky. The sweep had 158 visits and 0 findings.

| Spec | What it covers |
|---|---|
| `qa-sweep.spec.ts` (new) | 79 screens × 2 widths. Fails on: page or console errors, failed requests, overflow, missing headings, and serious or critical axe violations (WCAG 2.0–2.2 A/AA) |
| `failure-matrix.spec.ts` (new) | 10 failure kinds × Operations, Energy, Transition after sign-in: 400, 403, 404, 409, 429, 500, 503, malformed JSON, a proxy HTML page, a network reset |
| `keyboard.spec.ts` (new) | Tab walks on four web apps; scrolling a wide table with the keyboard |
| `visual.spec.ts` (new, opt-in) | Four phone-width baselines |
| `operations`, `energy`, `transition`, `driver*` | Existing workflows, plus the Phase 6.6 regressions (refresh pause, CSV formula safety, export reasons, the signed-in account name, Energy 6.5 fixes) |

## 3 · Before/after measurements

**Bundle sizes:** JavaScript, raw / gzip, production builds.
- Before is the Phase 6.5 head `faaeb99`, built from a worktree; After is this branch.
- The Before builds used this branch's `@tropos/api-client`, a difference of under 1 KB.

| App | Before | After | Change |
|---|---|---|---|
| Operations | 575.1 KB / 149.1 KB | 577.4 KB / 150.1 KB | +2.3 KB / +1.1 KB |
| Energy | 299.6 KB / 87.9 KB | 299.4 KB / 87.8 KB | −0.2 KB / −0.1 KB |
| Transition | 272.1 KB / 78.8 KB | 274.5 KB / 79.2 KB | +2.4 KB / +0.5 KB |
| Driver web (live) | not rebuilt at 6.5 | 2,042 KB / 503 KB | — (React Native Web; the native app is what ships) |

**First screen, after only:**
- Method: median of 5 cold loads in desktop Chromium; local servers, no throttling; the API is embedded PGlite.
- Indicative only: they are not field measurements.

| App and screen | Content visible | DOMContentLoaded |
|---|---|---|
| Operations, operator overview | 194 ms | 42 ms |
| Energy (production server), portfolio | 106 ms | 41 ms |
| Transition, dashboard | 74 ms | 42 ms |
| Driver web, sign-in | 167 ms | 111 ms |

**No performance optimisation was made in this phase.** The changes add about 1 KB gzipped. Slow networks and low-end phones have not been measured; see the handover backlog.

## 4 · Visual regression snapshots

- **Where:** `tests/e2e/visual.spec.ts-snapshots/`, four PNGs, about 210 KB in total.
- **Screens:** the Experience Centre, Transition sign-in, Energy sign-in, and Operations "unavailable" (no sample figures).
- **Scope:** Linux Chromium at 390 px, with changing values masked.
- **Updates:** `playwright.config.ts` sets `updateSnapshots: 'none'`, so a baseline changes only with an explicit `--update-snapshots`, after reviewing the diff. A missing baseline fails.

## 5 · Reproducing

```
npm ci && npm run check
npm run e2e:prepare && CI=1 npm run test:e2e
TEST_DATABASE_URL=postgres://…/tropos_test npm test -w @tropos/core-api
QA_SWEEP_WIDTHS=320,375,390,430,768,1024,1440,1920 npx playwright test tests/e2e/qa-sweep.spec.ts
VISUAL=1 npx playwright test tests/e2e/visual.spec.ts
```

`QA_SWEEP_OUT=/path/report.json` keeps the sweep's machine-readable report. Keep it outside the repository; it contains synthetic data only.
