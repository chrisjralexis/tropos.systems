# 2 · Architecture

The diagrams are in [03-diagrams.md](03-diagrams.md). This page explains the structure and the reasons behind it. Decisions with alternatives considered are recorded as ADRs in [docs/adr](../adr/): monorepo, modular monolith, PostgreSQL RLS, telemetry, adapters and simulators, OCPP/CSMS, entitlements, provenance, Field, Edge, and how AI is used.

## 2.1 · A modular monolith (ADR-0002)

Tropos Core is **one deployable API** with modules per domain (`services/core-api/src/modules/*.ts`), not microservices.

**Why:**
- A small team can run it.
- Transactions span domains where money or charging need them; for example, session completion, capture and the ledger happen in one database.
- PostgreSQL row-level security gives isolation without a network boundary.

**How it is organised:**
- Each module has one `registerX(app, deps)` function.
- Routes are thin: validate with zod, check permissions, call a service or SQL inside `db.tx(ctx)`, audit, and return a DTO from `packages/shared`.
- Domain rules that the apps also need live in `packages/shared`.
- Rules that need the database live in `services/core-api/src/services`.

## 2.2 · Request path

1. **Web servers** (`apps/*/server.mjs`, `tools/bff.mjs`) handle each browser request first:
   - they serve the built app with a strict CSP;
   - they keep the refresh token in an HttpOnly cookie, and complete sign-in at the identity provider on the server;
   - they proxy `/api/*` to Core with the in-memory access token.
2. **Driver** calls Core directly with its token, held in the platform secure store.
3. **Edge gateways** sign each request with their own key. In a deployment they reach Core through `tools/edge-ingress.mjs`, which passes four paths and nothing else.
4. **Core pipeline** (`http/app.ts`; the order matters): correlation id and access log → security headers → capability gate → CORS → body limits → rate limits → authentication (principal) → `no-store` → module routes.
5. **Authorisation in two layers:**
   - the handler checks `hasPerm` and `siteAllowed` (`auth/principal.ts`), giving a clear 403 or 404;
   - then `db.tx(ctx)` sets the caller's tenant list, and PostgreSQL RLS filters every query.
   - `db.sys()` bypasses RLS and is allowed only in reviewed places, listed with a count per file in `docs/security/privileged-paths.json`. A test fails if a file gains an unreviewed call.

## 2.3 · Background engine (`services/engine.ts`)

Runs on one replica (`ENGINE=on`) or as a separate worker. On each tick it:
- advances charging sessions (`services/charging.ts`);
- drains the payment outbox;
- emits simulator heartbeats (simulation only);
- runs durable jobs (`services/jobs.ts`).

**Durable jobs** (`services/jobs.ts`):
- they include monitoring, retention, notifications, scheduled reports, maintenance plans and webhook processing;
- they use a database queue with `FOR UPDATE SKIP LOCKED`, exponential backoff and dead-lettering;
- they are safe with several workers.

**Why an engine:** session progress, captures and retries must not depend on someone polling an endpoint.

## 2.4 · Money: correctness rules

| Rule | Where it is enforced |
|---|---|
| Amounts are integer minor units plus an ISO currency. Different currencies are never added together | `packages/shared` money helpers; Operations `model/finance.ts` |
| A mutation runs at most once per idempotency key: claim → execute → record | `modules/common.ts` `idempotent`; table `idempotency_keys` |
| What is created in this database alone (visits, work orders, service delegations, inspections, findings, maintenance plans, report schedules, instruments) keeps its key in the same transaction, so that no outcome is ever unknown | `modules/common.ts` `createOnce` |
| Provider calls happen after the business transaction commits (outbox) and are retried idempotently | `payment_operations`, `services/payments.ts` |
| One payment per session, one charge debit per session, one top-up credit per payment, one active session per driver | unique indexes (migration 0021) |
| An unknown external outcome (`outcome_unknown`) is never retried automatically. It is surfaced for reconciliation, resolved only on provider evidence by a second person, and applied once | `modules/recon-cases.ts`, migration 0033 |
| Webhooks are signature-checked, replay-protected and de-duplicated | `modules/payments.ts`, `payment_webhooks` |
| Receipts are numbered gap-free per organisation and year | `receipt_sequences` |

## 2.5 · Telemetry and energy data (ADR-0004, ADR-0008)

- **Raw before normalised.** Raw vendor payloads go to `telemetry_raw`. Normalisers (`integrations/energy/vendors.ts`) turn them into 15-minute UTC kWh intervals in `energy_intervals`, each with its source and quality.
- **Imports never hide gaps or overwrite measurements.** CSV imports (`modules/energy-import.ts`) keep empty cells missing. Hourly data is stored as *calculated* quarters. A meter reset becomes a missing interval. An import never overwrites measured data.
- **KPIs are computed in the site's time zone and never extrapolated over gaps.**

## 2.6 · Simulators and adapters (ADR-0005)

**Every external system sits behind an interface with a simulator that honours the same contract:**
- charging: `integrations/charging/simulator.ts`, `ocpp.ts`, `citrineos.ts`;
- payments: `integrations/payments/sandbox.ts`;
- energy vendors: `integrations/energy/*`;
- vehicles: `integrations/vehicle/*`.

