# Tropos Core (services/core-api)

**Purpose:** the one backend for every product. It provides:
- authentication and authorisation;
- organisation and jurisdiction isolation;
- the domain rules that need the database;
- the background engine;
- adapters to external systems.

**Start-up** (`src/server.ts`):
1. Validate the configuration; refuse unsafe production settings.
2. Open the database (PostgreSQL or PGlite) and apply migrations, verifying checksums.
3. Seed if `AUTO_SEED=on`; lock synthetic accounts outside demo.
4. Build the dependencies (`Deps`).
5. Start the HTTP app (`src/http/app.ts`) and, with `ENGINE=on`, the background engine.

## Request in five steps

`src/http/app.ts` (order of the pipeline) → a route in `src/modules` → `requireAuth`, `hasPerm`, `siteAllowed` → `db.tx(ctxFor(…))`, which
switches on row-level security → `audit()` in the same transaction. Rules that apps also need are in `packages/shared`; rules that
need the database in `src/services`. Why it is built this way: [2 · Architecture](../02-architecture.md).

## Modules (routes)

Every route is in the [API reference](../reference/api.md), with its file.

| Module | Area | Notes |
|---|---|---|
| `system.ts` | health, readiness, meta, capabilities, system health | `/healthz`, `/readyz` public |
| `auth.ts`, `identity.ts` | sign-in, sessions, `/v1/me`, invitations, users | dev login only in demo/test |
| `sites.ts`, `charging.ts`, `network.ts` | sites, sessions, chargers and commands, wallet, payments history | start rules: header of `charging.ts` |
| `csms.ts` | CitrineOS/OCPP ingestion, charger transactions | `services/csms.ts` |
| `payments.ts`, `recon-cases.ts`, `accounting.ts` | checkout, webhooks, refunds, daily reconciliation, reconciliation cases, disputes | §2.4 of the architecture page |
| `vehicles.ts`, `fleet.ts`, `planning.ts` | garage, consents, fleet readiness, schedules, depots | |
| `driver.ts` | notifications, push tokens, favourites, client errors | |
| `support.ts` | support cases, complaints and refund decisions | |
| `energy.ts`, `energy-services.ts`, `energy-import.ts`, `energy-onboarding.ts`, `energy-commissioning.ts`, `energy-reports.ts`, `portfolio-maintenance.ts` | Energy sites, performance, EV balance, devices, import and export, onboarding, commissioning, controlled reports, maintenance across the portfolio | [energy.md](energy.md) |
| `field.ts`, `field-diagnostics.ts`, `field-edge.ts` | visits, offline sync, delegations, equipment labels | [field.md](field.md) |
| `edge.ts` | gateways, enrolment, telemetry, health | [edge.md](edge.md) |
| `intelligence.ts` | the Copilot and its administration | [intelligence.md](intelligence.md) |
| `home-charging.ts`, `fleet-onboarding.ts` | a driver's own log; vehicle import and departments | |
| `ecosystem-reporting.ts`, `public-data.ts` | consented totals between products (off); public statistics | [docs/75](../../75-cross-product-reporting.md), [public-data](../../public-data/README.md) |
| `storage-reconcile.ts` | files without a record: review by two people before anything is deleted | |
| `assets.ts`, `maintenance.ts` | equipment, documents (upload), work orders, plans, inspections, warranty | |
| `reports.ts` | operator, host, national, grid and emissions reports (aggregates with suppression) | `services/aggregate.ts` |
| `admin.ts`, `platform.ts`, `saas.ts`, `regional.ts`, `integrations.ts` | organisations, approvals, support grants, incidents, jobs, subscriptions, territories, integration register | platform-scope permissions |
| `privacy.ts` | export, erasure, privacy preferences, retention sweep | |
| `transition.ts`, `transition-admin.ts` | Tropos Transition API; setting up countries and people | [transition.md](transition.md) |

## Services and infrastructure

