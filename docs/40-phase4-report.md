> **Historical (Phase 4).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [the developer handbook](handbook/README.md) in the [developer handbook](handbook/README.md).

# 40 · Phase 4 report: production engineering, deployment readiness and commercial integration

**For:** Christopher Alexis, REAP
**Branch:** `feature/tropos-phase4-production-engineering`, based on `feature/tropos-closed-beta-readiness`
**Date:** 30 Nov 2026

**Status labels used throughout:**
- **IMPLEMENTED + TESTED**: built and covered by automated tests in CI.
- **SIMULATED**: works against simulators or synthetic data only.
- **BUILT, UNVERIFIED**: built to a specification or source, but not run against the real system.
- **EXTERNALLY BLOCKED**: needs an account, document, device or approval Tropos cannot obtain itself.
- **OUTSTANDING**: not built.

Nothing in this report claims a verified live integration, a compiled mobile binary, a penetration test,
regulatory compliance or production capacity.

## 1 · Executive development summary

Phase 4 turned the closed-beta code base into a deployable, auditable and commercially structured
platform. Work followed the brief's priority order and ended at the external boundaries: REAP accounts,
vendor and provider access, physical equipment and legal review.

**Security and administration:**
- Platform administrators no longer have standing access to customer data. Support access is time-boxed, scoped, approved by a second person or the customer, and audited.
- Security events are recorded and the audit log is hash-chained.
- Browser tokens moved into HttpOnly cookies. Uploads are quarantined and malware-scanned. Session secrets rotate.
- The internal audit covers 26 findings (A-01 to A-26). Every actionable one is fixed; open items are listed in §6 and §15.

**Deployment:**
- The API is compiled to a bundle and packaged as a non-root container image.
- CI builds that image and runs a 14-check smoke test of the full topology: database, migrations, API, separate worker, both web apps and a mock identity provider.

**Energy:**
- Structured REAP technical services: inspections, findings, follow-up work orders, closure evidence, risk acceptance, warranty claims and equipment replacement.
- A KPI methodology registry with provenance on every figure.
- A branded client report family with scheduled preparation; email delivery stays disabled.
- Versioned Caribbean territory configuration with two-person activation.
- A Huawei FusionSolar northbound client, blocked from live use until the specification is confirmed.

**Operations and Driver:**
- A platform console (approvals, incidents, security events, integrations, jobs, territories) and payment reconciliation.
- Android back navigation and a native configuration gate in CI.

**Charging and payments:**
- A CSMS-independent OCPP layer with offline-transaction recovery and energy reconciliation, plus a CitrineOS adapter built to its source. Disabled by default.
- Chargebacks and a balanced accounting journal. Live payments remain disabled.

**Commercial structure:** subscriptions, bundles, trials, licensed quantities and usage. No prices and no billing.

**Scale:** synthetic scale tests at up to 10,000 drivers, 500 chargers and 1,000 sites led to five indexes. Queries that took up to 31 ms now take at most 3.8 ms.

**Remaining engineering (docs/12):** estimated at **24.5–45 person-weeks (US$52k–163k, ±40 %)**, down from 33–58 pw after Phase 3. The largest remaining dependencies are external.

## 2 · Previous versus current platform functionality

| Area | After Phase 3 | After Phase 4 |
|---|---|---|
| Platform admin | `*` access across tenants | Least privilege; two-person approvals; support grants ≤ 8 h; console UI |
| Audit | Append-only log | Plus hourly hash-chain seals, verification endpoint, security events with thresholds |
| Browser sessions | Tokens in sessionStorage | HttpOnly `__Host-` cookies via BFF; CSRF header and Origin checks; CSP and HSTS on all web apps |
| Uploads | Type-checked | Quarantine → ClamAV scan → release; infected files rejected; retry job |
| Deployment | Templates; `tsx` at runtime | Bundled build, non-root image, compose topology, worker split, CI container smoke, migration drift guard |
| Energy services | Monitoring, maintenance plans, documents | Inspections, findings, work orders, evidence, warranty, replacement, KPI methodology, report family |
| Regionalisation | Grenada hard-coded | Versioned territories with two-person activation; territory currency, zone and factor in energy |
| Vendors | SolarEdge (unverified) and simulated adapters | Plus Huawei northbound client (spec pending), vendor roadmap |
| Charging integration | Simulator; no offline reconciliation | OCPP-J ingestion (1.6J and 2.0.1), dedupe, ordering, offline recovery, energy reconciliation, CitrineOS adapter (unverified) |
| Payments | Checkout, capture, refunds, reconciliation (sandbox) | Plus chargebacks, accounting journal, reconciliation UI, provider assessment |
| Commercial | Plans and features | Subscriptions, bundles, trials, licensed quantities, daily usage |
| Driver | Live features | Android back navigation, minimised permissions, native configuration gate |
| Performance | Load test on the default seed | Scale tiers S/M/L with EXPLAIN evidence and five indexes |

