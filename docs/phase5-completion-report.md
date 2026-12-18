> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Tropos by REAP · Phase 5 completion report: pilot deployment and commercial readiness

- **Branch:** `feature/tropos-phase5-pilot-commercial-readiness`
- **Started from:** Phase 4 head `6ab5aa7`
- **Draft pull request:** targets `feature/tropos-phase4-production-engineering`
- **Date:** 2 December 2026

**What this report is not:**
- The internal review in §12 is not an independent penetration test.
- No infrastructure has been provisioned, no live equipment or payment provider has been connected,
  and nothing has been submitted to an app store.
- No manual or device test has been performed. All test evidence below is automated.

---

## 1 · Executive summary

Phase 5 makes an **energy-only production pilot possible in code**. Before this phase, production
could not start unless every subsystem was configured (finding P5-01). Production now starts with
energy monitoring, reporting and platform administration only. Charging, payments, wallets,
telematics and fleet are switched off and refuse requests with `503 capability_disabled`. They never
fall back to simulation. This is verified on the real production bundle in CI.

Around that pilot path, this phase delivered:

**Operations and data protection**
- Backup and restore of database and uploaded files, verified in CI.
- Proposed RPO/RTO targets, alert thresholds and an incident procedure.

**Integrity and integration control**
- Financial-integrity fixes.
- Explicit, race-free licence entitlements.
- An integration verification register that blocks unverified integrations from production.
- Charger command timeouts with no automatic retry.

**Product work**
- Validated CSV energy import and export with provenance.
- Customer acknowledgement of maintenance and of reports.
- Operations screens for subscriptions and charger-transaction review.
- Driver maps without third-party CDNs or invented routes, and an honest offline charger list.
- Currency derived from data and territory, keyset pagination, an SBOM and licence inventory, and
  generated handover reference documents.

**Test results**
- 339 unit and API tests pass: 291 Core API, 23 shared, 4 API client, 21 Driver.
- 38 browser (end-to-end) tests pass.
- The Phase 5 API tests (69) also pass on PostgreSQL 16.
- All 15 minimum workflows have automated evidence (§14).

**What blocks the energy pilot is REAP action, not engineering:**
- hosting and a managed identity provider in REAP's name;
- an approved privacy notice and client data agreements;
- a restore drill on the chosen provider.

**Live Huawei data** additionally needs a northbound account, the interface reference and the two-week
parallel run. That run has **not** been performed.

Charging, payments and commercial production remain **not met**. They depend on a charger
hardware-in-the-loop test, a payment-provider sandbox, accountant-approved tax rules, an independent
penetration test and device testing.

## 2 · Initial repository assessment

- **Baseline:** Phase 4 head `6ab5aa7`, CI green. 285 automated tests passed locally before any change.
- **Source audit approach:** read the startup guards, configuration, money paths, Driver data and map layer, integration
  enablement, list endpoints and logging. Results are recorded as P5-01…P5-11 in docs/41.
- **Main observations:**
  - The production startup could not run a partial product.
  - Some wallet and statement code still assumed EC$.
  - The Driver loaded map code from a public CDN and used a public routing demo server.
  - Two list endpoints were unbounded.
  - Integrations could be enabled regardless of verification.
  - Beta documentation could be read as if its manual tests had been run.

## 3 · Critical defects identified

| ID | Defect | Severity |
|---|---|---|
| P5-01 | Production would not start without all subsystems: an energy-only deployment was impossible | High |
| P5-02 | CSMS ingest token visible in logged URL paths | Medium |
| P5-03 | Driver web refresh token in `sessionStorage` | Medium |
| P5-04 | Hard-coded wallet floor; cross-currency wallet charging possible; unpaid completed sessions unnoticed | Medium |
| P5-05 | "No subscription or no limit" treated as unlimited; licence check could race | Medium |
| P5-06 | Charger commands could stay pending forever | Medium |
| P5-07 | Driver map from unpkg, public OSRM and Esri tiles; invented drive time when routing failed | Medium |
| P5-08 | Driver showed bundled demo availability as current when live data failed | Medium |
| P5-09 | Unverified integrations could be enabled in production | Medium |
| A-17 | Currency literals in wallet, top-ups and statements | Medium |
| A-18 | Unbounded device and document lists | Low |
| P5-10 | Sandbox card capture inside the database transaction | Low |

