> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Phase 6.2 completion report: Advanced Energy Intelligence, Institutional Reporting and Financial Operations

**Branch:** `feature/tropos-phase6.2-intelligence` (draft PR #13 → `feature/tropos-phase6.1-integrity`)
**Started from:** `1366353` (Phase 6.1, CI run #155 green)
**Date:** 3 Dec 2026

**Status:**
- Nothing merged; `main` untouched; no paid infrastructure; no live integrations.
- No real equipment or payment connection.
- Every demonstration figure is synthetic.

## 1 · Executive summary

Phase 6.2 turns Tropos Transition from an annual MVP into a tool an energy ministry, utility or regulator could pilot. Seven areas changed.

**Release integrity: four findings reproduced and closed (0030).**
- The database computes the row and manifest hashes.
- A manifest can be written only in the transaction that publishes its dataset.
- Every release has a manifest or is explicitly legacy.
- Reproduction never substitutes newer methods.

**Monthly intelligence: monthly and annual analytics.**
- A missing month is a gap, never zero.
- Stocks are never summed.
- A part year is labelled year to date.

**Methodology and quality.**
- Per-jurisdiction methodology approvals: append-only, needing two different people, and synthetic in the demonstration jurisdiction.
- Stated uncertainty, with conservative worst-case intervals and no assumed independence. If any input lacks it, the result says "not quantified".
- A national data-quality dashboard.

**Submissions.**
- Per-country templates, a check that stores nothing, and a five-step wizard.
- A workshop package for institutions (docs/71).

**Policy and projects.** A policy workspace, refined project stages and a pipeline scenario labelled as a scenario.

**Reporting.**
- Monthly, quality and pipeline reports, plus an evidence package and the release history.
- A print layout and a regional compatibility statement.
- The public page is designed and **disabled**.
- An indicative CCREEE/ICAT mapping, not reviewed by either body (docs/72).

**Operations finance.**
- Revenue figures are split by currency and tax basis (two defects fixed).
- A reconciliation-case workflow for payments with an unknown outcome:
  - provider evidence only, never an operator's assertion;
  - a second person must resolve;
  - applied once;
  - an append-only history.

**Release preparation.**
- Energy pilot: an onboarding checklist by segment and validated synthetic samples. The REAP facility is still **planned**.
- Driver regressions: green.
- Release docs reconciled, with all 13 stacked PRs mapped and a consolidation plan.

**Readiness:** suitable for a moderated Transition demonstration and a workshop with institutions, on synthetic data. **Not** ready for official national reporting, and it makes no such claim. Real payment-settlement resolution still depends on a verified payment provider.

## 2 · Workstreams

| # | Workstream (brief §) | Status | Commit |
|---|---|---|---|
| 1 | Release-manifest integrity (§3) | Done | `99dab17` |
| 2 | Monthly analytics (§4) | Done | `b15ab1c` |
| 3 | Methodology governance, uncertainty, data quality (§6–7) | Done | `6b84e22` |
| 4 | Submission templates, wizard, workshop package (§8) | Done | `0760e4d` |
| 5 | NDC/policy and project intelligence (§5, §9) | Done | `381cd13` |
| 6 | Operations finance and reconciliation (§11) | Done | `5d66059` |
| 7a | Reports and exports (§10) | Done | `d7c6919` |
| 7b | Energy pilot review (§12) | Done | `09b9656` |
| 7c | Driver regressions (§13), release docs (§14), testing (§15), Experience Centre, this report | Done | final commit (§12) |

**Outstanding** (all require an owner or institutional decision, or an external party):
- **Institutions:** approval of definitions; a real data submission; agreed deadlines; the decision on whether to publish a public page.
- **Regional bodies:** CCREEE/ICAT review of the mapping.
- **REAP:** who reconciles driver top-ups (R-49); pilot client selection.
- **External providers:**
  - a verified payment-provider lookup and settlement API;
  - vendor agreements for live Energy data;
  - the backup drill on the chosen hosting provider.

## 3 · Improvements by platform

**Tropos Transition (API and app)**
- **Sections:** Monthly analytics, Data quality, Approvals (in Methodology), the guided submission wizard, a reworked Register, the NDC and policy workspace, Reports and exports, and regional compatibility.
- **Endpoints (12 new):** series, methods, method-decisions, confirm, quality, templates, preview and releases. CSV output was added to series, quality and register, and `format=evidence` to report.
- **Migrations:** 0030, 0031 and 0032, all additive.

**Tropos Operations**
- The revenue waterfall and the refunds KPI are typed per currency and tax basis.
- In Payment reconciliation: a "What to do" column, "Payments with an unknown outcome", and reconciliation cases with a case panel.
- Core API: 8 reconciliation endpoints and migration 0033.

**Tropos Energy:** an onboarding checklist by segment (docs/73); three synthetic import samples validated by tests. No code change was needed to the importer.

**Tropos Driver:** no functional change. The unit and browser suites are green (§6).

## 4 · Defects found and fixed (a regression test first in each case)

| Defect | Fix | Test |
|---|---|---|
| Manifests recorded null row hashes for inputs of other kinds | The database computes each input's row hash | `transition-release` |
| A dataset could be published without a manifest (direct SQL, app role) | Commit-time check (0030) | `transition-release` |
| A manifest could be forged after publication | Insertion allowed only in the publishing transaction (`xmin`) | `transition-release` |
| A manifest was not checked against the database (period, ids, hashes) | Content checks; hash computed by the database | `transition-release` |
| The dashboard defaulted to a part year (2026) | Defaults to the latest complete year | `transition` (analytics) |
| The trend chart described the generation share with the retired 1.0 definition | Text corrected; year to date filtered out of the trend | e2e `transition` |
| A confirmed zero made confidence null | Confirmed zeros excluded from the confidence calculation | shared `transition` |
| Year to date was unavailable nationally because October was incomplete | Year to date runs through the last complete month, naming the skipped months | `transition` (analytics) |
| Policy contributions were refused for not using the target's unit | The unit check applies only to milestones and projections | `transition-governance` |
| The Operations revenue waterfall and "Refunded MTD" added refunds across currencies | Per-currency `revenueSummary` | `finance.test.ts` |
| VAT-inclusive refunds were subtracted from ex-VAT net revenue | Separate, labelled lines | `finance.test.ts` |
| A payment with an unknown outcome had no resolution route | Reconciliation cases (0033) | `recon-cases`, e2e |
| Wallet top-ups could not be reconciled by anyone (no `payments.refund` on `ten_public`) | **Not fixed in code: an owner decision** (R-49). The test grants an explicit membership | `recon-cases` |

## 5 · New capabilities (summary)

See `docs/phase6.2-progress.md` §1–7a for detail, and docs/71, 72 and 73 for the institutional and pilot material.

## 6 · Test results

| Suite | Result |
|---|---|
| `npm run check` (lint, types, secrets, unit and API tests on PGlite) | Pass: core **461 passed + 2 skipped** (the 2 run on PostgreSQL only); shared 57; Operations 45; Transition 4 |
| Core API on PostgreSQL 16 (app role, RLS) | **463 / 463** (60 files), up from 429 at the start of the phase |
| Browser e2e (Playwright, all apps) | **91 / 91**, up from 85; Operations rerun 24 / 24 after the Experience Centre change |
| Driver unit tests | 45 / 45 |
| Upgrade drill: Phase 6.1 (`1366353`) database with seed → 0030–0033 | Pass. Preflight safe; 33 migrations; 10 releases registered legacy; **0 manifests invented**; payments untouched |
| Earlier drill: `b15ab1c` → 0031 | 36 / 36 releases still verify (row-hash stability) |
| Backup drill (PostgreSQL 16, database and files) | Pass. Restored copy matches; 67 RLS tables; app-role privileges intact; 3/3 documents |
| Production-profile smoke | Pass |
| Staging-profile smoke | Pass |
| Demo smoke (`npm run demo:smoke`) | Pass: every Experience Centre link resolves (41 Operations, 12 Energy and Driver, 5 Transition, API, Driver) |
| `npm audit` | 0 critical, 0 high, 3 moderate (build-time Expo tooling; no compatible fix; docs/66 §4 and §6) |

## 7 · Screenshots and demonstration

**Screenshots** are in `docs/screenshots/phase6.2/`:

| File | Shows |
|---|---|
| `01-transition-monthly-analytics-gaps.png` | Monthly analytics with gaps |
| `02-transition-data-quality.png` | Data quality |
| `03-transition-per-country-approvals.png` | Per-country approvals |
| `04-transition-submission-wizard.png` | Submission wizard |
| `05-transition-pipeline-scenario.png` | Pipeline scenario |
| `06-transition-ndc-policy-workspace.png` | NDC and policy workspace |
| `07-transition-reports-release-history.png` | Reports and release history |
| `08-transition-report-print-layout.png` | Print layout |
| `09-transition-regional-compatibility.png` | Regional compatibility |
| `10-operations-revenue-by-tax-basis.png` | Operations revenue by tax basis |
| `11-operations-reconciliation-case.png` | Reconciliation case |
| `12-experience-centre-phase6.2.png` | Experience Centre |

**To run the demonstration:** `npm run demo`, then open the Experience Centre (`/start.html` on the Operations port). Two new journeys:
- **"Monthly intelligence, quality and evidence (Phase 6.2)"**: seven steps through the Transition app.
- **"Payment with an unknown outcome"**: Operations, with the second-person resolution as `finance.controller@example.invalid`.

All accounts are fixtures on `example.invalid`.

## 8 · Readiness and risk

| Area | Readiness |
|---|---|
| Transition demonstration and workshop with institutions | Ready (synthetic) |
| Transition pilot with real institutional data | Needs the workshop, data agreements, definitions approved by the institutions, and hosting decided (docs/69 §5, §7) |
| Official national reporting | **Not claimed.** Tropos does not designate official statistics or satisfy UNFCCC obligations |
| Operations finance reconciliation | Workflow ready. Real settlement needs a verified provider (R-53) and the top-ups decision (R-49) |
| Energy pilot | Preparation ready (docs/68, docs/73). Client selection and data agreements pending |

New risks R-49 to R-54 are in docs/64. R-47 and R-48 are closed; R-42 and R-34 are further mitigated.

## 9 · External dependencies

- Institutions in Grenada: utility, regulator, ministry, statistics office.
- CCREEE and ICAT, for any regional or methodological alignment.
- A payment provider with a documented lookup and settlement API.
- Inverter vendors, for API access.
- The hosting provider, for the backup drill and data residency.
- An independent reviewer, for RC-2.

## 10 · Revised estimates (indicative; docs/65, docs/69 §7)

- **Transition Grenada pilot (6T):** 300–580 h → **220–470 h** (US$9.9k–35.3k; XCD 26.7k–95.2k).
- **Total for A + B + C + 6T:** 1,240–2,380 h → **≈ 1,152–2,254 h** (≈ US$59.7k–192.0k; XCD 161.3k–518.4k).
- The range is ±40 %. Nothing is quoted or committed.

## 11 · Recommended next micro-phase (6.3, about 1–2 sessions)

1. **Independent review of RC-2** and an owner decision on consolidation (docs/66 §6, option A).
2. **Top-ups reconciliation role** (R-49): a finance role on the public tenant, with a test.
3. **Transition workshop dry run** with REAP staff, using docs/71 and the wizard. Record the template changes requested.
4. **Small-count suppression and translations** for Transition, if the workshop asks for them.
5. **Payment-provider selection.** Map its lookup and settlement report to the `lookup` interface, with an authorised integration-test plan (docs/06); no live connection until it is authorised.

## 12 · Commits and draft PR

Commits on `feature/tropos-phase6.2-intelligence` since `1366353`:

```
99dab17 WS1 database-verified release manifests; legacy releases explicit
b15ab1c WS2 Transition monthly and annual analytics
6b84e22 WS3 per-jurisdiction methodology governance, stated uncertainty, data-quality dashboard
0760e4d WS4 submission templates, preview and guided wizard; workshop package
381cd13 WS5 NDC policy workspace and renewable project pipeline
5d66059 WS6 finance view models and provider-evidence reconciliation cases
d7c6919 WS7a national report exports, release history, evidence package, regional compatibility
09b9656 WS7b Energy pilot onboarding checklist by segment and validated synthetic import samples
(final) WS7c Experience Centre journeys, screenshots, release docs and this report
```

**Tested commit:** the WS7c commit at the head of #13. Every run above was on a working tree identical to it. The code is unchanged since `09b9656`, apart from the Experience Centre page, which was re-tested. CI on the pushed head is the authoritative check, and its result is recorded in the PR.
**Draft PR:** #13 (not merged).
