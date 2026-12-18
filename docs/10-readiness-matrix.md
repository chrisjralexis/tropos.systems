> **Historical (Phase 1).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Feature readiness (docs/63)](63-feature-readiness.md) in the [developer handbook](handbook/README.md).

# 17 · Feature-readiness matrix

> **Superseded for current status (Phase 5.5, 3 Dec 2026).** This document is kept as the record of when it was written. For current status, read [62-developer-handover.md](62-developer-handover.md) and the feature-readiness matrix in [63-feature-readiness.md](63-feature-readiness.md).

Classification: **1** implemented & tested · **2** implemented, untested · **3** functional simulation · **4** backend/integration required · **5** not implemented · **6** future development.
"Before" is the state at the start of this work (Driver on `main`, Operations prototype branch, no Energy, no backend). "Tested" means automated tests in this repository pass (see [09-testing.md](09-testing.md)).

## Tropos Core

| Capability | Before | Now | Notes |
|---|---|---|---|
| Shared domain model, validation, units, money | 5 | **1** | `packages/shared` |
| Database schema + migrations | 5 | **1** | 5 migrations, PG16 + PGlite |
| Multi-tenant isolation (API + RLS) | 5 | **1** | negative tests incl. raw SQL |
| Authentication | 5 | **3 / 4** | dev tokens tested; OIDC verifier implemented but **not tested against a real IdP** (2) |
| RBAC & site-scoped permissions | 3 (UI role tabs only) | **1** | |
| Audit log (append-only, correlation ids) | 3 (client array) | **1** | |
| Idempotency for money/commands | 5 | **1** | |
| Rate limiting | 5 | **1** (single instance) | shared store needed to scale |
| Consent management & revocation | 3 (UI) | **1** | |
| Entitlements / plans | 5 | **2** | model only; not enforced per feature yet |
| Subscription billing | 5 | **6** | ADR-0007 |
| Notifications (push/email/SMS) | 3 (UI) | **5** | |
| File/document storage | 5 | **2** (schema only) | |
| Telemetry ingestion workers | 5 | **3** (seeded synthetic) | |
| OpenAPI spec + contract test | 5 | **1** | |
| CI, secret scan, dependency audit | 5 | **1** | |
| Staging environment | 5 | **4** | needs hosting accounts |

## Tropos Driver

| Capability | Before | Now | Notes |
|---|---|---|---|
| Charger discovery map & list, filters, clustering | 3 | **3** demo · **1** live registry (API, e2e) | map tiles/routing need licensed services |
| Real-time availability | 3 | **3** (simulated heartbeats; stale ≠ available) | 4 for real chargers |
| Connector compatibility | 5 | **1** (API enforces; live picks compatible connector) | |
| QR scan | 3 (UI) | **3** | camera scanning not implemented (5) |
| Remote session start/monitor/stop | 3 | **1** live sandbox (API + e2e) · 3 demo | **4** real OCPP |
| Session phases (authorising → handshake → charging) | 5 | **1** live | design motion layer: backlog |
| Tariff transparency & VAT-correct receipts | 2 (float VAT) | **1** | tax-invoice compliance: 4 (accountant) |
| Charging history | 3 | **3** demo · **2** API `/v1/sessions` (client not wired) | |
| Reservations | 5 | **5** | |
| Wallet balance / top-up | 3 | **1** API · balance shown in live mode; top-up UI still demo | **4** real PSP |
| Failed payment handling | 3 | **1** API (insufficient balance → declined sheet) | |
| Refund requests (driver side) | 5 | **5** (operator refunds: 1) | |
| Fault reporting / support | 3 | **2** API `/v1/support/cases` (Driver form not wired) | |
| RFID | 5 | **6** | |
| Vehicles, multiple vehicles | 3 | **3** demo · **1** API | |
| Fleet assignment & fleet-account charging | 5 | **1** API | |
| Cost/km, efficiency analytics | 3 | **2** (shared `costPerKm`) | |
| Connected vehicle SoC/range | 3 (implied live) | **3** simulated with consent + freshness; manual/lost → "—" (tested) | **4** OEM aggregator; eligibility risk |
| Location, trips, driver behaviour | 3 (toggles) | **6** | |
| Loyalty & rewards | 3 | **3** | |
| Notifications | 3 | **3** | |
| Demo/sandbox disclosure | 5 | **1** | |

