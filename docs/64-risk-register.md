# 64 · Risk register (updated Phase 5.5, 3 Dec 2026)

This register replaces the scattered risk notes in the phase reports.

- **Likelihood and impact:** L (low), M (medium), H (high), judged for the **next stage of use**, not for today's sandbox.
- **Owner:** the party who must act, either Eng (engineering) or REAP.
- **Status:** Open, Mitigated (controls in place, residual risk accepted until the next review) or Closed.

## Closed or mitigated in Phase 5.5

| ID | Risk | Was | Now | Evidence |
|---|---|---|---|---|
| R-01 | Charging concurrency across API instances: CSMS frames for one charger processed in parallel | Open, release-blocking for multi-instance | **Closed** for several API instances on one database: per-charger advisory lock in one transaction per frame | `csms-multi-instance` (PostgreSQL; fails without the lock) |
| R-02 | Duplicate money movements under concurrent retries (one idempotency key credited six times) | Found in Phase 5.5 (reproduced) | **Closed:** claim-first idempotency plus database uniqueness on payments and ledger entries | `concurrency`, `financial-integrity`, migration 0021 |
| R-03 | A driver holds two active sessions (two instances or double taps) | Found in Phase 5.5 (reproduced) | **Closed:** reservation before dispatch plus a per-driver unique index | `concurrency` |
| R-04 | Personal vehicles visible to other members of the driver's tenant | Found in Phase 5.5 | **Closed:** RLS (0022) | `security-audit` (fails without 0022) |
| R-05 | Drivers could not read their own payment status (sessions showed "unpaid") | Found in Phase 5.5 | **Closed:** payer-read policy (0023) | `spending` |
| R-06 | Reports used UTC days: an evening session in Grenada counted on the wrong day or month | Open (Phase 5.4 limitation) | **Closed:** site or territory local periods throughout | `local-periods`, `spending`, shared `periods` |
| R-07 | Mixed currencies summed into one Driver total | Open (Phase 5.4 limitation) | **Closed:** grouped by currency; no conversion exists | `spending`, `live-driver` |
| R-08 | Throughput regression from per-call time-zone formatters | Found in Phase 5.5 acceptance | **Mitigated:** formatter cache; 6 % residual from provenance lookups is documented | Progress doc §8 |

## Open

| ID | Risk | L | I | Owner | Mitigation, next step |
|---|---|---|---|---|---|
| R-10 | **No independent penetration test.** All security testing so far is internal | M | H | REAP (commission), Eng (fix) | Commission one before a closed beta with real money or personal data. Scope: API, RLS, sessions, uploads, webhooks, Driver web build |
| R-11 | **No real CSMS or charger tested.** OCPP behaviour of real hardware is unknown (timeouts, firmware quirks, meter values) | H | H | REAP (hardware, site), Eng | Hardware-in-the-loop test plan (docs/48) on one charger in staging before any field use. Live charging stays disabled |
| R-12 | **No payment provider.** Settlement, refunds, chargebacks and reconciliation are untested against a real provider. Exactly-once execution at a provider cannot be claimed | H | H | REAP (choose provider, merchant account), Eng | Provider sandbox integration with provider idempotency keys and webhook reconciliation. Tax-invoice format confirmed with REAP's accountant |
| R-13 | **Nothing provisioned:** IdP, hosting, backups with point-in-time recovery, alerting, secret manager | H | H | REAP (accounts), Eng | Phase 6 Stage A: private staging, then the Energy pilot. Costs in docs/43 and docs/65 |
| R-14 | **No native build tested on real phones.** Safe areas, font scaling, screen readers, low connectivity | H | M | REAP (Apple and Google accounts), Eng | TestFlight and internal Android track; device test pass; field test in Carriacou |
| R-15 | **Vendor data accuracy unverified.** Huawei and other connectors tested only against recorded or fake responses | M | H | REAP (portal access, site), Eng | The ±2 % parallel validation in docs/56 on the REAP facility |
| R-16 | **Single process measured only.** Capacity on target infrastructure unknown | M | M | Eng | Load test in staging at the expected pilot volume, with alert thresholds |
| R-17 | **Legal and regulatory positions not confirmed:** data protection (Grenada), consumer terms, tax invoices, retention periods | M | H | REAP (counsel, accountant) | Owner decisions listed in the Phase 5.5 report. Nothing is presented as a regulatory conclusion |
| R-18 | **Large front-end modules** (`OpsApp.tsx`, Driver `AppState.tsx`) slow safe change | M | M | Eng | View-model split behind component tests |
| R-19 | **Pre-5.5 data could violate 0021's unique indexes** on a database that existed before this phase | L | M | Eng, REAP (finance decision on any duplicates) | Pre-upgrade checks (progress doc §8). The migration fails safely if violated |
| R-20 | **Emission factor and savings methodology are estimates** (factor vintage 2010–12) | M | M | REAP | Confirm the factor and the method source before external reporting. Values are labelled as estimates |
| R-21 | **Key-person dependency:** most code written in AI-assisted sessions with one owner reviewing | M | H | REAP | Human senior engineer review of the stack before production, using this handover package |
| R-22 | **Map, routing and push providers not licensed** | M | L | REAP | Choose providers; configuration already supports them |
| R-23 | **ClamAV and object storage never run for real** (protocol and signing tested with fakes only) | L | M | Eng | Exercise both in staging (Phase 6 A) |