## 3 · Detailed improvements for each application

**Tropos Core (API)**

New modules:
- `platform`, `regional`, `energy-services`, `csms`, `accounting`, `saas`

New services:
- `security`: audit seals and security events
- `csms`: ingestion and reconciliation
- `scanner`: ClamAV

New integrations:
- Huawei client
- OCPP normaliser
- CitrineOS adapter

Migrations 0009–0015. Configuration guards:
- production refuses unverified connectors or CSMS, a missing upload scanner, simulation, and auto-seeding;
- an unverified CSMS needs an explicit opt-in in every environment.

**Tropos Operations**
- Approvals & access, Incidents & security, Integrations & jobs, and Territories (platform admin).
- Payment reconciliation (operator).
- Same card system as the design. The nav footer text now reflects least privilege.

**Tropos Energy**
- Inspections card: record, findings, work order, evidence, risk acceptance, submit and close.
- Warranty card.
- Report kinds (annual, maintenance, inspection) and annual schedule.
- Production server with CSP.

**Tropos Driver**
- Navigation history and Android hardware-back rules.
- `SYSTEM_ALERT_WINDOW` and legacy storage permissions blocked.
- `expo-system-ui` added so the light/dark setting applies.
- BFF-compatible session holder (shared package).

## 4 · Updated ecosystem architecture

```
Driver (Expo) ─┐                     ┌─ Operations web (BFF: cookies, CSP) ─┐
Energy web ────┼── HTTPS ──► API replicas (ENGINE=off, stateless) ◄────────┘
               │                │  RLS (tropos_app) + reviewed privileged paths (inventory + guard test)
               │                ▼
               │          PostgreSQL 16 (managed, PITR) ◄── worker (ENGINE=on: jobs, sessions, seals,
               │                ▲                              usage, CSMS staleness, reports, reconciliation)
CSMS (CitrineOS) ── OCPP-J frame mirror + callbacks (secret URL token, private network) ──► API
Vendor clouds ◄── read-only connectors (worker) · Payment provider ── signed webhooks ──► API
Object storage (S3-compatible) ◄── quarantined uploads ── ClamAV (clamd INSTREAM)
```

Equipment control is not implemented anywhere: no inverter or battery commands. Charger commands exist
only for operator actions and are disabled for real CSMSs by default.

## 5 · GitHub commits and pull request

19 commits on `feature/tropos-phase4-production-engineering`, oldest first:

| Commit | Change |
|---|---|
| 5431297 | Platform administration with least privilege, two-person approvals and audit integrity |
| c548e7f | Upload quarantine and scanning, secret rotation, per-account limits, host suppression |
| 0bd9974 | Browser sessions in HttpOnly cookies (BFF); Energy production server with CSP |
| 039061a | Engineering audit and privileged-path inventory with guard test |
| 4620f0a | Compiled Core, production image, compose topology, container smoke in CI |
| e09f4ec | Deployment guide and cost model |
| 70a5636 | Huawei FusionSolar northbound client (spec pending) and vendor roadmap |
| 1886e0e | Energy technical services and performance KPIs |
| 1d5f390 | Branded report family with scheduled preparation |
| 062da92 | Versioned territory configuration with two-person activation |
| e910237 | Operations platform console and reconciliation; migration drift guard |
| 9fdba97 | Energy inspections and warranty UI |
| bccc2bb | Driver back navigation and native configuration gate |
| 038883b | CSMS-independent integration layer and CitrineOS adapter |
| 033d662 | Chargebacks, accounting journal, provider assessment |
| 025423f | SaaS subscriptions, bundles, trials, licensed quantities, usage |
| ce30cd3 | Advisory recommendations with implications |
| 7ab6e81 | Scale tests and indexes |
| 33630aa | Beta package |

Plus the commit adding this report and its documentation updates.

