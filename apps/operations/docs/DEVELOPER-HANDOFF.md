> **Historical (prototype, November 2026).** Describes the first Operations prototype, not the application in this folder. Current: [product guide](../../../docs/handbook/products/operations.md).

# Developer handoff | Tropos Operations
**Version 0.1.0 — 29 November 2026 | REAP Charge / Grenada-first**

## Executive assessment

The uploaded project is a set of Claude Design documents, not a conventional React project. The highest-level export and nested `design_handoff_tropos_driver/` contain different versions; the root Operations document is the correct latest source (228 KB). The standalone HTML's component script matches that root source exactly. The PDF is a static screenshot of the fleet overview, useful as a visual reference. Root Driver and Foundations are provided as design references. Existing GitHub troposEVapp main already implements Driver as Expo/React Native; do not merge or replace its screens with the HTML design. Confirm shared data contracts with its developer.

Operations contains 8 role views and 27 navigation entries (including the future Energy view). The architecture uses a custom x-dc template, `DCLogic` class and generated support.js to evaluate templates and mount React. There is no package manifest, real API, server, auth, database or integration in the original export. This handoff provides a static Node server, local React/assets, and a Replit run configuration. No major design change was made. Original business case, uploaded documents, duplicate design folders, screenshot exports and unrelated uploads are intentionally excluded. Sample email addresses use example.invalid; confirm all names, sites, prices and organisations are fictional/authorized before sharing. Several proposed locations are marked live in the fixtures: not verified real-world charger availability.

### Current readiness

| Area | Status | Evidence / limitation |
|---|---|---|
| Visual design | Retained | 8 role sections, existing layout and branding, responsive CSS intended |
| UI workflows | Implemented as prototype logic | Filters, role navigation, confirmations, toasts, modals, exports and local test progress |
| Fleet data | Simulated | Van IDs and EV IDs inconsistent; stale readings shown but no real telemetry |
| Organisation switching | Simulated | Header name changes, not tenant data; no access enforcement |
| Charger control | Simulated | Timer, local status overrides, offline/failed-command messages; no OCPP endpoint or actual command |
| Refund/support | Simulated | Local case state and toast; no payment/refund provider, messaging or ticket system |
| CSV/PDF | UI logic | CSV constructed from fixtures; formula-escape protection added. PDF invokes print dialog. Browser tests still required. |
| Audit | Simulated | Client-side array, example actor and timestamp; resets on reload |
| Storage | In browser only | Test ticks in localStorage; operational changes reset on reload |
| Authentication/security | Not implemented | Role tabs let anyone switch to any role. Demo read-only HTTP server, no protected API |
| Integration | Not implemented | No live OEM, driver identity, billing, EVSE, utility, payment or notification connection |
| QA | Partial | HTTP smoke tests; browser interaction suite not yet confirmed in target host |

## Role-level screen inventory

| Role | Screens | Backend needed |
|---|---|---|
| Fleet manager | Overview, Vehicles, Vehicle readiness, Charging schedule, Roles & data access, Depot, Cost analytics | Fleet, vehicle, driver assignment, telemetry timestamps, depot and schedule services |
| Charge operator | Overview, Chargers, Sessions, Refunds & disputes, Support inbox, Tariffs, Revenue | Site & EVSE registry, sessions, command queue, tariffs, payments, support, metrics |
| Organisation/government | Portfolio, Departments & budget, Users & access | Tenant membership, departments, budgets, site scope |
| Ministry/national | National overview, Decarbonisation report, Grid impact | Aggregated reporting, emission factors, privacy thresholds, versioned methodology |
| Site owner | Site performance | Site-scoped reporting, statements, contractual revenue share |
| Tropos admin | Organisations, System health, Audit log | Platform health/incident alerts, admin authorization, immutable audit, tenant provisioning |
| Fleet driver (operations) | My vehicle, Privacy notice | Assignment, consent, data rights, restricted vehicle-view access |
| Energy orchestration | Energy flow | Future, no real dispatch or energy-device integration |

**Existing design tags (MVP/POST-MVP/FUTURE) are not implementation promises.** Decide exact functional MVP before coding; keep these views as accessible design reference.

## Proposed technical architecture — decision to validate in sprint 0

