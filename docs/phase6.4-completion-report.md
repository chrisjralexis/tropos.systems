# Phase 6.4 completion report: reliability, maintainability, public-repository hardening and release-candidate preparation

| | |
|---|---|
| **Date** | 5 December 2026 |
| **Branch** | `feature/tropos-phase6.4-release-hardening` |
| **Base** | `feature/tropos-phase6.3-handover` at `79629ad` |
| **Draft PR** | [#15](https://github.com/chrisjralexis/troposEVapp/pull/15), stacked on #14. Nothing is merged; `main` is unchanged |
| **Commit tested** | The final commit is given in the PR description and the session summary. The commits are listed in §3 |
| **Working log** | [phase6.4-progress.md](phase6.4-progress.md): detail per workstream |

## 1 · Executive summary

Phase 6.4 made the platform more trustworthy and easier to inherit. It added no product scope.

**Workstreams.** All ten were completed in one phase; no split into 6.4.1/6.4.2 was needed:
- A: public repository;
- B: Operations data reliability;
- C: financial integrity;
- D: time zones;
- E: maintainability;
- F: Transition reporting;
- G: API contracts and documentation;
- H: Experience Centre;
- I: test stability and verification;
- J: release documents.

**Defects.** Eleven were found and fixed, each with a regression test written first (§5). The most consequential:
- **Operations:** a failed request was shown as "none" or zero, and design samples appeared as live data.
- **Payments:** a late provider capture for a payment recorded as failed was silently ignored.
- **Receipts:** receipt years, Operations reporting periods and Transition deadlines were calculated in UTC rather than local time.

**Repository.** The public repository now has:
- a credential and personal-data scanner that also covers Git history;
- CI actions pinned to full commit SHAs;
- `SECURITY.md`, and a clear statement that the code is not open source.

No real credential was found in any commit.

**What this phase does not change.** Every external integration (payments, chargers, vehicles, inverters) is still **simulated** or contract-tested only. This report does not claim closed-beta or commercial readiness (§15).

## 2 · Verified starting baseline

| Item | Verified state (5 Dec 2026) |
|---|---|
| Phase 6.3 head | `79629ade6728eede886af45f241c987c29e3f256` on `feature/tropos-phase6.3-handover`, PR #14, CI run #183 green |
| Pull requests | #1–#14 open, in draft, in a linear stack, 124 commits ahead of `main` |
| History | 126 commits reachable from all refs (all were scanned) |
| Tests at baseline | 470 PostgreSQL API tests, 92 browser tests |

## 3 · Changes by workstream

| WS | Commit | Summary |
|---|---|---|
| A | `dce2bff` | Scanner rewritten: design files included, values never printed, history mode, tests. CI actions pinned to SHAs, `persist-credentials: false`. `SECURITY.md`; history-scan procedure; "not open source" notice; two telephone numbers in design prototypes replaced |
| B | `8474b22` | Operations data states (`model/datasets.ts`): unavailable is never zero, stale is never current, 401/403 clears data. Design samples never shown in live mode. No hard-coded tenant or site ids in tariffs or Energy |
| I | `a0f1809` | Root cause of the intermittent "response disposed" failure (teardown order); flaky tests now fail CI |
| C | `5abda19` | Late capture for a failed payment → `needs_review`, alert, case event. Permission `payments.reconcile` and role `finance_reconciler`, granted to nobody. Race and state-change tests |
| D | `1bdd183` | Local receipt year, Operations periods, session day keys and Transition deadlines, with midnight, month-end, year-end and UTC−5 tests |
| E | `facfa56` | Disputes and Support inbox view models (`model/cases.ts`), tests first |
| F | `354ca80` | Every Transition scenario in the brief mapped to a test; one labelling defect fixed (`annual_other`) |
| G | `8239f63` | OpenAPI schemas for the money paths, validated against real responses. Anchor and Mermaid checks; root README commands checked |
| H | `60926ce` | Experience Centre links to Core status; Replit port defect fixed; browser test for all five products; review guide |
| J | final commit | Release documents, verification suite, this report |

## 4 · Improvements by product

- **Tropos Operations:**
  - honest data states (partial, stale, unauthorised);
  - actions paused on stale data;
  - organisation-scoped tariffs;
  - an Energy site selector;
  - local reporting periods;
  - typed dispute and support view models.
- **Tropos Core:**
  - contradictory provider events are held for review;
  - least-privilege reconciliation;
  - receipt year in the organisation's zone;
  - API schemas for sessions, wallet, payments, webhooks, refunds and reconciliation.
- **Tropos Transition:**
  - deadlines in the jurisdiction's zone;
  - a year with only non-generation annual data is never "complete".
- **Tropos Driver:**
  - the intermittent finalisation test is fixed (the app itself is unchanged).
- **Tropos Energy:**
  - Operations' Energy view loads the organisation's own sites.
- **Experience Centre:**
  - all five products, including Core readiness, environment and system health;
  - correct ports on Replit.

## 5 · Defects identified and corrected

| # | Defect | Fix | Test |
|---|---|---|---|
| 1 | Operations turned failed requests into empty lists (shown as none or zero) | `track()`; `null` shown as "—" | `datasets.test.ts`, e2e |
| 2 | A failed refresh kept the role "live" | `stale` state; actions paused | `live-state.test.ts`, e2e |
| 3 | Design samples shown in live mode when a list was empty or unavailable (10 screens) | `blank()` with an explanation | e2e |
| 4 | Fixed tenant and site ids in tariffs and Energy | Organisation in scope; site selector | e2e |
| 5 | Intermittent "response disposed" browser failure | Teardown order | repeated runs; CI fails on flaky tests |
| 6 | A provider capture for a failed or declined payment was ignored as `already_applied` | `needs_review`, alert, audit, case event | `recon-cases`, `payments` |
| 7 | Receipt year in UTC (23:30 local on 31 Dec numbered in the next year) | Organisation's local year | `timezones.test.ts` |
| 8 | Operations month, quarter and year periods and day keys in UTC | `model/periods.ts` | `periods.test.ts` |
| 9 | Transition "overdue" in UTC (from 20:00 local) | `jurisdictionToday` | `timezones.test.ts` |
| 10 | Transition year with only annual capacity labelled "Complete year" and used as the default complete year | `annual_other` | `transition-year-basis` |
| 11 | Experience Centre linked Transition to an unexposed port on Replit | 3004, with a consistency test | `replit-ports.test.mjs` |

**Documentation defects found by the new checks:**
- two broken anchors;
- root README commands that had never been checked;
- refund behaviour described inaccurately during schema work (corrected before commit).

## 6 · Testing and CI evidence

**Executed in this session (final code unless stated):**

| Check | Result |
|---|---|
| `npm run check`: secret scan, script tests, vendored asset, generated-docs drift, doc checks, typecheck, unit and PGlite API tests | **Pass.** API 479 passed + 2 skipped (PostgreSQL-only), shared 57, Operations 4 + node tests, scripts 9 |
| Full API suite on **PostgreSQL 16** as a non-superuser (RLS enforced) | **481 / 481 passed** |
| Full browser suite (Playwright, CI mode, flaky = failure), after `npm run e2e:prepare` | **97 / 97 passed**, none flaky |
| Clean clone of the pushed branch (`8239f63`): `npm ci` and `npm run check` | **Pass** (5 min 14 s). The npm cache was warm, so a cold-network install was not measured |
| Backup drill (database and uploaded files, restored and verified) | **Pass** |
| Energy-only production profile smoke | **Pass** |
| Staging profile smoke (mock IdP) | **Pass** |
| Upgrade from Phase 6.3 (`79629ad`) | No migration changed. Read-only preflight on a migrated database: **safe to migrate** |
| Native configuration (`npm run verify:native`) | **Pass** (generation only; no APK or IPA built) |
| Whole-history secret scan | No real credential; accepted findings listed by fingerprint |
| `npm audit` | 3 moderate advisories (build tooling; §8) |
| Licence inventory | 529 production packages, 0 flagged |

**Not executed locally:**
- **Docker image build and container smoke.** The image's `npm ci` cannot reach the registry through this session's network proxy, and disabling TLS verification is not acceptable. **CI executed it:** run #200 on `60926ce` was green, including the image build and container smoke.

**CI** (GitHub Actions, push and pull-request runs #184–#201):
- every Phase 6.4 commit that CI completed passed;
- both runs for `1bdd183` (D) were cancelled when the next push superseded them, so CI never tested that commit on its own;
- its changes are included in every later green run (#194 onwards);
- the run for the final commit is stated in the PR.

## 7 · Public repository hardening (no sensitive findings)

- **Scanner:**
  - covers credentials, e-mail addresses on real domains and Caribbean telephone numbers on real exchanges, across all tracked files including design prototypes;
  - prints fingerprints, never values;
  - has a history mode;
  - is tested.
- **History:**
  - all 126 commits were scanned and no real credential was found;
  - some invented contact details remain in early commits; the current files are clean;
  - whether to rewrite history is decision D-11;
  - the details were given to the owner privately.
- **CI:**
  - actions pinned to full SHAs;
  - no persisted checkout credentials;
  - read-only token;
  - no secrets in workflows.
- **Policy:** `SECURITY.md` asks for private reporting. The owner must turn on GitHub private vulnerability reporting.
- **IP:**
  - the repository is not open source and every package is `UNLICENSED`;
  - no licence was added;
  - the wording is for REAP to confirm (D-12).
- **Settings the session could not verify:** the owner checklist is in [security/history-scan.md](security/history-scan.md). Dependabot alerts were reported off, and no ruleset protects `main`.

## 8 · Technical debt resolved and remaining

**Resolved or reduced:**
- the reconciliation role (P-1, code done);
- local periods (most of P-2);
- money-path API schemas;
- Mermaid validation (structural check);
- the root README command check;
- two Operations views extracted;
- one `minimatch` copy updated.

**Remaining** (detail in [handbook/11-technical-debt.md](handbook/11-technical-debt.md)):
- display time zone per organisation: 4–6 h;
- remaining UTC dates (provider settlement day, subscriptions, Energy defaults): 4–8 h, partly needing REAP decisions;
- OpenAPI schemas outside the money paths: 8–16 h;
- 84 `any` in `live.ts`;
- `OpsApp.tsx`, `AppState.tsx` and `transition.ts` size;
- 3 moderate advisories via `@expo/fingerprint` → `minimatch` 10.x. These are build-time only. The only fix npm offers is a downgrade to Expo 52, which is not taken.

## 9 · Developer documentation improvements

- **OpenAPI:** request and response schemas, with authentication, permissions, idempotency, errors and ambiguous outcomes for the money paths (`docs/api/openapi.yaml`; regenerated `handbook/reference/api.md`).
- **Handbook:**
  - §4.8a, reviewing the ecosystem without a developer;
  - Operations data states;
  - security invariants §6.6;
  - technical debt;
  - launch prerequisites (D-11 to D-13).
- **Runbook:** docs/58 §7 covers contradiction alerts, stale or ended access, and security reports.
- **Security:** `SECURITY.md`, `docs/security/history-scan.md`.
- **Transition:** docs/72 documents `annual_other`.
- **Checks:** anchors, Mermaid structure and root README commands, each with tests.

## 10 · Browser testing instructions

See [handbook/04-local-setup.md §4.8a](handbook/04-local-setup.md).

**Locally:**
```sh
npm install
npm run demo
```
Then open http://localhost:3000/start.html. **localhost works only on the computer running the demo.**

**On Replit:** use a **private** Repl and press Run (the same command). Open the webview at `/start.html`.

**Automated:**
```sh
npm run e2e:prepare && npm run test:e2e
```
or `npm run demo:smoke`.

## 11 · Estimated engineering hours and costs saved

These are rough estimates of the human effort the work in this phase replaces, using docs/65's rates (general US$45–75/h):

| Area | Hours |
|---|---|
| Public repository review, scanner and history procedure | 12–20 |
| Operations data states and fixes, with tests | 16–28 |
| Financial integrity review, fix and role | 10–16 |
| Time zone review and fixes | 8–14 |
| View-model extraction | 4–8 |
| Transition integrity review and fix | 6–10 |
| API schemas, conformance test and doc checks | 14–24 |
| Experience Centre, review guide | 4–8 |
| Test stability and verification suite | 6–10 |
| Release documents | 6–10 |
| **Total** | **≈ 86–148 h ≈ US$3.9k–11.1k** |

This is an estimate, not a measurement. It assumes the defects would otherwise have been found before launch.

## 12 · Revised remaining development estimates

docs/65 holds the totals:
- **P-1** is reduced to a decision plus 1–2 h.
- **P-2** is reduced from 6–10 h to 4–6 h.
- **OpenAPI schemas** are reduced from 16–30 h to 8–16 h.
- **Stage A–C and Transition totals** are otherwise unchanged, and this phase did not re-estimate them: ≈ 1,152–2,254 h (docs/65, Phase 6.2 update), minus about 15–25 h.

## 13 · Outstanding external dependencies

Unchanged by this phase:
- hosting provider and managed services;
- identity provider;
- payment provider, including settlement lookup;
- CitrineOS staging and an authorised charger bench;
- Huawei and other vendor access after commissioning;
- app-store accounts and EAS;
- licensed maps and routing;
- counsel review of retention and the DPIA;
- Grenada institutions for the Transition workshop.

None was contacted or verified.

## 14 · Decisions required from REAP

D-1 to D-10 stand ([handbook/13-launch-prerequisites.md](handbook/13-launch-prerequisites.md)). New or changed:
- **D-5:** who holds `finance_reconciler`. The role exists and is held by nobody.
- **D-11:** whether to rewrite public history to remove the early invented contact details.
- **D-12:** licence and ownership wording.
- **D-13:**
  - the provider settlement day;
  - the subscription billing zone;
  - any non-calendar fiscal or VAT period for a territory.
- **Owner settings:**
  - private vulnerability reporting;
  - secret scanning and push protection;
  - Dependabot alerts;
  - branch protection on `main`.

## 15 · Release candidate readiness assessment

| Use | Assessment |
|---|---|
| Independent code review of the stacked PRs | **Ready.** Handbook, schemas, tests and this report give a reviewer what they need |
| Internal demonstrations and private previews (synthetic data) | **Ready** |
| Energy pilot (first production use) | **Not yet.** Needs D-1 to D-3, an environment, a backup drill on that provider, and privacy review |
| Operations pilot | **Not yet.** Also needs a CitrineOS staging bench |
| Driver closed beta (real charging and payments) | **Not ready.** The payment provider is not chosen or integrated, there are no app-store builds, and no real charger has been verified |
| Transition Grenada pilot | **Not yet.** Needs the institutional workshop and approved definitions |
| Commercial launch | **Not ready** |

## 16 · Recommended next phase

1. **REAP decisions:** D-1 (consolidate the PR stack), D-5, D-11, D-12, and the owner settings checklist.
2. **Independent review** of the release candidate, then merge to `main` by the chosen consolidation option.
3. **Energy pilot environment:**
   - choose the provider and identity provider (D-2, D-3);
   - provision staging;
   - run the backup drill there;
   - onboard one pilot client by CSV.
4. **Engineering, in parallel:**
   - the per-organisation display zone (P-2 remainder);
   - typing `live.ts` from the new schemas;
   - splitting `transition.ts`.