**Draft pull request #4** (https://github.com/chrisjralexis/troposEVapp/pull/4) targets `feature/tropos-closed-beta-readiness`. Nothing was merged, and `main` was not modified.

## 6 · Security findings and remediation

The internal engineering audit is `docs/41-engineering-audit.md`. It is **not a third-party assessment or
penetration test**.

**Fixed:**
- Unrestricted platform-admin access (A-01).
- Tokens in browser storage.
- Missing upload scanning.
- Single webhook secret.
- No secret rotation.
- Host re-identification risk in statements.
- Platform admins accepting customer invitations.
- Unaudited retention shortening.
- Missing security-event monitoring.
- Audit-log tamper evidence.
- `tsx` in production and the image never built in CI (A-16).
- No offline reconciliation (A-22).
- Missing indexes (A-21).
- Engine in the API (A-23).
- Migration edits silently ignored (A-26).

**Mitigated:**
- Privileged database paths (A-13). Every `db.sys` call is inventoried with its justification, and a test fails on any unreviewed addition.

**Open:**
- **A-17 (partly fixed):** wallet and statements still assume XCD. About 8 h before a second territory.
- **A-19 / A-24:** large UI state files.
- **A-25:** design-shell colour contrast below WCAG AA. Needs designer sign-off; proposed colours are in the audit.

**Penetration-test preparation:** the scope, threat model and checklist are in docs/25 and docs/17. **No pen test has been performed.**

## 7 · Automated test results

All suites pass locally and in CI (latest completed runs green through `ce30cd3`; later commits queued).

| Suite | Result |
|---|---|
| Core API, PGlite | **243 / 243** (32 files) |
| Core API, PostgreSQL 16 (CI job; new Phase 4 suites also run locally on PG 16) | Passing in CI; 32/32 for the new suites locally |
| Shared, Driver, Operations/Energy server packages | 15 + 4 + 23 passing |
| Browser e2e (Driver web, Energy, Operations), including axe on the new screens | **34 / 34** |
| Secret scan | Clean (365 tracked files) |
| Driver native configuration gate | Pass (4 permissions, 0 prebuild warnings) |
| Container smoke (CI) | 14 / 14 |

## 8 · Deployment verification results

**Verified:**
- The production image builds in GitHub Actions.
- Compose starts the database (non-superuser owner), migrations, API (`ENGINE=off`), worker, Operations, Energy and the mock IdP.
- Containers run as uid 10001.
- The first admin is bootstrapped, and the 14-check container smoke passes.
- The staging smoke (18 checks) and the backup → restore → verify job pass in CI.
- `/readyz` reports the schema version and build.
- The migration runner refuses edited migrations outside development and test.

**Not done (requires REAP approval):**
- Provisioning any hosted environment, domain or TLS certificate.
- Enabling a secrets manager or alert destination.

Options and monthly costs: docs/42 and docs/43.

## 9 · Integration readiness by manufacturer and provider

| Integration | Status | What unblocks it |
|---|---|---|
| Huawei FusionSolar (REAP 200 kWac) | **BUILT, UNVERIFIED.** Northbound client against a synthetic server; spec profile from public sources; live use blocked in code. | Northbound account, API host, reference version (docs/45) |
| SolarEdge | **BUILT, UNVERIFIED** (public docs, Phase 3) | One site key and a 2-week parallel run |
| Victron, Sungrow, SMA, Fronius, Solis, Enphase, Deye/Sunsynk, GoodWe, Sigenergy | **SIMULATED** adapters | Per-vendor documentation and credentials (docs/46) |
| SunSpec/Modbus edge gateway | **OUTSTANDING** (design in docs/46) | Hardware selection and a pilot site |
| CitrineOS CSMS | **BUILT, UNVERIFIED.** Adapter built to source at `4fd7599`; ingestion layer tested with synthetic frames. | Staging CitrineOS and the HIL protocol with one charger (docs/48) |
| Physical chargers | **EXTERNALLY BLOCKED** (by policy) | Written authorisation and test circuit |
| WiPay | **EXTERNALLY BLOCKED.** Public docs exist but are blocked by this environment's network; no adapter built. | Read the docs and get a sandbox account; 16–24 h |
| PowerTranz / First Atlantic Commerce | **EXTERNALLY BLOCKED** (bank-gated documentation) | Acquiring bank |
| Vehicle telematics | **SIMULATED** (Phase 3 contract) | VIN study and provider choice |
| Identity provider | **BUILT, UNVERIFIED** (OIDC with a mock IdP in CI) | REAP's IdP tenant |