- Maintain existing Expo Driver app independently and port Operations to React + TypeScript, with reusable design tokens and components. Establish app routing, browser back and deep links, keyboard/ARIA, responsive breakpoints, error/loading/empty states.
- PostgreSQL with a managed service (e.g., Supabase) or equivalent; separate dev/staging/prod databases, migrations, seed fixtures, audit trail, backups. Do not use the browser as the source of truth.
- User identity via managed authentication; invitation-only staging, MFA for privileged users, tenant membership and site/department grants validated server-side on every request. A ministry user gets aggregated outputs, not fleet-driver identity/location unless expressly authorized.
- Versioned REST API shared by Driver and Operations. Service-layer validation, transaction integrity, rate limits, idempotency, error taxonomy, correlation IDs and tests.
- Evaluate a supported OCPP CSMS or existing vendor API before implementing an OCPP gateway. Verify vendor/model, OCPP 1.6J/2.0.1 support and security profiles with actual hardware. Keep persistent charger transport separate from web frontend hosting. Queue command states submitted/accepted/rejected/timeout/completed; do not infer success until verified.
- Use payment-provider-hosted tokenization, sandbox only initially; charge/refund idempotency and signed webhook verification; never store card numbers/CVV. Separate financial reconciliation and audit. Review Grenada payment-provider availability with REAP.
- OEM telemetry via consented vendor authorization; no OEM credentials in Tropos, scoped/revocable access, server-side encrypted secrets, clear source/observedAt/freshness and explicit unavailable values. Driver rollout must comply with vendor terms and privacy requirements.
- Reporting: XCD as initial transaction currency (minor units integer), currency conversion display separated from charged/settled currency, timestamp UTC + Grenada local display, configurable jurisdiction/locale/timezone/tax, factor and tariff versioning. Validate FX/VAT policy and local tax assumptions with advisers. Keep Grenada-first without hard-coding country into record identifiers.
- Deployment candidate: Replit for demo/development; production frontend/managed cloud plus appropriate always-on gateway for OCPP. Production choices depend on budget, provider contracts and reliability tests. Environments separate; no production secrets in Replit demos.

### Data model starter (conceptual, not a deployed schema)

- tenants(id, legal_name, territory, currency, timezone)
- users(id, auth_subject); memberships(user_id, tenant_id, role); site_grants, department_grants
- sites(tenant_id, id, location); chargers(site_id, charger_id, protocol, last_seen_at); connectors(charger_id, connector_no, power_kw, status)
- vehicles(tenant_id, id, external_ref); assignments(vehicle_id, driver_id, valid_from, valid_to); telemetry(vehicle_id, observed_at, received_at, source, soc, consent_id)
- sessions(tenant_id, connector_id, vehicle_ref nullable, started_at, ended_at, meter_start, meter_stop, kwh, tariff_version_id, status); tariffs/versions
- charge_commands(tenant_id, charger_id, command_type, requested_by, idempotency_key, state, timestamps, provider_ref)
- payments(session_id, amount_minor, currency, provider_ref, status); refunds(payment_id, amount_minor, reason, actor, state)
- support_cases(tenant_id, category, state); case_events; statements; budget allocations
- privacy_consents(subject_id, purpose, scope, granted_at, revoked_at); audit_events(tenant_id, actor, action, target, correlation_id, occurred_at)
- reporting_factors(version, territory, effective_from, source); aggregated report history

Every tenant-scoped table must enforce tenant identity at storage/API layers. Define constraints, FK and indexes, RLS where appropriate, retention/deletion, and access audit. Use opaque IDs and avoid personal data in logs.

### Candidate API contracts (shape, not implemented)
- GET /v1/me, /v1/tenants, /v1/sites, /v1/chargers, /v1/sessions, /v1/vehicles
- GET /v1/vehicles/{id}/telemetry : source, observedAt, receivedAt, freshness, value (nullable)
- POST /v1/chargers/{id}/commands : command, idempotencyKey; returns commandId, state; GET /v1/commands/{id}
- POST /v1/sessions/{id}/refunds : amountMinor, currency, reason, idempotencyKey
- GET/POST /v1/support/cases, GET /v1/audit-events (scoped)
- GET /v1/reports, POST /v1/reports/jobs : period, reportType, tenantScope
- POST /v1/consents/revoke ; provider webhooks authenticated separately.
- Real API never trusts tenant ID, role or money amount based solely on UI input.

## Beta stages and release gates

A — UX demo: simulated data only; invite testers through controlled access, test 18 built-in cases and record feedback. No production credentials. Owner approves scope and sample data.

B — functional sandbox: genuine login, real tenant-isolated fixture database, core operator/fleet read/write workflows, persistent logs, simulator test sessions, test exports. Test cross-tenant access negatively, permissions, corruption/duplicate requests, offline and retry. No real charger or money.

C — hardware pilot: only after B, one lab/authorized charger with explicit protocol, commands, transaction recovery, meter validation, network loss tests, safe rollback and logs. Payment test mode after reconciliation. Ensure fail-safe local operation and on-site supervision. Confirm applicable data/privacy and contractual requirements before real data.

D — controlled commercial release: security and privacy review; backup restore, observability, incident response, support/ownership runbooks, payment and integration reconciliation, accessibility, sign-off and user consent.

## Hiring and delivery
Hire a senior full-stack engineer familiar with React/TypeScript/PostgreSQL, SaaS tenancy, auth, CI and cloud services; obtain an OCPP specialist for hardware phase, not a generic front-end contractor attempting live charger control. Start with paid audit/time-box, not a full fixed bid based only on screens.
Deliverable 1: technical architecture and incremental migration proof of concept with design parity.
Deliverable 2: real staging auth/tenant permissions, CRUD, migrations and tests.
Deliverable 3: end-to-end simulator test, audit log and operator/fleet flows.
Deliverable 4: staged beta, bug triage, runbook, handover and acceptance report.
Hardware phase separately priced/scoped. No developer receives owner passwords. Owner controls repo, cloud accounts, identity and billing. Use branch reviews; require IP/third-party license terms and confidentiality in written contract. Do not send developer actual business-case uploads unless required and authorized.
