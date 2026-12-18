> **Historical (Phases 3–5).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Feature readiness (docs/63)](63-feature-readiness.md) in the [developer handbook](handbook/README.md).

# 26 · Feature-status matrix (Phase 3, 30 Nov 2026)

> **Superseded for current status (Phase 5.5, 3 Dec 2026).** This document is kept as the record of when it was written. For current status, read [62-developer-handover.md](62-developer-handover.md) and the feature-readiness matrix in [63-feature-readiness.md](63-feature-readiness.md).

Categories:
**IT** implemented and tested (automated tests in CI) ·
**IU** implemented but not independently verified (built and tested by us; needs external check, real device or real account) ·
**SIM** simulated ·
**EXT** awaiting external integration ·
**OWN** awaiting owner (REAP) approval or decision ·
**OUT** outstanding (not built).

## Core platform

| Function | Status | Notes |
|---|---|---|
| Environment profiles and startup guards (demo/staging/production) | IT | `config.test.ts`, staging smoke in CI |
| OIDC sign-in, Tropos sessions, refresh rotation and reuse detection, logout, revocation | IT | Mock IdP only; real IdP **EXT/OWN** |
| MFA enforcement for privileged roles | IT | Depends on the IdP emitting `amr` — **IU** with a real IdP |
| Invitations, onboarding of organisations/departments, recovery, deactivation | IT | |
| Roles, permissions, tenant isolation (API + RLS) | IT | PGlite and PostgreSQL 16 |
| Structured redacting logs, error reporting, alerts, health checks | IT | Destinations not provisioned (**OWN**) |
| Shared rate limiting (PostgreSQL), sign-in limit, proxy-aware client IP | IT | |
| Background jobs: retries, backoff, dead-letter, lock recovery | IT | |
| API versioning header and OpenAPI contract test | IT | |
| Migrations 0001–0008, backup → restore → verify scripts | IT | CI on PostgreSQL 16; managed backups **OWN** |
| Data export, erasure workflow, retention sweeps, consent and notification preferences | IT | Notice text and retention periods **OWN** (counsel) |
| Financial/audit record delete protection | IT | |
| Object storage (local + S3-compatible), secure uploads | IT / IU | Local store and S3 SigV4 signing tested (mock endpoint); no real bucket used |
| Load test | IT (manual run) | 377 req/s, 0 errors, p95 ≤ 145 ms, one local instance on PostgreSQL |

## Tropos Driver

| Function | Status | Notes |
|---|---|---|
| Real sign-in (OIDC + PKCE), secure token storage (keystore on native) | IU | Web flow e2e-tested in demo profile; native and real IdP not run |
| Demo mode on bundled fixtures, honest labels | IT | |
| Station finder, tariffs from Core, charging journey with priced receipt | IT | Simulated chargers (**SIM**) |
| QR scan (camera) | IU | Native camera not run here; typed code entry on web **IT** |
| Session recovery after restart, offline banner | IU | Recovery logic tested via API; offline banner not device-tested |
| Notifications inbox and preferences | IT | Push delivery **EXT** (Expo access token, store builds) |
| Wallet, top-up (sandbox), receipts (download), refunds and support tracking | IT | Payments **SIM** |
| Privacy: export, erasure request, notice acknowledgement; telematics consent grant/revoke | IT | |
| Fleet assignments and vehicles | IT | |
| Rewards, home charging/solar, analytics, devices list, OEM brand picker | SIM | Labelled "not available in the beta" in live builds |
| Crash reporting | IU | Posts to Core; third-party service **OWN** |
| EAS profiles, identifiers, permissions copy | IU | Prebuild verified; **no native build run** (no Android SDK/Xcode); store submission not done by policy |
| Accessibility on native screen readers | OUT | Procedure in `docs/27-beta-handbook.md`; manual test needed |

## Tropos Operations

| Function | Status | Notes |
|---|---|---|
| 27 design screens bound to Core with design fallbacks and NO DATA badges | IT | |
| Schedule, depot, roles & data access, privacy notice, decarbonisation, grid screens | IT | Grid utility data **EXT** (GRENLEC feed) |
| Access administration, onboarding forms, sign-in, staging hardening | IT | |
| Tariff publication, refunds and disputes, host statements, national reporting | IT | |
| Payment reconciliation view in the UI | OUT | API done (`/v1/payments/reconciliation`) |
| Vendor connection management UI | OUT | API done (`/v1/energy/connections`) |

## Tropos Energy

| Function | Status | Notes |
|---|---|---|
| Portfolio, site detail, hourly/daily/monthly/annual views, freshness, provenance | IT | Telemetry **SIM** |
| Site onboarding and equipment register (PV, BESS, inverter, meter), warranty | IT | |
| Documents and images (upload, integrity, download) | IT | |
| Preventive plans, corrective work orders, technician assignment, service history | IT | |
| Alarms, acknowledgement, alarm → work order | IT | |
| Client reports and scheduled reports | IT | |
| Advisory recommendations (charging window, EV solar share) | IT | Advisory only; **control disabled** by policy |
| Planned 200 kWac facility kept as planned (no data, no connections) | IT | |
| 12 vendor adapters (normalisers) | SIM | |
| SolarEdge read-only live connector | IU | Implemented to public docs, mocked tests; **EXT/OWN**: manufacturer choice and key |
| Other vendors live | EXT | Partner programmes / keys needed |
| Remote equipment control | OUT (by policy) | Not to be built without separate safety approval |