## Phase 6 update (3 Dec 2026)

**Closed or mitigated in Phase 6:**

| ID | Risk | Now | Evidence |
|---|---|---|---|
| R-24 | Card capture repeated after a provider timeout (reproduced: 9 captures for one session); top-up or command retried after an unconfirmed outcome | **Closed:** intent recorded first; capture outside the transaction; `outcome_unknown` keeps the idempotency claim; commands recorded as timeout | `ambiguous-outcomes` |
| R-25 | Synthetic data and mislabelled provenance in institutional reports | **Closed** | `report-integrity` |
| R-26 | Silent emission-factor fallback to another territory | **Closed** (unavailable instead) | `report-integrity` |
| R-27 | Portfolio and site figures disagree for a site in another time zone | **Closed** | `report-integrity` |
| R-28 | Vendor outage longer than one window leaves permanent gaps | **Closed** (walk-forward and backfill) | `energy-pilot` |
| R-29 | Mixed-currency revenue understated in Operations | **Closed** | Operations `format.test` |

**New open risks:**

| ID | Risk | L | I | Owner | Mitigation, next step |
|---|---|---|---|---|---|
| R-30 | **Tropos Transition presented or perceived as official government data** | M | H | REAP | Synthetic labels on every page; a not-official statement with reasons; capability off outside demo. Real use only under a data agreement and after ministry approval of the methodology |
| R-31 | **Government data governance:** hosting location, retention and sovereignty not decided | M | H | REAP, partner governments | Decide per country before any real data (docs/67 §2, docs/69 §5). In-country hosting may be required |
| R-32 | **Indicator definitions not yet agreed** with national or regional bodies (CCREEE) | M | M | REAP, institutions | Methodology register at status draft; versioned, so v1 releases are never rewritten |
| R-33 | **Facility facts unconfirmed:** St Andrew coordinates, serials, meter, commissioning date | M | M | REAP | Onboarding checklist lists each item; the site stays planned until confirmed |
| R-34 | **`OpsApp.tsx` size slows safe change** (supersedes R-18) | M | M | Eng | Continue the extractions behind tests (progress doc §6) |

## Phase 6.1 update (3 Dec 2026)

**Closed or mitigated:**

| ID | Risk | Now | Evidence |
|---|---|---|---|
| R-35 | Transition published data alterable, rows insertable into published datasets, workflow bypassable through direct SQL with the app's credentials (reproduced) | **Closed** (migration 0028) | `transition-integrity` |
| R-36 | Cross-jurisdiction rows and cross-agency submissions/visibility (reproduced) | **Closed** | `transition-integrity` §B |
| R-37 | Incomplete national data presented as complete (solar without fossil gave 100 % renewable; missing imports, storage or an island ignored; double counting) | **Closed** | shared `transition` (10 scenarios) |
| R-38 | Generation share included imports; diesel-only emissions labelled power sector | **Closed** (2.0 definitions; 1.0 retired) | shared `transition` |
| R-39 | Transition sign-in fell back to demonstration accounts when the auth mode could not be read; stale responses overwrote newer selections | **Closed** | `state.test.ts`, e2e |
| R-40 | Concurrent publication deadlocked on PostgreSQL | **Closed** (series locked first) | `transition-integrity` concurrency |
| R-41 | Synthetic Energy facilities added to a real portfolio's totals | **Closed** | `report-integrity` §11 |
| R-42 | Unconfirmed payment outcomes invisible to reconciliation | **Mitigated** (listed; matching with a real provider pending) | `ambiguous-outcomes` |
| R-43 | Operations revenue today mixed currencies; refused commands shown as "timeout" | **Closed** | `view-models.test.ts` |
| R-34 | `OpsApp.tsx` size | **Mitigated in part** (sessions and chargers extracted; finance/reconciliation next) | |

**New or changed open risks:**

