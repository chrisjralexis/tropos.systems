> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Tropos by REAP · Phase 5.5 completion report: ecosystem integrity, final polish, internal acceptance and developer handover

- **Date:** 3 December 2026
- **Branch:** `feature/tropos-phase5.5-ecosystem-acceptance`
- **Draft PR:** [#10](https://github.com/chrisjralexis/troposEVapp/pull/10), against Phase 5.4 (#9).
- **Merges:** nothing merged. `main` untouched; no force-push.
- **External systems:** no paid infrastructure, live payment, real charger or equipment connection was used.

## 1 · Executive summary

Phase 5.5 started with priority zero: **reproduce, then fix**, concurrency and money defects on real PostgreSQL with two independent API instances.

**Reproduced and fixed:**
- one idempotency key credited a wallet six times;
- one driver held two active sessions;
- a charger was asked to start before its session was reserved;
- concurrent stops and polls were unguarded;
- CSMS frames for one charger could be processed in parallel across instances (**R-01, now closed**).

**Database guarantees added:** one payment per session, one charge debit, one top-up credit.

**Security and privacy defects found and fixed:**
- personal vehicles were readable by other drivers at the database level;
- drivers could not read their own payment status.

**Financial and energy figures:**
- figures now use **local calendar periods** (site or territory time zone), not UTC days;
- the Driver's spend is a server-side summary per currency, never combined, personal separate from fleet;
- energy data records **provenance per channel**.

**Cross-platform workflow tests:** seven, from session to Operations, receipt to ledger, alarm to technician, fleet assignment and access changes.

**Driver polish:**
- favourites saved to the account;
- notifications open their receipt;
- history paging;
- honest idle-fee labelling.

**Internal acceptance:**
- every suite passes on PostgreSQL;
- the Phase 5.4 → 5.5 upgrade, the backup and restore drill, production- and staging-profile start-up, the clean install and the demo all pass;
- CI builds and smoke-tests the Docker image.

**Regression found by the acceptance load test and fixed:** time-zone formatters rebuilt on every call.

**Developer handover:**
- one authoritative index;
- a readiness matrix with evidence;
- a risk register;
- a verified merge sequence for PRs #1–#10;
- a Phase 6 roadmap with costed stages.

**Readiness** (§12, scored by a defined method):
- **internal acceptance is met**;
- **an Energy pilot, a closed beta and commercial production are not**: each has blocking criteria that only REAP-provisioned services, external testers or owner decisions can satisfy.

## 2 · Starting state (Phase 5.4 head `e3576ae`)

- **Tests:** Core 329 (PGlite and PostgreSQL), Driver 41, shared 23, client 4, Playwright 75.
- **Known open risk:** R-01, release-blocking for multi-instance charging.
- **Documented limitations:**
  - UTC-day reporting periods;
  - row-level (not per-metric) provenance;
  - favourites in memory only;
  - notifications without navigation;
  - the Driver's monthly spend summed across currencies from the first 50 sessions;
  - no load test since Phase 3;
  - the merge-sequence document stopped at PR #3.

## 3 · Final state

| Measure | Phase 5.4 | Phase 5.5 |
|---|---|---|
| Core API tests (PostgreSQL 16, RLS, non-superuser) | 329 | **366** |
| Driver unit · shared · client | 41 · 23 · 4 | **45 · 28 · 4** |
| Playwright | 75 | **77** |
| Migrations | 0001–0020 | **0001–0025** (all additive) |
| Open release-blocking risks | R-01 | none in engineering. External blockers are listed in docs/64 |
| Multi-instance charging integrity | Not resolved | **Resolved on one database** (tested) |

## 4 · Improvements per platform

### Core API

- **Idempotency:** claim first, safe across instances. An abandoned attempt is never re-executed blindly.
- **Charging sessions:**
  - reserve then dispatch;
  - stop claimed once;
  - engine reads under a row lock;
  - unconfirmed starts failed after 2 minutes, not retried;
  - CSMS advisory lock per charger.
- **New endpoints:**
  - `GET /v1/me/spending` (per currency, local period, personal vs fleet, captured, unpaid, refunded);
  - session cursor paging;
  - `GET/POST /v1/me/favourites`;
  - the technician queue (`assignedTo=me`).
- **Local periods** in energy, energy services, imports, fleet, reports, accounting, assets and planning.
- **Data integrity checks:**
  - a work order's alarm must belong to its asset;
  - a dispute decision is claimed once;
  - the refund notification uses the payment currency.

### Tropos Driver

- Monthly and per-vehicle spend from the server: main currency first, others separate, unpaid and fleet notes, "—" when unavailable.
- "Show earlier sessions".
- Favourites saved to the account, with a Map filter.
- Notifications open the receipt or the live session.
- "Last charged" counted in local days.
- Idle fee shown as "not billed in the beta".

### Tropos Operations

- Dispute decisions safe under concurrency.
- The Experience Centre gained three **ecosystem journeys**, so all nine requested demonstrations have a path through the real apps (docs/demo-guide.md).

### Tropos Energy

- Reports in the site's time zone, and every response states its period and zone.
- Per-channel provenance, including CSV merges beside vendor data and connector overlays.
- Stale-data time and chart labels in local time.
- Technician work queue.

### Shared

- DST-safe local-period helpers with cached formatters. The CSV importer now uses them instead of a private copy.

## 5 · Security and integrity findings

Method: reproduce on PostgreSQL with RLS as a non-superuser and two API instances. Details are in docs/phase5.5-progress.md §1–2.

| # | Severity | Finding | Status | Evidence |
|---|---|---|---|---|
| S-1 | High | Idempotency check-then-act: duplicate wallet credits under concurrent retries | Fixed (claim first + 0021) | `concurrency` |
| S-2 | High | No database rule for one active session per driver; dispatch before reservation | Fixed | `concurrency` |
| S-3 | High | CSMS serialisation in-process only (R-01) | Fixed (advisory lock per charger) | `csms-multi-instance` |
| S-4 | High | Personal vehicles readable by other drivers through RLS (the API filtered; the database did not) | Fixed (0022) | `security-audit`; fails without the fix |
| S-5 | High | Drivers could not read their own payment records (status and receipt missing) | Fixed (0023, read-only, own rows) | `spending` |
| S-6 | Medium | Work order could link, then clear, an alarm from another asset | Fixed | `cross-platform` |
| S-7 | Low (defensive) | Concurrent dispute decisions not claimed (not reproduced) | Fixed | `concurrency` |
| — | — | Other access checks (isolation, technician scope, deactivation, error leakage, fleet-assignment end) | No weakness found | `security-audit` (8) |

**This is internal testing by the same team that wrote the code.** An independent penetration test has not been done and remains required before a closed beta (R-10).

## 6 · Defects found and resolved (non-security)

| Defect | Fix |
|---|---|
| Driver monthly spend summed currencies, used only the first 50 sessions, and counted unpaid as spent | Server summary |
| Reports used UTC days: Grenada evenings fell on the next day or month | Local periods |
| Row-level provenance mislabelled imported consumption beside vendor generation | Per-channel provenance |
| Refund notification hard-coded "EC$" | Payment currency |
| "Last charged yesterday" counted 24-hour blocks | Local days |
| Energy stale-data time labelled UTC next to local times | Local time |
| ClamAV described as "not needed yet" in the hosting plan, but production refuses to start without it | Document corrected |
| ~13 % throughput regression from per-call `Intl` formatters (found by the acceptance load test) | Cached per zone |

## 7 · Remaining technical debt

The full list, with handling, is in [63-feature-readiness.md](63-feature-readiness.md) §Debt.

- Large front-end modules (`OpsApp.tsx`, `AppState.tsx`).
- About 6 % throughput cost of per-channel provenance lookups.
- Fleet departure times in Grenada time.
- Idle fees not billed.
- No device location, push or licensed maps.
- Replit path unverified.

## 8 · Before and after

| Area | Before | After |
|---|---|---|
| Six concurrent retries of one top-up | Credited 6 times | Credited once; the others get 409 or the stored response |
| Driver starting twice (two instances) | Two active sessions | One; the second gets 409 `active_session` |
| CSMS frames on two instances | Inconsistent outcomes | Serialised per charger; billed once |
| Driver's November spend with XCD and BBD sessions | One mixed number from 50 sessions | "EC$ … + Bds$ …", all sessions, local month, unpaid and fleet noted |
| Evening charge at 22:30 on 31 Oct (Grenada) | Counted in November | Counted in October |
| Imported consumption beside vendor generation | One row-level source | Each channel with its own source |
| Favourites | Lost on restart | Saved to the account, private under RLS |
| Merge guidance | PRs #1–#3 only | PRs #1–#10, verified linear stack |

Screenshots: `docs/screenshots/phase5.5/`.

## 9 · Verified tests

All runs were on 3 December 2026 in the development sandbox, with synthetic data. Details are in docs/phase5.5-progress.md §8.

| Check | Result |
|---|---|
| `npm run check` | Pass. Core 364 + 2 PostgreSQL-only, Driver 45, shared 28, client 4 |
| Core on PostgreSQL 16 (RLS, two instances) | **366/366** |
| Playwright | **77/77** |
| Upgrade Phase 5.4 → 5.5 with data | Pass |
| Backup and restore drill (database and files) | Pass |
| Production-profile start-up · staging smoke (mock IdP) | Pass · pass |
| Demo smoke · native configuration | Pass · pass |
| Clean install (fresh clone, `npm ci`, check) | Pass |
| Dependency audit (high and critical) | Pass (3 moderate) |
| Load: one process, 25 clients, 30 s | 338 req/s, 0 errors (Phase 5.4 code on the same machine: 358 req/s). Not a capacity claim |
| CI (4 jobs, including the Docker image build and container smoke) | Green on `bcfad8a`. The final head's run is recorded on PR #10 |

**Not executed:**
- a local Docker build (no daemon in the sandbox; CI is the evidence);
- real devices, real IdP, hosting, CSMS, chargers, payment provider or vendor portals;
- an independent penetration test;
- load on target infrastructure.

## 10 · Readiness scoring methodology

Readiness is not a percentage of features built. For each stage of use:

1. **Criteria.** A fixed list of criteria is defined before scoring, from docs/60 and docs/17. The lists are below.
2. **Scoring.** Each criterion is scored **Met = 1**, **Partly met = 0.5** or **Not met = 0**, and only on evidence (a passing test, an executed procedure or a signed decision).
3. **Blocking criteria.** Each criterion is marked **blocking (B)** or not.
4. **Verdict.** A stage is **Ready** only if every blocking criterion is Met. The score shows distance to go; it never overrides a blocking criterion.

| Stage | Criteria met / total (score) | Blocking criteria not met | Verdict |
|---|---|---|---|
| Internal acceptance (handover, sandbox, demos) | 10 / 10 (100 %) | 0 | **Ready** |
| Energy-only pilot | 3 / 9 (33 %) | 4 | Not ready |
| Closed beta (Driver, charging, payments) | 3.5 / 14 (25 %) | 9 | Not ready |
| Commercial production | 1 / 8 (13 %) | 6 | Not ready |

### Internal acceptance

All criteria Met:
1. Core suites pass on PostgreSQL (B).
2. Browser suites pass (B).
3. Upgrade migration tested (B).
4. Backup and restore drill (B).
5. Production and staging guards (B).
6. Docker image and container smoke in CI (B).
7. Nine demonstrations reachable (B).
8. Handover documentation (B).
9. Reproduced P0 defects fixed (B).
10. Clean install.

### Energy-only pilot

Met:
1. `energy_production` starts with its guards.
2. Energy data integrity: provenance, missing never zero, local periods.
3. Audited imports and corrections.

Not met:
4. Hosting provisioned, with a provider restore drill (B).
5. IdP with MFA (B).
6. Privacy notice and client data agreements (B).
7. Alerting provisioned (B).
8. Huawei verified (CSV path available).
9. ClamAV and object storage exercised for real.

### Closed beta

Met:
1. Multi-instance transaction integrity (B).
2. Tenant isolation and privacy tests (B).
3. Beta package and support playbook.

Partly met:
4. Backup and restore: local and CI only, not on the provider.

Not met:
5. Staging on REAP accounts (B).
6. Real IdP (B).
7. Independent penetration test (B).
8. Device-tested native builds (B).
9. CSMS hardware-in-the-loop (B).
10. Payment provider sandbox (B).
11. Counsel-reviewed terms and notice (B).
12. Tax-invoice format (B).
13. Alerting provisioned (B).
14. Load on target infrastructure.

### Commercial production

Met:
1. Transaction integrity across instances.

Not met:
2. Closed beta completed (B).
3. Integration register approvals for CSMS and payments (B).
4. Written authorisation for live payments and charging (B).
5. Tax invoices (B).
6. Penetration-test retest (B).
7. Legal terms (B).
8. Measured production capacity.

**Conclusion:** no closed-beta or production readiness is declared.

## 11 · Decisions needed from REAP

1. **Merge:** Option A (merge #10 into `main` with a merge commit) or Option B (phase by phase). See docs/18.
2. **Stage A go-ahead:** hosting provider and region, IdP, account ownership, and 1–3 pilot clients with data agreements.
3. **Counsel:** privacy notice, retention periods and client data agreements (Stage A); consumer terms (Stage C).
4. **Accountant:** tax-invoice format and numbering; until approved, receipts remain "sandbox".
5. **Stage B:** charger hardware and site for the hardware-in-the-loop test; CSMS build or buy.
6. **Stage C:** payment provider and merchant account; tariff, idle-fee and refund policies; penetration-test vendor.
7. **Methodology:** confirm the emission factor and the savings method before any external reporting.
8. **Senior review:** independent senior engineering review of the stack before production (R-21).

## 12 · Effort estimate and next phase

See [65-phase6-roadmap.md](65-phase6-roadmap.md) for the work packages, assumptions and entry and exit criteria.

| Stage | Hours | USD | XCD |
|---|---|---|---|
| A · Energy pilot | 176–372 | 8.6k–30.0k | 23.3k–80.9k |
| B · Operations pilot (incl. charger HIL in staging) | 320–640 | 21.6k–68.8k | 58.3k–185.8k |
| C · Integrated charging and Driver closed beta | 480–840 | 21.6k–63.0k | 58.3k–170.1k |
| **Total** | **976–1,852** | **51.8k–161.8k** | **140.0k–436.8k** |

**Rates:** general US$45–75/h; specialist US$90–140/h; ±40 %.

**Excluded:**
- penetration test (US$8k–20k);
- legal (US$8k–20k);
- accessibility and PCI (US$5k–13k);
- hardware (US$3k–15k);
- cloud: US$60–185/month for the pilot.

**Recommended next phase:** Stage A, the Energy pilot. It is the stage whose engineering is ready and whose blockers are all provisioning and owner decisions. Stage B's charger test can be prepared in parallel.

## 13 · Updated risk register

See [64-risk-register.md](64-risk-register.md).

**Closed or mitigated in this phase:**
- R-01 (multi-instance CSMS);
- R-02 to R-07 (duplicate money, double sessions, vehicle privacy, payer read, UTC periods, mixed currencies);
- R-08 (throughput, mitigated).

**Open and highest:**
- R-10, penetration test;
- R-11, real charger;
- R-12, payment provider;
- R-13, provisioning;
- R-14, devices;
- R-21, key-person dependency.

## 14 · Commits, branch, PR and CI

| Commit | Workstream |
|---|---|
| `8780f4e` | (1/10) Charging and transaction integrity |
| `121dd8f` | (2/10) Security and access audit |
| `d519ee7` | (3/10) Spending summaries and local periods |
| `7a91413` | (4–5/10) Energy provenance and workflows; cross-platform tests |
| `8d4460f` | (6/10) UX polish |
| `e23e63c` | (7/10) Experience Centre and demonstrations |
| `bcfad8a` | (8/10) Acceptance run; throughput fix |
| `d2a0761` | (9/10) Handover, readiness, risks, merge sequence, roadmap |
| this report | (10/10) Completion report |

- **Branch:** `feature/tropos-phase5.5-ecosystem-acceptance`, draft PR #10 against `feature/tropos-phase5.4-driver-experience`.
- **Final head and CI:** recorded on PR #10. CI on `bcfad8a` passed in all four jobs (checks; API on PostgreSQL with backup drill, profile and staging smoke; Docker image and container smoke; browser e2e).

**Running it:**

```
git checkout feature/tropos-phase5.5-ecosystem-acceptance
npm install
npm run demo        # then open http://localhost:3000/start.html
```