## Tropos Operations

| Capability | Before | Now | Notes |
|---|---|---|---|
| 8 role views / 27 screens (design) | 3 | **3** (preserved) | port to React/TS is the next major item |
| Site & charger registry, connector status, heartbeat freshness | 3 | **1** (API + live console) | |
| Charger commands (reset, unlock, availability) | 3 | **1** simulated · **4** OCPP | |
| Session management | 3 | **1** | |
| Tariff configuration (versioned) | 3 | **2** schema/pricing tested; no edit UI/endpoint (5) | |
| Revenue & utilisation | 3 | **1** (operator + host report) | |
| Refunds & disputes | 3 | **1** refunds API · disputes workflow 5 | |
| Support inbox | 3 | **2** API list/create; no reply workflow | |
| Fleet registry, telemetry freshness | 3 | **1** API · console view | |
| Departure readiness, charging schedules, optimisation | 3 | **3** prototype only | |
| Departments & budgets | 3 | **2** schema + seed | |
| User management | 3 | **2** read endpoint | invitations/provisioning 5 |
| National reporting (aggregated, suppression) | 3 | **1** | methodology sign-off 4 |
| Grid / peak analysis | 3 | **2** (load profile proxy) | utility data 4 |
| Site-owner statements & revenue share | 3 | **2** (host revenue tested; share rules 5) | |
| Platform admin: tenants, health, audit | 3 | **1** | incident mgmt 5 |
| CSV/PDF export | 3 (prototype) | **3** | |

## Tropos Energy

| Capability | Before | Now | Notes |
|---|---|---|---|
| Design artifact | not provided | **outstanding input** | |
| Asset hierarchy (org → client → portfolio → site → device) | 5 | **1** | |
| Multi-brand device registry | 5 | **1** | |
| Vendor adapters (Huawei, SMA, Fronius, Victron, Sungrow, Deye …) | 5 | **3** synthetic · **4** per vendor | capability register published |
| Generation/consumption/import/export/battery monitoring | 5 | **3** (synthetic, tested) | |
| KPIs: self-consumption, self-sufficiency, specific yield, PR (irradiance-only), availability, data completeness | 5 | **1** | |
| Savings, avoided emissions | 5 | **1** method · **estimated** inputs | tariffs/factor to verify |
| Alarms, underperformance (weather-adjusted where possible) | 5 | **1** | |
| Work orders (incl. thermal drone, power quality) | 5 | **1** API · UI read-only | |
| Inspections, documents, warranty | 5 | **2** schema | |
| Automated client reports | 5 | **5** | |
| Solar-aware EV charging recommendations | 5 | **1** advisory | control **6** (disabled) |
| Battery optimisation, peak shaving, DR, VPP | 5 | **6** | |

## Phase 2 update (30 Nov 2026)

| Capability | Phase 1 | Phase 2 | Notes |
|---|---|---|---|
| Operations UI on React/TS (27 screens, design parity) | 3 (prototype) | **1** | Pixel parity in demo mode; 21 screens on Core data |
| Versioned tariffs reflected in Driver | 5 | **1** | e2e |
| Disputes and refunds through the payment outbox | 5 | **1** | API + e2e |
| Fleet assignments, readiness, costs, departments | 3 | **1** | API + e2e |
| Energy design UI | 5 | **1** | e2e + axe |
| Asset register, work orders, inspections with findings | 4 | **1** | API + e2e |
| Client report (HTML/CSV) | 5 | **1** | API + e2e |
| Multi-brand ingestion (12 adapters, raw + normalised, dedupe) | 5 | **3** | Simulated payloads; no vendor accounts |
| Planned 200 kWac facility | 5 | **1** | Shown as planned, with no data |
| Driver live history, wallet, top-up, refund request | 3 | **1** | e2e |
| Invitations, memberships, deactivation, MFA rule | 5 | **1** | API tests (mock JWKS) |
| Interoperability scenarios A–E | 5 | **1** | `16-interoperability.md` |
| Staging deployment | 5 | **4** | Templates only (`deploy/`) |
| Native mobile builds | 5 | **5** | Not run |