| ID | Risk | L | I | Owner | Mitigation, next step |
|---|---|---|---|---|---|
| R-44 | **Coverage declarations add submission burden** (every technology per system declared) | M | M | REAP, institutions | Templates and guidance in the app; agree a declaration template with the utility before the pilot |
| R-45 | **Upgraded databases lose indicators** until data is resubmitted with declarations (correct behaviour, but surprising) | L | M | Eng | Documented in the upgrade notes; reseed demo databases |
| R-46 | **Owner path is still privileged**: the database owner can disable triggers. Mitigated by role separation, not eliminated | L | H | REAP (DBA access), Eng | Restrict owner credentials to migrations; audit owner sessions at the provider |

## Phase 6.2 update (3 Dec 2026)

**Closed or mitigated:**

| ID | Risk | Now | Evidence |
|---|---|---|---|
| R-47 | Transition release manifests: input row hashes missing, publication without a manifest, manifests forged afterwards, contents not checked against the database (all reproduced) | **Closed** (migration 0030) | `transition-release` |
| R-48 | Operations revenue waterfall mixed currencies and subtracted VAT-inclusive refunds from ex-VAT revenue | **Closed** | `finance.test.ts` |
| R-42 | Unconfirmed payment outcomes | **Further mitigated**: a case workflow with provider evidence only, four eyes, applied once and an append-only history. Matching against a real provider is still pending | `recon-cases` |
| R-34 | `OpsApp.tsx` size | **Mitigated further**: finance view models extracted (`model/finance.ts`) | |

**New or changed open risks:**

| ID | Risk | L | I | Owner | Mitigation, next step |
|---|---|---|---|---|---|
| R-49 | **No one may reconcile driver top-ups**: wallet top-ups belong to `ten_public`, where no role holds `payments.refund` | H | M | REAP | Decide who reconciles top-ups (a finance role on the public tenant) before any real money flows |
| R-50 | **Uncertainty is only as good as what institutions state**: worst-case bounds can be wide, and absent statements give "not quantified" | M | M | Institutions | Agree uncertainty guidance in the workshop (docs/71 §5) |
| R-51 | **The regional mapping or the public page design is read as an endorsement** | M | H | REAP | Docs/72 states that no body has reviewed it. Do not present it externally without the bodies' review |
| R-52 | **Synthetic method approvals mistaken for real ones** | L | H | Eng | Labelled SYNTHETIC everywhere. The database refuses non-synthetic decisions in a demonstration jurisdiction |
| R-53 | **The sandbox provider lookup is a simulation** | M | H | REAP, Eng | No real settlement resolution until a verified provider API and an authorised integration-test plan exist |
| R-54 | **Moderate advisories in Expo build tooling** (minimatch) | L | L | Eng | Build-time only. No compatible fix as of 3 Dec 2026 (docs/66 §4). Revisit on the next Expo 57 patch |

## Phase 6.3 update (3 Dec 2026)

**Closed or mitigated:**

| ID | Risk | Now | Evidence |
|---|---|---|---|
| R-55 | Operations showed design samples as if they were data when Tropos Core was unreachable (live mode) | **Closed** | `live-state.test.ts`, e2e |
| R-56 | Stale data from the previous organisation after switching (slow or failed loads) | **Closed** | `live-state.test.ts` |
| R-57 | Reconciliation evidence about another transaction, or conflicting evidence, could resolve a case | **Closed** | `recon-cases` |
| R-58 | The OpenAPI contract was not valid YAML; generated documentation drift was never checked in CI | **Closed** | `contract.test.ts`; CI `docs:check` step |
| R-59 | Knowledge spread over 88 documents written phase by phase (onboarding cost, wrong instructions followed) | **Mitigated** | `docs/handbook`; historical banners |
| R-34 | Large frontend modules | **Open, with a plan** | `docs/handbook/11-technical-debt.md` §11.1 |

**Open:**
- R-49 (top-up reconciliation role) is unchanged; see proposal P-1.
- New **R-60:** client display time zone fixed to Grenada (L before a second territory, M after; owner Eng and REAP; proposal P-2).

## Phase 6.4 update (5 Dec 2026)

**Closed or mitigated:**

| ID | Risk | Now | Evidence |
|---|---|---|---|
| R-49 | No permitted role to reconcile wallet top-ups | **Mitigated in code**: role `finance_reconciler` exists and is tested; **nobody holds it** until REAP decides (D-5) | `recon-cases` |
| R-60 | Client time zone fixed to Grenada | **Partly mitigated**: receipt years, Operations periods and Transition deadlines are local. Display formatting per organisation remains (P-2) | `timezones`, `periods` |
| R-61 | A failed request shown as zero or as design samples in Operations | **Closed** | `datasets.test.ts`, e2e |
| R-62 | A late provider capture for a payment recorded as failed was silently ignored | **Closed** (`needs_review`, alert, case event) | `recon-cases`, `payments` |
| R-63 | Transition year with only non-generation annual data labelled "complete year" | **Closed** | `transition-year-basis` |
| R-64 | Flaky browser test hidden by retries | **Mitigated**: CI fails on flaky tests | `playwright.config.ts` |

