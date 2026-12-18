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
| `energy.ts`, `energy-services.ts`, `energy-import.ts`, `energy-onboarding.ts` | Energy sites, performance, EV balance, devices, import and export, onboarding checklist | |
| `assets.ts`, `maintenance.ts` | equipment, documents (upload), work orders, plans, inspections, warranty | |
| `reports.ts` | operator, host, national, grid and emissions reports (aggregates with suppression) | `services/aggregate.ts` |
| `admin.ts`, `platform.ts`, `saas.ts`, `regional.ts`, `integrations.ts` | organisations, approvals, support grants, incidents, jobs, subscriptions, territories, integration register | platform-scope permissions |
| `privacy.ts` | export, erasure, privacy preferences, retention sweep | |
| `transition.ts` | Tropos Transition API | [transition.md](transition.md) |

## Services and infrastructure

| Path | Responsibility |
|---|---|
| `src/services/charging.ts` | session state machine, pricing (tariff version in force), capture via the outbox |
| `src/services/engine.ts`, `jobs.ts`, `handlers.ts`, `monitor.ts` | background engine; durable jobs (SKIP LOCKED, backoff, dead letters); health checks and alerts |
| `src/services/payments.ts` | payment outbox, provider calls, webhook processing |
| `src/services/energy-connectors.ts`, `energy-report.ts` | read-only vendor polling with quotas; client reports (HTML/PDF, CSV) |
| `src/services/transition-data.ts` | Transition observations, period inputs, year basis, release manifests |
| `src/services/aggregate.ts` | institutional aggregates with small-group suppression |
| `src/integrations/*` | adapters with simulators: charging, payments, energy vendors, vehicles ([08-integrations.md](../08-integrations.md)) |
| `src/auth/principal.ts` | identity verification, principal, `hasPerm`, `siteAllowed`, `ctxFor` |
| `src/db/*` | `db.ts` (tx/sys, RLS context), `migrate.ts`, `seed.ts`, `bootstrap.ts`, `cli.ts` |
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

**Not built:** see [11-technical-debt.md](../11-technical-debt.md).

## Tests

`services/core-api/test/*.test.ts`. Run:
- on PGlite with `npm test -w @tropos/core-api`;
- on PostgreSQL with `TEST_DATABASE_URL`.

The harness is in `test/helpers.ts`: a fresh migrated and seeded database per file, and a controllable clock (`advance`, `svc.tick`).
