# Phase 6.3 completion report: developer experience, documentation and codebase polish

| | |
|---|---|
| **Branch** | `feature/tropos-phase6.3-handover` |
| **Draft PR** | #14 → `feature/tropos-phase6.2-intelligence`, stacked on #13 |
| **Started from** | `0a34f32` (Phase 6.2 head; CI runs #172–173 green) |
| **Date** | 3 Dec 2026 |
| **Constraints kept** | `main` untouched; nothing merged or force-pushed; no deployment, paid infrastructure, real equipment or payment integration |

## 1 · Executive summary

**The main outcome is a single entry point.** A professional developer can now take over Tropos from `docs/handbook/` without reconstructing the history of the AI development sessions. It contains:
- 13 handbook pages and 5 product guides, each product guide with a screen → code → API table;
- 11 architecture and workflow diagrams, validated by rendering;
- a first-day checklist and a first-week plan;
- three new **generated** references, rebuilt from the code and checked for drift in CI:
  - a data dictionary from the migrated schema;
  - an API reference with the implementing file of every one of the 220 operations;
  - a client → API map.

**Verifying the documentation against the code found and fixed four real defects:**
1. Live Operations showed design samples when Tropos Core was unreachable.
2. Switching organisation could show the previous organisation's data.
3. Reconciliation evidence about another transaction, or conflicting evidence, could resolve a payment case.
4. A Transition year could be labelled complete when only another kind of dataset was annual.

**It also found two quality-assurance gaps:**
- the OpenAPI contract was not valid YAML (129 unquoted summaries), so standard tools could not load it;
- CI never ran the generated-reference drift checks.

**Every fix has a regression test, and every quality gate passes:**
- PostgreSQL 16: 470/470;
- Playwright: 92/92;
- backup drill;
- upgrade drill from Phase 6.2;
- production-profile, staging and demo smoke tests.

## 2 · Changes completed

| Package | Commit | Content |
|---|---|---|
| WS1 · Targeted safety fixes | `2417242` | Items 1–4 above; server default time zone centralised; proposals P-1 and P-2 |
| WS2 · Source documentation and generated references | `d58d5de` | Seven module headers; `COMMENT ON` for all 88 tables (migration 0034, comments only); data dictionary and API reference generators; Markdown link check; OpenAPI fixed and its validity tested |
| WS3 · Handbook, diagrams, product guides, documentation control | `639dfcc` | `docs/handbook`; client → API map; `docs/README.md` split into current, generated and historical; historical banners; README, `.env.example` and `.replit` corrected; CI documentation step |
| WS4 · Verification, sources of truth, report | final commit (§9) | `npm run` commands in the documentation verified automatically; docs 63, 64, 65 and 66 updated; this report |

## 3 · Documentation created, revised or consolidated

**Created:**

| Kind | Files |
|---|---|
| Handbook index | `docs/handbook/README.md`, which names the single sources of truth |
| Handbook pages | 01 overview · 02 architecture · 03 diagrams · 04 local setup · 05 development · 06 security · 07 database · 08 integrations · 09 deployment · 10 troubleshooting · 11 technical debt · 12 onboarding · 13 launch prerequisites and decisions |
| Product guides | `products/core.md`, `driver.md`, `operations.md`, `energy.md`, `transition.md` |
| Generated references | `reference/schema.md`, `reference/api.md`, `reference/client-api-map.md` |
| Progress record | `docs/phase6.3-progress.md` (resumable checkpoint) |

**Revised:**
- **Root and index:** `README.md` (Transition included, current links, ports); `docs/README.md` (navigator).
- **Configuration:** `.env.example`; `.replit`.
- **Single sources of truth:** docs 63 (readiness), 64 (risks R-55 to R-60), 65 (estimates) and 66 (PR #14, migration 0034).
- **Contract:** `docs/api/openapi.yaml` (valid YAML).

**Consolidated:**
- 26 superseded numbered documents and every earlier phase report carry a *Historical* banner naming their current replacement.
- Nothing was deleted: they remain the audit trail.
- The two competing "start here" documents (`29-developer-onboarding.md`, `62-developer-handover.md`) now point to the handbook.

**Single sources of truth:**

| Topic | Document |
|---|---|
| Architecture | handbook 02 and 03 |
| Readiness | docs/63 |
| Risks | docs/64 |
| Release candidate | docs/66 |
| Deployment | docs/67, with handbook 09 |
| Launch prerequisites and decisions | handbook 13 |

## 4 · Code areas improved

| Area | Change |
|---|---|
| `apps/operations` | `model/live-state.ts` (`liveScreen`, `LatestOnly`); `CoreUnavailable.tsx`; `OpsApp.tsx` loads with latest-request-wins and clears data on an organisation switch; the unreachable sample fallback was removed |
| `services/core-api/src/modules/recon-cases.ts` | Provider-reference discrepancy; conflicting-outcome guard; evidence counts from the latest escalation |
| `services/core-api/src/services/transition-data.ts` | Pure `yearBasis()` (basis follows generation); honest note when no month is complete |
| Server time zone | 13 literals replaced by `DEFAULT_TIMEZONE` |
| Module documentation | `auth/principal.ts`, `http/app.ts`, `modules/common.ts`, `sites.ts`, `charging.ts`, `energy.ts`; Driver `state/AppState.tsx`. The rest of the code was already well documented; nothing trivial was added |
| Database | Migration 0034 (`COMMENT ON` only) |
| Tooling | `scripts/gen-schema-docs.ts`, `gen-api-docs.ts`, `gen-client-map.ts`, `check-docs.mjs`; npm scripts `docs:generate` and `docs:check`; `yaml` declared as a dev dependency; CI step |

## 5 · Architecture and workflow references

[docs/handbook/03-diagrams.md](handbook/03-diagrams.md) has 11 Mermaid diagrams, each marking components as implemented, simulated (`SIM`), planned or external (`EXT`):
1. ecosystem;
2. authentication and identity;
3. organisation and jurisdiction isolation;
4. EV charging and payment state machine;
5. payment reconciliation;
6. solar ingestion and reporting;
7. maintenance and work orders;
8. Transition submission → publication;
9. cross-platform data flows;
10. deployment (proposed);
11. backup and recovery.

All 11 render without error in `mermaid@11.4.1`. Each was checked against the code; two statements were corrected (the dataset return paths, and how the app role is used).

## 6 · Current product readiness

**Unchanged from Phase 6.2 apart from the fixes above.** Evidence is in docs/63.

| Product | Readiness |
|---|---|
| Energy | Ready for an Energy-only pilot once an environment exists (CSV onboarding approved; vendor feeds simulated) |
| Operations | Complete for a pilot with simulated charging and payments |
| Driver | Complete for a closed beta once a payment provider, real chargers, maps and app-store builds exist |
| Transition | A functional MVP on synthetic data, ready for an institutional workshop |

## 7 · Remaining technical debt

Detail, approach and hours are in [handbook 11](handbook/11-technical-debt.md):
- **Large modules:** `OpsApp.tsx` (about 1,470 lines), Driver `AppState.tsx` (about 1,100), `transition.ts` (about 870) and `TransitionApp.tsx` (about 680). Each has an extraction plan that starts with view-model tests. They were not split this phase: a mechanical split without a test net is the riskier option.
- **Display time zone fixed to Grenada (P-2).**
- **Top-up reconciliation role (P-1).**
- **OpenAPI** has no request or response schemas.
- **Mermaid validation** is not in CI.
- **Demo samples** are not reconciled between screens.
- **3 moderate Expo build-tool advisories.**

## 8 · Security and operational risks

New and closed risks are in docs/64 (Phase 6.3 update).

**Closed:**
- R-55: design samples presented as data;
- R-56: stale data after an organisation switch;
- R-57: reconciliation evidence;
- R-58: invalid contract and unchecked drift.

**Mitigated:** R-59 (fragmented knowledge).

**Still open, and the most important:**
- **R-49:** nobody may reconcile top-ups.
- **R-46:** the owner path can disable triggers.
- **R-53:** the simulated provider lookup.
- **R-60:** the display time zone.
- **No environment, backup or identity provider exists yet.**

## 9 · Test results and evidence

All runs are local, on the final working tree. CI results on the pushed head are recorded in PR #14.

| Gate | Result |
|---|---|
| `npm run check` (secret scan, vendored assets, documentation links and npm commands, four generated references, typecheck, all unit and API tests on PGlite) | Pass. Core 468 + 2 skipped (the 2 run on PostgreSQL); shared 57; Operations 45 + live-state; Transition 4 |
| Core API on PostgreSQL 16 as a non-superuser | **470/470** (61 files), up from 463 |
| Playwright, every app, with axe | **92/92**, up from 91 (new: unavailable-Core behaviour) |
| Upgrade drill: Phase 6.2 database with seed (`0a34f32`) → 0034 | Pass. Preflight safe; 34 migrations; 0 tables without a comment; 37/37 manifests still verify |
| Backup drill (database and documents) | Pass. Restored copy matches; 67 RLS tables; app-role privileges intact; 3/3 documents |
| Production-profile smoke test | Pass |
| Staging-profile smoke test | Pass |
| Demo smoke test (`npm run demo:smoke`) | Pass. All Experience Centre links resolve (41 Operations, 12 Energy and Driver, 5 Transition, API, Driver) |
| Mermaid diagrams | 11/11 render |
| `npm audit` | 0 critical, 0 high; the 3 known moderate (build-time, no compatible fix). The production gate passes |
| CI (four jobs) on WS1 and WS2 | Green (runs #174–177). WS3 and the final head: see PR #14 |

**Tested commit:** the final WS4 commit at the head of PR #14. All runs above were made on a working tree identical to it.

## 10 · Outstanding external dependencies

Unchanged in substance. Handbook 08 now lists them per integration, with acceptance criteria:
- hosting provider and managed services;
- identity-provider tenant;
- payment provider (with a settlement lookup);
- CitrineOS staging and a test charger;
- Huawei northbound account after commissioning;
- licensed maps and routing;
- Expo or app-store accounts;
- telematics provider;
- counsel review of retention;
- the institutions, for Transition;
- an independent reviewer.

## 11 · Developer onboarding instructions

Follow [docs/handbook/12-onboarding.md](handbook/12-onboarding.md).

**Day 1:**
1. Install and run `npm run check`.
2. Run `npm run demo`.
3. Walk four Experience Centre journeys.
4. Read handbook 01–03 and the security checklist.
5. Trace `POST /v1/sessions` through the API reference, the code and the data dictionary.

**Days 2–5:** Core and data (with PostgreSQL), then your product guide, then a small reviewed change with tests, then release, rollback and restore.

## 12 · Estimated reduction in onboarding and maintenance effort

These are indicative judgements, not measurements; the assumptions are stated so they can be challenged.

| Assumption | Before Phase 6.3 | After |
|---|---|---|
| Material a new developer had to reconcile | 88 documents written over 14 phases; two competing "start here" pages; superseded facts not marked; README missing a product | One handbook, five product guides, three generated references; historical documents labelled |
| Time to locate a screen's code and endpoints | Search the code (about 15–30 min per feature) | Screen tables plus the client → API map (about 2–5 min) |
| Time to understand isolation, money and Transition rules well enough for a safe change | 3–5 days, reading phase reports and code | 1–2 days: security page, database page, diagrams, module headers |
| Time to a first safe, reviewed change (senior full-stack developer) | **8–12 working days (64–96 h)** | **4–6 working days (32–48 h)** |

**Estimated saving per incoming developer:** 24–64 h (central figure about 40 h). With 2–3 developers joining for the next stages, that is about **50–190 h**, or US$2.3k–14.3k at US$45–75/h.

**Ongoing maintenance:**
- The generated references and CI checks remove a class of documentation drift. The contract, schema and client map can no longer silently diverge.
- Estimated saving: 1–2 h per developer per week during the first three months, falling after that.

**Not counted:** the defects closed in this phase. Each would otherwise have surfaced in a pilot, at a higher cost.

## 13 · Revised remaining development and cost estimates

Detail is in docs/65 (Phase 6.3 update).

**Required work:**
- Newly costed items: P-1 top-up reconciliation role, 4–8 h; P-2 display time zone, 6–10 h.
- **Revised total for stages A + B + C + 6T: ≈ 1,162–2,272 h (≈ US$60.2k–193.4k; XCD 162.4k–522.0k)**, up from 1,152–2,254 h. Same rate and ±40 % assumptions.

**Optional maintainability package: 82–139 h.** It covers:
- module splits with tests first;
- OpenAPI schemas;
- Mermaid validation in CI;
- reconciling the demo samples.

**Onboarding:** the saving in §12 reduces the risk of overrunning the estimates; it does not lower them, because the roadmap had no explicit ramp-up allowance.

## 14 · Recommended next phase (6.4, about 1–2 sessions, or the first sprint of a human team)

1. **Independent review of the release candidate** using handbook 06 §6.6 and docs/66; decide D-1 (consolidation).
2. **P-1 and P-2,** once REAP has decided (10–18 h).
3. **Start the Operations module extraction:** view-model tests for two connected views, then move their mapping out of `live.ts` and `OpsApp.tsx` (8–12 h for the first two).
4. **OpenAPI request and response schemas** for the money and charging endpoints first.
5. **When a provider is chosen** (D-2, D-3): stand up staging per docs/67 and run the backup drill there.

## 15 · Decisions required from REAP

These are listed in [handbook 13 §2](handbook/13-launch-prerequisites.md#2--decisions-required-from-reap):

| # | Decision |
|---|---|
| D-1 | Consolidation of the 14 stacked PRs |
| D-2 | Hosting provider and region (including where government data for Transition may be hosted) |
| D-3 | Identity provider |
| D-4 | Payment provider |
| D-5 | Who reconciles wallet top-ups (P-1) |
| D-6 | Per-organisation display time zone before a second territory (P-2) |
| D-7 | Energy pilot clients |
| D-8 | Licensed maps and routing |
| D-9 | Retention periods, with counsel |
| D-10 | Whether and when to approach Grenada's institutions for the Transition workshop |