**New, open:**
- **R-65 · Public repository history.** The repository is public. Early commits contain invented contact details on real domains and two telephone numbers on real exchanges (removed from current files). No credential was found in any commit. Owner: REAP. Options: accept, or rewrite history (D-11). Procedure: `docs/security/history-scan.md`.
- **R-66 · Repository settings unverified.** Private vulnerability reporting, secret scanning, Dependabot alerts and branch protection could not be read from the development session (owner checklist in `docs/security/history-scan.md`). Owner: REAP.
- **R-67 · Remaining UTC dates** in daily provider reconciliation and subscription dates (at most one day near midnight). Owner: Eng with REAP (D-13).

## Phase 6.5 update (5 Dec 2026)

| ID | Risk | Now | Evidence |
|---|---|---|---|
| R-68 | Operations exported design samples as live data (17 screens) | **Closed** | e2e |
| R-69 | Protected data of other roles remained after session expiry | **Closed** | e2e, unit |
| R-70 | Energy showed another site's or account's data during switching; device registered on the wrong site | **Closed** | e2e, unit |
| R-71 | Energy fell back to development sign-in when metadata failed | **Closed** | e2e |
| R-72 | A capture reported after failure had no resolution path; system events attributed to people | **Closed** (exception cases, migration 0035) | `recon-cases` |
| R-73 | Availability KPIs overstated with missing telemetry | **Closed** | `energy-integrity` |
| R-74 | Twelve monthly datasets labelled a complete year despite missing systems | **Closed** | `transition-completeness` |
| R-75 | Secret scanner false "clean" on git failure; merges and unusual file names not scanned | **Closed** | `check-secrets.test.mjs` |
| R-76 | Driver: a dropped connection during token refresh deleted the session | **Closed** | api-client `auth` |
| R-65, R-66 | Public history; repository settings unverified | **Open**, owner (unchanged) | |
| R-77 | Provider assumptions for exception cases (webhook authenticity vs settlement; "not found" lag) not verified with a real provider | **Open**, before payments go live | docs/phase6.5-progress.md §4 |

## Phase 6.7 update (6 Dec 2026)

| ID | Risk | Now | Evidence |
|---|---|---|---|
| R-78 | Public data redistributed beyond its licence (the observations API returned display-only indicators) | **Closed** for the API, CSV and comparisons (per-use flags, RLS, tests) | Core `public-data` |
| R-79 | IEA-derived World Bank energy series used beyond display (API, export, derived figures) | **Open, controlled**: display only until IEA terms are confirmed | permission request #1 |
| R-80 | Raw public-data bundle published in the public repository without rights review | **Controlled**: commit guard refuses every World Bank bundle; approved copy kept machine-local | `check-public-data.ts` |
| R-81 | CARICOM/OECS membership (incl. Martinique, French Guiana) not verified against the official pages | **Open**: disclosed on screen and in data | `territories.ts` |
| R-82 | Public figures read as current or as Tropos activity | **Mitigated**: every figure shows its year, "historical, not current" labels, section banner, no averages | e2e `transition` |
| R-83 | Development sessions cannot reach public-data APIs (network policy) | **Open**: snapshots retrieved in GitHub Actions; ingestion offline | docs/public-data/README.md |
| R-84 | A late, older snapshot supersedes a value a newer snapshot confirmed (Phase 6.7.3 finding A) | **Fixed**: confirmations (0039), newest-confirmed-version rule shared by every adapter | `public-data.test.ts`, `public-data-restore.test.ts` |
| R-85 | Display-only or unconfirmed data reaches browsers or the public repository through a permission fallback (finding B) | **Fixed**: per-use permissions, no fallbacks, fail closed; IEA series reference-only | shared licence tests; Core IEA test |
| R-86 | NASA POWER and Open Charge Map adapters built on unverified assumptions (docs unreachable) | **Open**: marked `verifiedAgainstDocs: false`; units and fields checked strictly; sources AMBER so no real data is stored | docs/public-data/nasa-power.md, open-charge-map.md |
| R-87 | A third-party charging listing treated as a manageable asset or as live availability | **Controlled**: separate table, no FKs, read-only, `controllable:false`, "not live" wording; control routes reject listing ids | `public-data-ocm.test.ts`, e2e |