## Integrations

| Function | Status | Notes |
|---|---|---|
| Charging adapter contract + OCPP simulator | IT / SIM | |
| OCPP 1.6J / 2.0.1 via CSMS (CitrineOS recommended) | EXT / OWN | `docs/24-ocpp-csms.md`; offline reconciliation job **OUT** |
| Provider-neutral payments: hosted checkout, signed webhooks, idempotency, refunds, reconciliation, failed payments | IT (simulator) | Real provider **EXT/OWN**; live payments disabled |
| Telematics contract, consent scopes, eligibility triage | IT | Real provider **EXT**; VIN tests needed |
| Utility (GRENLEC) data | EXT | |

## Phase 4 additions (30 Nov 2026)

| Feature | Status | Note |
|---|---|---|
| Platform least privilege, two-person approvals, time-boxed support access | IT | API tests and e2e |
| Security events, audit hash-chain sealing and verification | IT | |
| BFF cookie sessions, session-secret rotation, per-account rate limits | IT | |
| Upload quarantine and ClamAV scanning | IT | Real clamd is not run in CI; protocol-tested against a fake clamd |
| Host small-count suppression (`HOST_REPORT_MIN_SESSIONS`) | IT / OWN | Default 5; REAP to approve the value |
| Docker image and container smoke test in CI | IT | |
| Staging/production on REAP accounts | OWN | Not provisioned |
| KPI methodology and performance API with provenance | IT | |
| Inspections, findings, work orders, closure evidence, risk acceptance | IT | API and e2e |
| Warranty claims and equipment replacement | IT | |
| Branded report family (performance, annual, maintenance, inspection), scheduled, download only | IT | Email delivery disabled |
| Advisory recommendations (why, data, assumptions, limitations, implications) | IT | No control |
| Versioned territory configuration with two-person activation | IT | Only Grenada configured; other islands OWN |
| Huawei FusionSolar northbound client | IU / EXT | Spec unconfirmed; needs northbound account (docs/45) |
| Operations platform console (approvals, incidents, integrations, territories) and payment reconciliation | IT | e2e and axe on the new screens |
| Energy inspections and warranty UI | IT | e2e |
| Driver Android back navigation | IT | Unit-tested; device check pending |
| Driver native configuration (prebuild, permission allow-list) | IT | **No binary built** (EXT: Expo account) |
| CSMS-independent OCPP ingestion and offline reconciliation | IT | Synthetic frames |
| CitrineOS adapter | IU / EXT | Built to source; not run against CitrineOS or a charger |
| Chargebacks, accounting journal export | IT | Account codes OWN (accountant mapping) |
| Tax invoices | OUT / OWN | Framework documented; needs accountant rules |
| WiPay / PowerTranz adapters | EXT | Documentation not accessible from this environment / bank-gated |
| SaaS subscriptions, bundles, trials, licensed quantities, usage | IT | No prices and no billing (OWN) |
| Performance indexes from scale tests | IT | Synthetic tiers; no capacity claims |
| Design-shell colour contrast (A-25) | OWN | Needs designer sign-off |

## Phase 5 additions (2 Dec 2026)

| Function | Status | Notes |
|---|---|---|
| Capability model and deployment profiles (energy-only production) | IT | `capabilities.test.ts`; real bundle started as `energy_production` in CI (`profile-smoke.mjs`) |
| Integration verification register and production gate | IT | Only CSV import approved; every other integration EXT (docs/54) |
| Backup and restore including files, with verification | IT | `backup-drill.mjs` in CI (PostgreSQL 16). Real provider drill **OWN** |
| Graceful shutdown, pool limits, migration lock | IT | |
| Wallet floor and currency from territory; unpaid-session alert | IT | PostgreSQL 16 concurrency test |
| Explicit entitlements with grace period | IT | Grace period and enforced units **OWN** |
| Subscriptions admin screen; charger-transaction review screen | IT | e2e workflows 9 and 10 |
| Charger command timeout (no auto-retry) | IT | Real charger acknowledgement **EXT** (HIL) |
| Energy CSV import/export with provenance | IT | |
| Customer acknowledgement of work orders and reports | IT | e2e workflow 6 |
| Huawei facility pilot (northbound, SmartLogger gateway, ±2 % parallel run) | EXT / OUT | Procedure written (docs/56); **not performed**; gateway not built |
| Driver map: bundled Leaflet, configurable tiles and routing, no fabricated routes | IT | Provider contracts **OWN** |
| Driver offline charger list with age, status unknown | IT | e2e offline scenario |
| Currency derived from data and territory in the Core API | IT | App copy still says EC$ (Grenada pilot) |
| Keyset pagination (devices, documents) | IT | |
| SBOM and licence inventory | IT | 528 packages, 0 flagged; not legal advice |
| Generated reference matrices (roles, capabilities, register, settings) | IT | docs/57, checked in CI |
| Design-shell colour contrast (A-25) | OWN | Unchanged; needs designer sign-off |
| Native store builds, physical-device testing | EXT / OWN | No Expo account; no devices tested |