## 4 · Defects resolved

Each row below is resolved with an automated regression test. Details and test names are in docs/41.

| ID | Fix |
|---|---|
| P5-01 | Capability model and deployment profiles (docs/52), checked by `profile-smoke.mjs` in CI |
| P5-02 | Redaction tests |
| P5-03 | Driver web tokens held in memory only |
| P5-04 | `financial-integrity.test.ts`, which also runs on PostgreSQL 16 |
| P5-05 | `saas.test.ts`, with concurrency tested on PostgreSQL 16 |
| P5-06 | Command timeouts (`csms.test.ts`) |
| P5-07 | Bundled and configurable map providers (`mapProviders.test.ts`, no-CDN guard) |
| P5-08 | Offline list that shows its age and marks every status unknown (unit test and e2e) |
| P5-09 | Production gate on the integration register (`integrations.test.ts`) |
| A-17 | Fixed in the Core API (`regional-money.test.ts`) |
| A-18 | Fixed for devices and documents (`pagination.test.ts`) |

**Still open:**
- **P5-10:** move card capture out of the transaction when the provider is integrated (about 4 h). Live payments stay disabled until then.
- **A-17 remainder:** EC$ wording in the app copy.
- **A-25:** colour contrast, which needs design sign-off.

## 5 · Features implemented (Phase 5 commits)

| Commit | Workstream |
|---|---|
| `89cf41e` | P0: capabilities, deployment profiles, production can start (energy-only) |
| `c3aa3f4` | P0: financial integrity, pool/timeouts, migration lock, graceful shutdown, file backup and restore drill |
| `b8b9a6a` | Cross-organisation isolation matrix; SBOM and licence inventory |
| `a9b1801` | Validated CSV energy import and provenance-preserving export |
| `a786e7f` | Explicit, atomic entitlements with grace period |
| `8cc2dd0` | Command timeouts; integration register and production gate; Subscriptions and Charger-transactions screens |
| `6d77a55` | Driver maps without third-party CDNs; honest routing; offline charger list |
| `a81bb73` | Customer acknowledgement of maintenance and reports |
| `d8e9c99` | Currency from data and territory (A-17) |
| `ba36c1c` | Keyset pagination |
| `2553655`, `8ef9beb` | Handover documentation, generated reference, beta phases, audit, matrices |

Migrations added: 0016 (territory finance), 0017 (entitlements) and 0018 (customer acknowledgement).
Applied migrations are never edited, and their checksums are enforced.

## 6 · Operations status

**New screens:**
- **Subscriptions** (create or change; licensed quantities as a number or "unlimited"; activate or mark past due).
- **Charger transactions** (review and resolve unmatched CSMS transactions with a note).
- **Integration verification register**, inside Integrations & jobs.

**Capability-aware navigation:** roles for disabled capabilities are hidden.

Existing screens (reconciliation, approvals, territories, incidents) are unchanged in design.

The Claude Design visuals and navigation are preserved. Contrast (A-25) awaits design sign-off.

## 7 · Energy status

**Built and tested:**
- CSV import and export, with rules that never overwrite measured data and never present hourly data as 15-minute data (docs/53).
- The maintenance workflow from alarm to work order to customer acknowledgement.
- Report acknowledgement bound to a SHA-256 of the report content.
- Huawei facility preparation (docs/56):
  - specifications to confirm (223.2 kWp DC, 200 kW AC, 4 × SUN2000-50KTL-M3, SmartLogger3000A);
  - a read-only, outbound-only edge-gateway design;
  - the ±2 % two-week parallel-validation procedure with acceptance criteria.