| Path | Responsibility |
|---|---|
| `src/services/charging.ts` | session state machine, pricing (tariff version in force), capture via the outbox |
| `src/services/engine.ts`, `jobs.ts`, `handlers.ts`, `monitor.ts` | background engine; durable jobs (SKIP LOCKED, backoff, dead letters); health checks and alerts |
| `src/services/payments.ts` | payment outbox, provider calls, webhook processing |
| `src/services/energy-connectors.ts`, `energy-report.ts` | read-only vendor polling with quotas; client reports (HTML/PDF, CSV) |
| `src/services/transition-data.ts` | Transition observations, period inputs, year basis, release manifests |
| `src/services/aggregate.ts`, `disclosure.ts` | institutional aggregates with small-group suppression; what may be released between products |
| `src/services/messages.ts` | outgoing messages: encrypted secrets, retries, limits. Off until a provider is chosen |
| `src/services/edge-monitor.ts` | notices silent gateways |
| `src/services/intelligence.ts`, `ai-*.ts` | AI gateway ([intelligence.md](intelligence.md)) |
| `src/services/work-evidence.ts` | Which background work or connections need attention, and when each last succeeded ([docs/120](../../120-intelligence-of-every-product.md)) |
| `src/integrations/*` | adapters with simulators: charging, payments, energy vendors, vehicles ([08-integrations.md](../08-integrations.md)) |
| `src/auth/principal.ts` | identity verification, principal, `hasPerm`, `siteAllowed`, `ctxFor` |
| `src/db/*` | `db.ts` (tx/sys, RLS context), `identity.ts` (which login the API may use), `migrate.ts`, `seed.ts`, `bootstrap.ts`, `cli.ts` |
| `src/storage/*` | object storage (local, S3), malware scanner |
| `src/obs/log.ts` | redacted JSON logs |

## Roles and data

- **Roles:** every role (driver to platform_admin). The matrix is in [docs/57 §1](../../57-reference.md).
- **Data:** every table; see the [data dictionary](../reference/schema.md).

## Capabilities and limitations

**Implemented and tested:**
- isolation (API and RLS);
- idempotent money handling;
- reconciliation cases;
- audit sealing;
- background jobs;
- energy import;
- Transition integrity.

**Simulated:** chargers, payment provider, telematics, vendor feeds.

**Not built:** see the [register of open work](../../qa/remaining-developer-work.md).

## Configuration

One schema: `src/config.ts`. It is checked at start-up, and an unsafe combination stops the process with a sentence that says why.
Every setting with its default: [docs/57](../../57-reference.md); examples: `.env.example` (development), `deploy/*.env.example`.

## Tests

`services/core-api/test/*.test.ts`. Run:
- on PGlite with `npm test -w @tropos/core-api`;
- on PostgreSQL with `TEST_DATABASE_URL`.

The harness is in `test/helpers.ts`: a fresh migrated and seeded database per file, and a controllable clock (`advance`, `svc.tick`).

`npx vitest run test/<file>` in `services/core-api` runs one file. The harness: `h.req('GET', '/v1/…', { as: 'operator@example.invalid', body })` is a request, `h.deps.db.sys(…)` reads the database directly.

## Extending it safely

| To add | Do |
|---|---|
| **An endpoint** | A route in the module of its area: zod for the body, `queryParams` for the query, `arg` for path values; permission **and** site scope; `docs/api/openapi.yaml`; tests for success, wrong input, another organisation (404), nobody (401) |
| **A table** | A new migration: row-level security, policies for `tropos_app` and `tropos_system`, `schema_compat`, comments ([7 · Database §7.6](../07-database.md#76--migrations)) |
| **A background job** | A handler in `services/handlers.ts` that may run twice without harm; a schedule in `engine.ts` |
| **Something that moves money** | An idempotency key, a unique index as backstop, the outbox for the provider call, an unknown outcome that nobody repeats automatically |
| **A setting** | `config.ts` with a safe default, a refusal where it is dangerous, `npm run docs:generate` |