## 10 · Native mobile readiness

**Done:**
- EAS profiles configured.
- `expo prebuild` for Android succeeds with **no warnings**.
- The permission set is minimised to CAMERA, INTERNET, POST_NOTIFICATIONS and VIBRATE, and enforced in CI.
- Android back navigation fixed.
- Web exports pass e2e.

**Not done:**
- **No APK, AAB or IPA has been compiled.** This environment has no Android SDK or Xcode, and EAS needs an Expo account REAP has not approved.
- No device testing.

Next step (4–8 h): REAP's Expo account, an internal-track build, two Android devices, and the accessibility procedure.

## 11 · Performance and scalability results

All results come from one 4-vCPU development container on synthetic data (docs/50). **They are not capacity claims.**

**Tier L** (50 tenants, 500 sites, 500 chargers, 10,000 drivers, 100k sessions, 672k intervals, 500k OCPP messages):
- Every hot query runs on an index after migration 0015.
- The five queries that degraded went from 1.2–30.6 ms down to 0.04–3.8 ms.

**HTTP** (dev server, single process):
- CSMS ingestion: 653 frames/s, p95 45 ms, no errors.
- Read mix: 342 req/s, p95 64–152 ms, no errors.

**Horizontal scaling design:** stateless API replicas, one worker, Postgres-backed rate limits, and partitioning thresholds identified.

## 12 · Beta testing readiness

**Package complete** (docs/51, docs/27):
- 26 role-specific test cases;
- accounts;
- session checklist;
- bug form (GitHub issue template);
- S1–S4 severity with response targets;
- escalation path, acceptance criteria and support model.

**Closed beta with real users is not declared ready.** The gate C blockers remain: hosted staging on REAP accounts, real IdP, privacy review, and pen test.

A sandbox beta with fictional accounts can run on a staging host as soon as one is approved.

## 13 · Commercial SaaS readiness

**Implemented + tested:**
- Plans, bundles, subscriptions (trial, active, past_due, cancelled), billing-period tracking, enterprise agreement references, licensed quantities enforced for sites and chargers, daily usage snapshots.
- Over-limit and trial-end alerts. Suspension through the two-person approval.
- Accounting journal for REAP's bookkeeping.

**Deliberately absent:** prices, invoices and recurring billing, until a provider and terms are approved (docs/49).