**Not done:**
- Huawei verification and the parallel run.
- The SmartLogger gateway (no register map without Huawei's Modbus definitions).

No equipment control exists.

## 8 · Driver status

**Built:**
- Leaflet bundled from pinned packages, and checked in CI.
- Tile and routing providers configurable, `https` only (docs/55).
- No route means no drive time and no arrival charge; the straight-line distance is labelled as such.
- Lists show straight-line distance.
- The offline charger list shows its age and every status as unknown, and nothing financial or command-related is replayed.
- Charging is refused in the app when the capability is off, and the server enforces it regardless.

**Not done:**
- Physical-device testing.
- EAS store builds (no Expo account).
- Provider contracts for tiles and routing.

## 9 · Core API status

**Changes in this phase:**
- capability middleware and `GET /v1/capabilities`;
- profiles enforced at startup;
- pool and statement timeouts;
- an advisory-locked migration;
- draining `/readyz`;
- redaction;
- entitlement decisions under advisory locks;
- command timeouts;
- the register gate;
- acknowledgement endpoints;
- currency derivation;
- keyset pagination.

**API contract:** every new endpoint is in `docs/api/openapi.yaml` (the contract test enforces this) and
has a cross-tenant negative test.

**Privileged paths:** two new privileged database paths were reviewed and recorded in
`docs/security/privileged-paths.json`.

## 10 · Commercial readiness

**Built:**
- Subscriptions, bundles and trials, with explicit licensed quantities.
- Entitlement enforcement in production and report-only elsewhere.
- A 14-day grace period after a missed payment (REAP to approve).
- No price is held in code, no automatic billing runs, and non-payment only stops *new* licensed
  units. Existing operations, safety functions and historical records are never suspended
  automatically (docs/49).
- Configurable VAT and invoice structures per territory, without invented Caribbean tax rules.
  Tax invoices await REAP's accountant.
- Live payment processing remains disabled.

## 11 · Integration verification matrix

From docs/57 §3, generated from `packages/shared/src/integration-register.ts`.

| Integration | Level | Production |
|---|---|---|
| CSV import (Tropos-owned) | Approved for production | Allowed |
| Huawei FusionSolar northbound | Synthetic contract tested | Blocked |
| Huawei SmartLogger (Modbus, edge) | Planned | Blocked |
| SolarEdge Monitoring | Official specification reviewed | Blocked |
| Victron VRM, SunSpec Modbus, Fronius | Synthetic contract tested | Blocked |
| Deye / Sunsynk | Planned | Blocked |
| CitrineOS CSMS | Official specification reviewed (source) | Blocked |
| WiPay, PowerTranz | Planned | Blocked |
| Telematics provider | Planned | Blocked |
| Managed OIDC | Synthetic contract tested (mock IdP) | Requires REAP's IdP |

## 12 · Security assessment and remaining risks

**Scope of the review.** Internal code review only: findings P5-01…P5-11 in docs/41. Phase 5 tests
cover:
- the cross-organisation isolation matrix (10 tests, PGlite and PostgreSQL 16);
- the privileged-path guard;
- secret scanning of tracked files;
- redaction;
- the SBOM and licence check (528 packages, 0 flagged; not legal advice).

**Remaining risks:**
- **No independent penetration test yet.** It is required before closed beta.
- Managed IdP and MFA are not configured on a real tenant.
- 160+ privileged database paths rely on reviewed code checks: inventoried and guarded, but not RLS-enforced.
- P5-10: card capture inside the transaction.
- The upload scanner (ClamAV) must be deployed wherever customer uploads are allowed.
- Demo dev-login tokens in `sessionStorage`. Demo only; production refuses demo mode.
- Map and routing providers not yet contracted, so the Driver shows no basemap in production builds until they are configured.

## 13 · Infrastructure and deployment readiness

**Built and tested:**
- Container image and smoke test in CI.
- Compose staging topology.
- Energy-only profile smoke test.
- Backup and restore drill of database plus files, verified in CI on PostgreSQL 16.
- Graceful shutdown, pool limits and advisory-locked migrations.

**Proposed:**
- Hosting architecture: docs/59.
- RPO/RTO, schedules, alert thresholds and incident procedure: docs/58.
- Environment template: `deploy/energy-production.env.example`.

**Not done:** provisioning. Nothing exists on REAP accounts.

## 14 · Actual testing results

**Automated results (this branch, local run, 2 Dec 2026):**

| Suite | Result |
|---|---|
| Core API (PGlite) | **291 passed** (39 files) |
| Shared package | 23 passed |
| API client | 4 passed |
| Driver unit | 21 passed |
| Browser e2e (Playwright: Operations, Energy, Driver demo and live builds) | **38 passed** |
| Phase 5 API files on PostgreSQL 16 | 69 passed: acknowledgement 4, pagination 3, regional-money 4, financial-integrity 3, isolation-matrix 10, energy-import 8, saas 9, csms 12, capabilities 7, integrations 9 |
| Checks in `npm run check` | Secret scan, Leaflet bundle freshness, generated-reference freshness, typecheck |
| CI-only jobs | Profile smoke, backup drill, container smoke, SBOM and licence check. See the PR checks for the final head |

**15 minimum workflows.** All evidence is automated; none of it is manual.

| # | Workflow | Evidence |
|---|---|---|
| 1 | Admin creates an organisation | e2e "platform admin onboards an organisation"; `onboarding.test.ts` |
| 2 | Admin invites a user | e2e "organisation admin invites a driver"; `onboarding.test.ts` (first admin accepts) |
| 3 | Customer sees only their own sites | e2e "technician only sees the granted site"; `isolation-matrix.test.ts` |
| 4 | Technician registers equipment and completes a work order | e2e "asset manager registers equipment, runs a work order to closure"; `workflows.test.ts` W8 (assigned technician closes with findings). By design, equipment is registered by the asset manager: technicians have no `energy.write` |
| 5 | Imported energy data appears in a client report | `energy-import.test.ts` "import writes; reports and performance use it" |
| 6 | Alarm leads to a maintenance workflow | `workflows.test.ts` W8; e2e "workflow 6" (customer confirms) |
| 7 | Driver completes a synthetic charging session | e2e "live build charges through the Core API"; `workflows.test.ts` W1 |
| 8 | Payment callbacks are reconciled | `payments.test.ts`; `workflows.test.ts` W1; e2e "operator reconciles a settlement day" |
| 9 | Unmatched CSMS transaction resolved | e2e "workflow 9"; `csms.test.ts` |
| 10 | Subscription created and usage monitored | e2e "workflow 10"; `saas.test.ts` |
| 11 | Territory configuration affects reports | `regional-money.test.ts` "workflow 11"; `regional.test.ts` |
| 12 | Disabled capability rejects operations | `capabilities.test.ts`; `profile-smoke.mjs` |
| 13 | Energy-only production starts | `profile-smoke.mjs` (real bundle, CI) |
| 14 | Backup and restore verified | `backup-drill.mjs` (CI, PostgreSQL 16, database and files) |
| 15 | Cross-organisation isolation | `isolation-matrix.test.ts` (PGlite and PostgreSQL 16) |

**Not performed:**
- Manual testing of any kind.
- Testing on physical devices.
- Accessibility testing with assistive technology.
- Load testing on real infrastructure.
- The Huawei parallel run.
- A charger hardware-in-the-loop test.
- A payment-provider sandbox test.

The beta docs (27, 28, 51) now say so explicitly.

## 15 · Native app readiness

**Ready:**
- The Expo SDK 57 configuration passes `verify-native-config.mjs`.
- Secure token storage on device, and memory-only storage on the web.
- The camera QR flow, with a manual code fallback.
- Bundled map code.

**Not done:**
- EAS builds (no Expo account).
- Device testing.
- Store listings.
- Map and routing provider contracts.

Nothing has been submitted to Google Play or the App Store.

## 16 · Engineering still outstanding

1. Map EC$ wording in the app copy to the territory currency (A-17 remainder, about 6 h).
2. Move card capture outside the transaction, together with the provider integration (P5-10).
3. Contrast fix once design approves (A-25, about 1 h).
4. SmartLogger edge gateway (40–60 h, once the Modbus definitions are available).
5. Huawei profile verification and parallel run (16–32 h, once the account is available).
6. CitrineOS staging and HIL test.
7. Payment provider adapter.
8. Telematics provider.
9. Keyset pagination on the remaining lists when volumes require it.
10. Further reports (charger downtime and utilisation trends, commercial summaries). Utilisation, host, fleet, emissions and energy reports exist.
11. EAS builds and device fixes.
12. Closed-beta support.

## 17 · External actions required from REAP

1. **Hosting for the energy pilot:** open a managed PaaS and PostgreSQL with point-in-time recovery, object storage and a secret manager in REAP's name (docs/59).
2. **Managed IdP tenant:** with staff MFA.
3. **Privacy notice and client data agreements:** approve the privacy notice and agree data terms with each pilot energy client.
4. **Recovery objectives:** approve the RPO/RTO, alert thresholds and incident contacts (docs/58).
5. **Huawei:** obtain the northbound account, API host and interface reference version, and confirm the facility data in docs/56 §1. Optionally obtain the SmartLogger Modbus definitions and on-site gateway approval.
6. **Map and routing providers:** choose and contract tile and routing providers (docs/55).
7. **Design sign-off:** approve the A-25 contrast change.
8. **Commercial decisions:**
   - the entitlement grace period;
   - whether to enforce vehicles, assets and users;
   - the host-report suppression threshold.
9. **Accountant:** VAT treatment, tax-invoice rules and account codes.
10. **Charging:** set up a CitrineOS staging instance and authorise a test charger and HIL plan.
11. **Payments:** obtain the payment-provider documentation and a sandbox merchant account.
12. **External reviews:** commission an independent penetration test, a legal review and an accessibility audit.
13. **Native apps:** open an Expo/EAS account and Apple and Google developer accounts, for internal testing tracks only.

## 18 · Revised remaining development hours

**Assumptions:**
- 1 person-week (pw) = 40 h.
- Uncertainty is ±40 %.
- Phase 5 engineering completed is estimated at roughly 8–12 pw equivalent. That is an estimate of effort, not expenditure.

| Work package | Hours | Rate class |
|---|---|---|
| Pilot and staging bring-up on REAP accounts (IdP, database, storage, secrets, alerts, CI deploy, provider restore drill); the runbook is done | 60–140 | General |
| Driver native: EAS builds, device QA, internal store tracks | 120–200 | General |
| Remaining fixes: EC$ app copy, contrast, capture outside the transaction | 12–20 | General |
| Closed-beta support and fixes (8–12 weeks) | 240–400 | General |
| CitrineOS staging and first physical charger (HIL) | 160–320 | Specialist |
| First payment provider: adapter, sandbox, certification | 80–160 | General |
| Huawei verification and parallel run; SmartLogger gateway; SolarEdge verification | 120–240 | Specialist |
| Telematics VIN study and first provider | 120–200 | General |
| **Total** | **912–1,680 h (≈ 23–42 pw)** | |

This is down from 24.5–45 pw after Phase 4.

**Energy-only pilot path:**
- bring-up (60–140 h) + remaining fixes (12–20 h) + Huawei verification (16–32 h) = **88–192 h**;
- the SmartLogger gateway is optional (+40–60 h).

## 19 · Revised cost ranges (USD and XCD)

**Assumptions:**
- General engineering US$45–75/h; integration specialist US$90–140/h.
- XCD at the ECCB peg of 2.70 per US$.
- These are indicative ranges, not quotes, and not audited savings.
- Cloud prices come from docs/43 (official pages checked 30 Nov 2026).

| Item | USD | XCD |
|---|---|---|
| Pilot and staging bring-up | 2.7k–10.5k | 7.3k–28.4k |
| Driver native | 5.4k–15k | 14.6k–40.5k |
| Remaining fixes | 0.5k–1.5k | 1.5k–4.1k |
| Closed-beta support | 10.8k–30k | 29.2k–81k |
| CitrineOS and HIL (specialist) | 14.4k–44.8k | 38.9k–121k |
| Payment provider | 3.6k–12k | 9.7k–32.4k |
| Huawei, gateway and vendors (specialist) | 10.8k–33.6k | 29.2k–90.7k |
| Telematics | 5.4k–15k | 14.6k–40.5k |
| **Engineering subtotal** | **53.6k–162.4k** | **144.7k–438.5k** |
| Energy-only pilot path only (72–160 h general + 16–32 h specialist) | ≈ 4.7k–16.5k | ≈ 12.7k–44.6k |
| Hardware (test charger access, simulator, edge gateway): to quote | 3k–15k | 8.1k–40.5k |
| Independent penetration test | 8k–20k | 21.6k–54k |
| Legal and privacy (DPA, terms, notice, tax-invoice rules) | 8k–20k | 21.6k–54k |
| Accessibility audit and PCI SAQ-A consultation | 5k–13k | 13.5k–35.1k |
| Cloud, energy-only pilot / closed beta (monthly) | 60–185 / month | 162–500 / month |
| Cloud, small production (monthly) | 180–460 / month | 486–1,242 / month |
| Maintenance after launch (monthly) | 1k–3k / month | 2.7k–8.1k / month |

**Not included:**
- payment and app-store fees;
- vendor API and telematics fees;
- CSMS hosting;
- SMS and domains;
- REAP staff time, including about 4 h for the Huawei daily comparisons.

## 20 · Recommended pilot and launch sequence, and readiness gates

### Readiness gates

| Gate | Status | Evidence |
|---|---|---|
| Local development | **Met** | `npm run dev`/`check`; 339 unit and API tests and 38 e2e pass; fictional data only |
| Internal sandbox | **Met** | `demo` and `sandbox` profiles; profile and staging smoke tests in CI; synthetic accounts (docs/51 §1) |
| Private staging | **Partially met** | Compose staging topology, container and staging smoke in CI (mock IdP), backup drill in CI. **Not provisioned** on REAP accounts; no real IdP |
| Energy-only pilot | **Partially met** | Engineering ready: `energy_production` starts (CI), CSV import, provenance, acknowledgement, backups and runbook. Missing (REAP): hosting, IdP and MFA, privacy notice, client data agreements, provider restore drill. Live Huawei data additionally needs the docs/56 run, which has not been performed |
| Closed beta | **Not met** | Needs an independent penetration test, a real IdP, staging on REAP accounts, internal store builds and device testing, and phases 1–3 of docs/60 |
| Charging and payment field testing | **Not met** | No charger HIL test, no CitrineOS staging, no payment-provider sandbox. Capabilities stay `off` or `simulated` |
| Commercial production | **Not met** | Requires all of the above, register approvals, accountant-approved tax and invoice rules, and authorised live payments |
| Regional expansion | **Partially met (engineering only)** | Versioned territories with two-person activation; currency, VAT, time zone and emission factor are configuration; Core API money is territory-derived (tested). No second territory has verified tax, legal or regulatory inputs, and none may be activated on assumptions |

### Recommended sequence

| # | Step | Profile | Weeks |
|---|---|---|---|
| 1 | REAP provisions hosting and IdP; restore drill on the provider | — | 2–3 |
| 2 | Energy-only pilot with 1–3 consenting clients via CSV import | `energy_production` | 4 |
| 3 | In parallel, Huawei account → spec verification → 14-day parallel run in staging → approve → live Huawei data in the pilot | staging | — |
| 4 | EV charging field test on one authorised charger (CitrineOS staging, HIL) | `beta_staging` | — |
| 5 | Payment-provider sandbox | `beta_staging` | — |
| 6 | Penetration test, then a closed beta on internal store tracks | `beta_staging` | 8–12 |
| 7 | Commercial production, with REAP approval at each gate | `operations_production` / `full_production` | — |
| 8 | Regional expansion, territory by territory, once tax and legal inputs are verified | — | — |

Each step's entry and exit evidence is defined in docs/60.
