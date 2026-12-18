# Phase 6.5 completion report: data integrity, pilot safety, maintainability and release hardening

| | |
|---|---|
| **Date** | 5 December 2026 |
| **Branch** | `feature/tropos-phase6.5-pilot-safety` |
| **Base** | `feature/tropos-phase6.4-release-hardening` at `adc7d21` |
| **Draft PR** | [#16](https://github.com/chrisjralexis/troposEVapp/pull/16), stacked on #15. Nothing is merged; `main` is unchanged |
| **Working log** | [phase6.5-progress.md](phase6.5-progress.md): every defect with its evidence |

**Terms used in this report:**
- **Implemented:** the code exists.
- **Tested:** an automated test executed in this phase passes.
- **Simulated:** runs against a simulator, not real equipment or money.
- **Configured:** a setting or record exists.
- **Externally validated:** checked against a real third party. **Nothing in this phase is.**
- **Production-ready:** the acceptance gates in docs/74 and docs/66 §9 are met. **No product is.**

## 1 · Executive summary

Phase 6.5 found and fixed **20 defects**, each confirmed in the code before it was changed. Most have a regression test that fails on the previous code; the exceptions are listed in §5.

**The most serious:**
- **Operations Export CSV.** In live mode, Export on 17 connected screens **downloaded the design's sample figures** as if they were Tropos Core data.
- **Session expiry.** It left other roles' protected data in memory, and that data reappeared on switching roles.
- **Energy site switching.** Energy could show a previous site's or account's data while loading, and **register a device on the wrong site**.
- **Energy metadata failure.** If the API's metadata could not be read, Energy **fell back to development sign-in**.
- **Late payment captures.** A capture reported after a payment was recorded failed had **no resolution path**, and its history entry was attributed to a person who did nothing.

**What was added:**
- **Payment exception cases:** independent evidence, four eyes, applied once, audited; migration 0035.
- **Energy pilot:** a pathway and an acceptance checklist for REAP's Conference facility (docs/74).
- **Transition:** completeness that follows every electricity system.
- **Secret scanner:** a scanner that can no longer report "clean" when git fails.

**What did not change.** Every external integration is still simulated, and nothing is deployed. Readiness is assessed in §18, without inflation.

## 2 · Baseline repository state (verified 5 Dec 2026)

| Item | State |
|---|---|
| Last reviewed head | `adc7d213219b9410afbba1bd97add2324e89fedc` (PR #15); no newer commits on any branch |
| Pull requests | #1–#15 open, draft, one linear stack |
| CI | runs #202/#203 green on `adc7d21` |
| Tests at that commit | PostgreSQL 481/481 · browser 97/97 (CI mode) · PGlite 479 + 2 skipped |

## 3 · Work completed by platform

| Platform | Work |
|---|---|
| **Operations** | Per-period emissions availability. No samples or sample exports in live mode. Provenance on live exports. Nullable plans. Session-wide expiry with late-answer invalidation. Actions paused while refreshing |
| **Energy** | Keyed latest-wins loader (`load.ts`); site and account switching; sign-out; fail-safe metadata; mutation site guard; draft reset; report acknowledgement loader. Availability KPIs need telemetry. Conference facility specification; connector contract; docs/74 |
| **Core** | Payment exception cases; system-attributed reconciliation history (migration 0035); `under_review` payment status; OpenAPI updates |
| **Transition** | `months_incomplete`; methodology summary and institutional decisions (docs/72) |
| **Driver** | A rejected session ends cleanly; a dropped connection no longer deletes the session (api-client) |
| **Repository** | Secret scanner reliability; data-flow map; demo reset; release plan; registers and runbook |

## 4 · Independently identified defects: confirmed

All of the potential defects named in the brief were confirmed in the code:
- the shared emissions availability key and samples remaining;
- nullable plans crashing the console;
- cached role data after expiry;
- Energy out-of-order loads and stale data;
- the metadata fallback;
- late captures after closure;
- twelve months versus system completeness;
- the scanner's child-process, merge, filename and allowlist gaps.

Evidence for each is in phase6.5-progress.md.

## 5 · Defects fixed

| # | Defect | Test (fails on previous code?) |
|---|---|---|
| 1 | Emissions: one availability key for four periods; a failed period kept samples | e2e (yes) |
| 2 | Live Export CSV fell back to design samples on 17 screens | e2e (yes) |
| 3 | `plans` null crashed the platform console | e2e (written after the fix; the crash is visible in the code) |
| 4 | 401 cleared only one role; other roles' data reappeared | e2e (yes) |
| 5 | Late answers after expiry could be applied | unit (new mechanism) |
| 6 | Actions enabled while refreshing | covered by the existing stale-state test path; no new test |
| 7 | Energy: late answer for the previous site applied | e2e (yes) |
| 8 | Energy: previous site's or account's data shown while loading | e2e and unit (yes) |
| 9 | Energy: device could register on the previous site | guard; covered by #8 |
| 10 | Energy: drafts carried across sites | no dedicated test |
| 11 | Energy: report acknowledgement late answer; failure shown as none | no dedicated test |
| 12 | Energy: metadata failure fell back to development sign-in | e2e (yes) |
| 13 | Energy: any `/v1/me` error signed out | no dedicated test |
| 14 | Late capture after failure had no resolution path | unit (yes) |
| 15 | System events attributed to people | unit (yes) |
| 16 | Payer saw "failed" during a disputed capture | unit (yes) |
| 17 | Availability KPIs computed from missing telemetry | unit (yes) |
| 18 | Twelve months labelled a complete year despite missing systems | unit (yes) |
| 19 | Scanner: git failure passed; merges and unusual names unscanned; allowlist unvalidated | unit (yes) |
| 20 | Driver: rejected session left data; offline refresh deleted the session | unit (new) |

## 6 · Findings that could not be reproduced, or were already correct

- **Energy KPIs:** specific yield, PR (needs measured irradiance) and expected generation and losses were already guarded.
- **Energy connectors:** they already met the new contract.
- **Transition:** empty periods and "no complete month" wording were already correct (Phase 6.3).
- **Driver:** token storage and sign-out were already sound.
- **Operations navigation:** Back and refresh were already covered by passing tests.

## 7 · Improvements to security and reliability

- No live screen can show or export fictional data in place of a failed request.
- Session expiry is session-wide in Operations and the Driver.
- A failed metadata request no longer opens development sign-in in Energy.
- Payment exceptions:
  - independent verification, four eyes and single application;
  - an audited correction;
  - honest attribution of system events.
- Secret scanner:
  - fails closed on git errors;
  - covers merges and unusual names;
  - validates the allowlist.
- **History scan (executed):** 140 commits on all refs, no new finding, no credential.

## 8 · Energy pilot readiness

- **The REAP facility:** specified and tested as a planned project record, **not commissioned and not connected**.
- **The pathway:** eight steps, each marked implemented and tested, procedure, or not tested live. Steps 1–3, 5 and 6 are implemented and tested. Steps 4 and 8 are manual procedures. Step 7 (the Huawei read-only connector) is implemented to unconfirmed vendor material and has **not been tested live**.
- **The acceptance checklist:** twelve areas, each with an owner and the evidence required (docs/74).
- **Not pilot-ready until** the docs/74 gates are met:
  - hosting and IdP;
  - a restore drill on the provider;
  - client agreements;
  - as-built details;
  - an independent data comparison.

## 9 · Transition MRV improvements

- `months_incomplete`: twelve months are a complete year only if every system declared generation in every month.
- **Methodology summary for institutions:** indicators, what they are not (economy-wide, NDC achievement, official statistics), and eight decisions requiring institutional approval (M-1 to M-8).
- No public national reporting is enabled, and no official data is represented.

## 10 · Developer handover improvements

- **Reusable, tested modules:**
  - `apps/energy/src/load.ts`;
  - `afterLoadFailure` / `LatestOnly.invalidateAll`;
  - `twelveMonthCoverage`;
  - `refreshOrExpire`;
  - `REAP_CONFERENCE_PILOT`.
- **Comments:** explain each invariant (why, not what).
- **Handbook:**
  - §2.9 data-flow map;
  - §4.2 demo reset;
  - §6.6, 11 and 13 updated;
  - runbook §8.
- **OpenAPI:** updated for exception cases and `under_review`.
- **Large files:** not split (handbook §11.1).

## 11 · Demonstration and browser testing

```sh
npm install
npm run demo
```
Then open http://localhost:3000/start.html. This works only on the computer running the demo.

- **Reset:** stop with Ctrl+C and run `npm run demo` again; the in-memory database is reseeded.
- **Automated:**
  ```sh
  npm run e2e:prepare && npm run test:e2e
  ```
- **Review without a developer:** handbook §4.8a.

## 12 · Test results compared with Phase 6.4

| Suite | Phase 6.4 | Phase 6.5 (executed this phase) |
|---|---|---|
| API on PostgreSQL 16 (RLS) | 481/481 | **498/498** |
| API on PGlite (`npm run check`) | 479 + 2 skipped | **496 + 2 skipped** |
| Browser (Playwright, CI mode, flaky = failure) | 97/97 | **104/104**, none flaky |
| Shared package | 57 | **60** |
| Driver unit | 45 | **46** |
| Script tests (scanner, docs, ports) | 6 (the Phase 6.4 report said 9; recounted on `adc7d21`: 6) | **10** |

**Also executed on the final code:**
- **upgrade 0034 → 0035 on PostgreSQL 16:**
  - a database built at the Phase 6.4 schema with seed data and an existing reconciliation event;
  - the read-only preflight reported "safe to migrate";
  - 0035 applied;
  - the existing row was kept unchanged, and an event with no actor is rejected by the new constraint;
- backup drill: database and documents restored and verified;
- energy-only production profile smoke: pass;
- staging profile smoke: pass;
- native configuration generation: pass;
- history scan: 144 commits, no new finding;
- `npm audit`: 3 moderate, build-time, unchanged from Phase 6.4.

**Not executed this phase:**
- the Docker image build and container smoke: the session's network blocks the image's `npm ci`; **CI runs both on every push**;
- native builds: no SDKs in this environment; the commands are in docs/70.

## 13 · CI status

- Every Phase 6.5 commit passed CI on its push run (#204, #206, #208, #210, #212, #214, #216, #218).
- Two pull-request runs (#209, #217) were cancelled when the next push superseded them; the matching push runs passed.
- The results for the final commit are in the PR description.
- CI includes the PostgreSQL suite, backup drills, the Docker build and container smoke, and the profile smokes.

## 14 · Remaining technical debt

See handbook §11. New items:
- `under_review` in the Driver session view;
- 10 connected Operations screens without live export;
- unverified provider assumptions for exception cases.

Still open:
- large files;
- `any` in `live.ts`;
- remaining UTC dates;
- per-organisation display zone;
- three build-time advisories.

## 15 · Outstanding external dependencies

Unchanged, and none were contacted:
- hosting;
- IdP;
- payment provider;
- CitrineOS bench;
- Huawei after commissioning;
- app stores;
- maps;
- counsel;
- institutions.

## 16 · Remaining owner decisions

- D-1 to D-13 (handbook §13).
- **New:**
  - D-14: who settles payment exception cases;
  - D-15: Conference as-built details and the first pilot clients.
- Repository settings: protection, scanning, Dependabot, private reporting.
- History rewrite (D-11).

## 17 · Estimated engineering effort remaining

These are additions to docs/65, not a re-estimate:
- new debt items: about 6–12 h;
- Energy pilot engineering reduced by about 8–16 h.

The stage totals stand as in docs/65.

## 18 · Release readiness by product

| Product | Implemented and tested | Externally validated | Production-ready |
|---|---|---|---|
| Tropos Energy | Yes (synthetic and imported data) | No | **No.** docs/74 gates outstanding |
| Tropos Operations | Yes (simulated chargers and payments) | No | No |
| Tropos Driver | Yes (web; simulated) | No (no native build validated) | No |
| Tropos Transition | Yes (synthetic data) | No (no institution) | No |
| Tropos Core | Yes | No | No; staging not provisioned |

## 19 · Recommended Phase 6.6 scope

1. Owner actions:
   - repository settings;
   - D-1 consolidation;
   - D-14 and D-15.
2. Independent review of the stack (docs/66 §9).
3. Staging for the Energy pilot:
   - provider, IdP and secret manager;
   - a restore drill on the provider;
   - a rollback rehearsal.
4. Energy pilot engineering after commissioning:
   - Huawei read-only validation against the SmartLogger (±2 %);
   - CSV backfill.
5. Debt:
   - Driver `under_review`;
   - remaining live exports;
   - per-organisation display zone;
   - typing `live.ts` from the schemas.

## 20 · Final branch, commit and pull request

- **Branch:** `feature/tropos-phase6.5-pilot-safety`
- **Final commit:** stated in the PR description and the session summary.
- **Pull request:** https://github.com/chrisjralexis/troposEVapp/pull/16 (draft, base `feature/tropos-phase6.4-release-hardening`)