**Switching to a live adapter:**
- needs a capability set to `live`;
- needs an integration register entry at "Approved for production" ([docs/57 §3](../57-reference.md));
- and production refuses everything else.

**Equipment control** (`energy.control`) is disabled platform-wide by design. The Edge agent can only read.

## 2.7 · Tropos Transition (separate model)

- Jurisdictions, systems (electricity boundaries) and agencies replace organisations.
- `transition_members` holds the roles viewer, contributor, reviewer and publisher. The database enforces the workflow, immutability and separation of duties with triggers (from migration 0027), not only the API.
- Indicators are computed in `packages/shared/src/domain/transition.ts` from declared coverage:
  - a missing system or technology makes a national figure unavailable, never understated;
  - uncertainty uses worst-case intervals.
- A publication writes a release manifest in the same transaction; the database computes and checks its hash.
- See [products/transition.md](products/transition.md).

## 2.8 · Field, Edge and Intelligence

| Decision | Consequence for a developer | More |
|---|---|---|
| **Field has no backend of its own** (ADR-0009) | Visits hang under the existing work order. Access to a customer's installation is a *delegation* with an end date, never membership | [Field guide](products/field.md) |
| **Offline work is a list of operations** | Each has an id and the version it was based on. Core answers applied, duplicate, conflict, rejected or quarantined. Nothing is last-write-wins | same |
| **Edge reads and delivers; it cannot write** (ADR-0010) | At-least-once delivery, idempotent storage, an acknowledgement that names what was kept. Losses are counted, never hidden | [Edge guide](products/edge.md) |
| **The AI chooses, Tropos writes** (ADR-0011) | A model returns ids of statements that Tropos wrote from evidence. Its text is never shown. External AI is off | [Intelligence guide](products/intelligence.md) |

## 2.9 · Configuration and profiles

**Settings:** one zod schema, `services/core-api/src/config.ts`. Every setting is listed in [docs/57 §4](../57-reference.md).

**Profiles:**
- `TROPOS_ENV` is development, test, staging or production;
- `DEPLOYMENT_PROFILE` is demo, sandbox, beta_staging, energy_production, operations_production or full_production.
- Together they decide the capability defaults.

**Production refuses at start-up:**
- simulation and seeding;
- dev sign-in and weak secrets;
- synthetic data in reports;
- unverified integrations;
- a missing upload scanner.

## 2.10 · Data flows between the products

**Model.**
- Every product reads and writes through Tropos Core, which enforces organisation isolation (row-level security) and permissions.
- No product reads another product's database tables directly.
- **No data moves automatically between organisations or to an external institution.**

| Flow | Exists today? | What moves | Authorisation |
|---|---|---|---|
| Energy → Operations | **Yes**, same organisation | Operations' Energy view reads the organisation's own energy sites (`/v1/energy/sites`) | `energy.read` in that organisation; RLS |
| Driver → Operations | **Yes** | Charging sessions, payments and support cases at an operator's **own** sites reach that operator; disputes route to the site operator | `sessions.read`, `support.manage`, `payments.*` in the operator organisation; drivers see only their own records |
| Operations national and emissions reports | **Yes**, aggregated | Charging energy, sessions and avoided emissions by territory and parish; Energy generation by territory | `reports.aggregate` (ministry and utility analysts); groups under the minimum size are suppressed; no driver or client identities |
| Field → Energy | **Yes** | Visits, evidence and measurements appear with the installation, its work orders and reports | Records belong to the customer; a provider sees them only under a delegation in force |
| Edge → Energy | **Yes** (synthetic only) | Readings of mapped equipment, kept with source `edge` | The gateway's own installation |
| Energy, Operations → Transition | **Built, off** (`CROSS_PRODUCT_REPORTING`) | Suppressed totals per month, only from organisations that consented ([docs/75](../75-cross-product-reporting.md)) | Consent of each organisation, a contributor, and an approved method (OA-22) |
| Energy → Transition | **No** other flow | Transition uses only datasets **submitted and published by agencies** (docs/69) | Would need an institution's request, a data agreement and REAP approval |
| Operations → Transition | **No** | Same as above. Network statistics are "network data, not national statistics" | Same as above |

**Rules for any future flow:**
- **Aggregate before sharing.** Never individual drivers, vehicles or commercially sensitive client figures. Apply suppression for small groups.
- **Opt in per organisation.** No sharing because a workflow is technically possible; it needs a REAP decision and a data agreement.
- **Keep provenance.** Source, period, method and freshness travel with the figures (ADR-0008).
- **Institutional publication stays in Transition's workflow:** contributor → reviewer → approver → publisher.

**Shared identifiers and units:**
- organisations: `tenants.id`;
- sites: `sites.id` for charging, `energy_sites.id` for energy, linked by `sites.energy_site_id`;
- money: minor units plus an ISO currency, never mixed in a sum;
- energy: kWh; capacity: kW / kWp;
- timestamps: ISO 8601 UTC in the API; local periods in the organisation's or territory's zone (Phase 6.4).