**Outstanding:** subscriptions admin UI (about 8 h), usage export per period (about 4 h), tax invoices (needs the accountant's rules).

## 14 · Remaining technical risks

| Risk | Detail | Mitigation |
|---|---|---|
| CSMS and charger interop | Real firmware differs from the specification | HIL protocol, read-only phase first |
| Huawei northbound | Spec differences from public sources | Profile-based client, verification checklist |
| Payment provider certification time | Onboarding is outside Tropos's control | Provider-neutral contract already in place |
| Single-region managed Postgres | — | PITR, tested restore, HA plan for production |
| Large UI state files (A-19, A-24) | Raise change cost | Split when screens change |
| Data growth | Intervals and OCPP messages | Partitioning thresholds in docs/50 |
| Design contrast (A-25) | Accessibility | Proposed fix awaiting sign-off |
| Unverified adapters reaching production | — | Configuration guards refuse them |

## 15 · Outstanding owner decisions

1. Approve and provision staging on REAP accounts: host, Postgres, storage, secrets, alerts, domain.
2. Choose the identity provider, with MFA for staff.
3. Create an Expo account and decide signing-key custody.
4. Obtain the Huawei northbound account (after commissioning).
5. Choose the CSMS (CitrineOS recommended) and authorise the HIL charger test.
6. Choose a payment provider (WiPay assessment first) and start merchant onboarding.
7. Accountant: VAT treatment, chart-of-accounts mapping, tax-invoice rules.
8. Approve the host suppression threshold (default 5).
9. Approve retention periods: CSMS messages 395 days, security events 395 days.
10. Sign off the design contrast fix.
11. Commercial terms per plan, outside Tropos.
12. Which territories follow Grenada, and the source documents for their configuration.

## 16 · Third-party dependencies

**Runtime:**
- Node 22, Hono, zod, jose, pg/PGlite, esbuild (build), React/Vite, Expo SDK 57.
- ClamAV (clamd) for scanning.

**Optional services, all on REAP accounts:**
- managed PostgreSQL, S3-compatible storage, OIDC IdP;
- CitrineOS (Apache-2.0);
- vendor clouds (Huawei, SolarEdge);
- payment provider.

Licences are in docs/07. No new runtime dependency was added in Phase 4 except `expo-system-ui`, an SDK-matched Expo module.

## 17 · Required professional specialists

| Specialist | For |
|---|---|
| OCPP/CSMS integration engineer | CitrineOS staging, HIL test |
| Electrician or charger installer | HIL test circuit and on-site safety |
| Payment integration engineer | Provider adapter and certification |
| Penetration tester | Staging |
| Data-protection or legal counsel | Privacy notice, DPA, retention, terms |
| Accountant or tax adviser | VAT, invoices, journal mapping |
| Accessibility auditor | — |
| QSA | PCI SAQ-A confirmation |
| Designer | Contrast sign-off |

## 18 · Revised remaining engineering hours

**≈ 980–1,800 h (24.5–45 pw)**, broken down in docs/12 ("Revised work breakdown after Phase 4"):

| Type | Effort |
|---|---|
| General engineering | 12.5–22 pw |
| Specialist integration | 12–23 pw |

For comparison, the equivalent effort of the Phase 4 work itself is estimated at 780–1,160 h. That is an estimate of value, **not expenditure**.

## 19 · Revised development budget

| Item | Indicative cost (US$, ±40 %) |
|---|---|
| Engineering | 52k–163k |
| Hardware (to quote) | 3k–15k |
| Penetration test | 8k–20k |
| Legal and privacy | 8k–20k |
| Accessibility and QSA | 5k–13k |
| **Total** | **≈ 76k–231k** |

These are not quotes. REAP should obtain quotes for external services.

## 20 · Estimated operating costs

From docs/43; indicative, to be confirmed with current price lists:

| Environment | Monthly cost (US$) |
|---|---|
| Closed-beta staging | 60–185 |
| Small production (≈1,000 drivers / 50 chargers / 100 sites) | 180–460 |
| Medium production | 435–1,080 |
| Large production | 960–2,400 |
| Maintenance after launch | 0.5–1 pw (US$1k–3k) |

Per-charger CSMS, payment and vendor fees are extra, depending on the providers chosen.

## 21 · Recommended commercial rollout sequence

1. **Staging on REAP accounts:** sandbox beta with fictional accounts (operators, energy staff).
2. **REAP Energy services first:**
   - REAP's own 200 kWac facility, once the Huawei verification is done;
   - two or three client sites with SolarEdge or Huawei;
   - inspection and report products (these need no payments).
3. **Closed beta with invited users:** after the gate C items. Fleet and operator roles first; drivers on simulated payments.
4. **First charger:** through CitrineOS under the HIL protocol, then a REAP-owned public site with read-only monitoring before remote start.
5. **Payments live:** after provider certification and the accountant's sign-off. Wallet top-ups first.
6. **Subscriptions invoiced manually** from usage exports, then automated billing.
7. **Second territory:** after A-17 is closed and the territory configuration is approved.

## 22 · Updated release-gate assessment

| Gate | Status | Phase 4 evidence | Still blocking |
|---|---|---|---|
| **A** Internal integrated demo | ✅ Met | e2e 34/34; 243 API tests | — |
| **B** Engineering maturity | ✅ Met for the code base | Container image and smoke in CI; privileged-path guard; migration drift guard; audit seals; scale evidence | Alert destinations provisioned |
| **C** Closed beta with invited users | ⏳ Not met | Least privilege, BFF cookies, scanning, beta package | ⛔ Hosted staging · ⛔ real IdP · ⛔ privacy review · ⛔ pen test · ⛔ on-call owner |
| **D** Staging under REAP accounts | ⏳ Ready to provision, not provisioned | Verified image and topology; deploy guide; cost model | ⛔ REAP approval and accounts |
| **E** Real equipment and payments | ❌ Not started (by policy); integration layers ready | CSMS layer and CitrineOS adapter; Huawei client; chargebacks and journal | ⛔ Authorised HIL test · ⛔ vendor and provider accounts · ⛔ certification |

**Closed-beta readiness is not declared.** The code base is ready for a sandbox beta on REAP-owned
staging. Real users, equipment and payments wait for the owner decisions in §15.
