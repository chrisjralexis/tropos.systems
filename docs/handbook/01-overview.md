# 1 · Overview

## 1.1 · What Tropos is

Tropos, by REAP (Renewable Energy Asset Performance Ltd., Grenada), is one platform with five products that share a backend, an identity model and a data standard:

| Product | For | Main jobs |
|---|---|---|
| **Tropos Core** | every product | API, authentication, authorisation, PostgreSQL with row-level security, background engine, integration adapters |
| **Tropos Driver** | EV drivers (public and fleet) | find chargers, start and stop charging, pay (wallet or card), receipts, complaints, garage, privacy |
| **Tropos Operations** | charge-point operators, fleet managers, organisations, ministry analysts, site owners, REAP platform staff | chargers and sessions, refunds and disputes, tariffs, revenue and reconciliation; fleet readiness and schedules; organisation users; national aggregates; platform administration |
| **Tropos Energy** | owners and managers of solar and storage, O&M technicians | portfolio and site performance, data import, equipment, alarms, maintenance and inspections, client reports |
| **Tropos Transition** | ministries, utilities, regulators, statistics offices, regional institutions | submit, review, approve and publish national energy-transition data; indicators with coverage and uncertainty; NDC tracking; reports and regional comparison |

**Data honesty is a product rule, not a style preference** (ADR-0008, [docs/adr](../adr/)):
- an unknown value is `null` and renders as "—";
- every reading carries its source and freshness;
- synthetic data is labelled;
- a gap is never shown as zero.

## 1.2 · Repository structure

npm workspaces monorepo (`package.json`):

| Path | What | Key entry points |
|---|---|---|
| `services/core-api` | Tropos Core API (Node 22, Hono, zod) | `src/server.ts` (start-up), `src/http/app.ts` (pipeline), `src/modules/*.ts` (routes), `src/services/*.ts` (engine, charging, payments, jobs, Transition data), `src/integrations/*` (adapters), `src/db/*` (database, migrations, seed) |
| `apps/driver` | Tropos Driver (Expo SDK 57, React Native 0.86; iOS, Android, web) | `App.tsx`, `src/state/AppState.tsx`, `src/screens/*`, `src/state/useLiveDriver.ts` |
| `apps/operations` | Tropos Operations (React 19, Vite) + production server `server.mjs` | `src/OpsApp.tsx`, `src/live.ts`, `src/views/*`, `src/PlatformConsole.tsx`, `src/model/*` |
| `apps/energy` | Tropos Energy (React, Vite) + `server.mjs` | `src/EnergyApp.tsx`, `src/EnergyExtras.tsx` |
| `apps/transition` | Tropos Transition (React, Vite) + `server.mjs` | `src/TransitionApp.tsx`, `src/analytics.tsx`, `src/state.ts` |
| `packages/shared` | Domain model and rules shared by every app and the API: units, money, RBAC, capabilities, energy KPIs, Transition indicators, validation, synthetic fixtures | `src/index.ts`, `src/rbac.ts`, `src/capabilities.ts`, `src/domain/*`, `src/fixtures/*` |
| `packages/api-client` | Typed client and sign-in helpers (PKCE, refresh) | `src/index.ts`, `src/auth.ts` |
| `packages/design-tokens` | Brand tokens for mobile and web | — |
| `database/migrations` | Forward-only SQL migrations 0001–0034 (schema, RLS, triggers) | applied by `src/db/migrate.ts` with checksums |
| `tools/bff.mjs` | Backend-for-frontend helpers shared by the web servers (cookie session, CSRF, `/api` proxy) | — |
| `scripts/` | dev and demo runners, database backup/restore/verify, preflight, smoke tests, doc generators, secret scan | `demo.mjs`, `dev-all.mjs`, `db-*.sh`, `backup-drill.mjs`, `gen-*.ts` |
| `tests/e2e` | Playwright browser tests for every app | `playwright.config.ts` |
| `deploy/` | Dockerfile, compose templates for staging and smoke tests, environment templates (nothing provisioned) | `Dockerfile`, `compose.staging.yml` |
| `design/` | Original Tropos design prototypes (the established design system) (reference for visuals; do not redesign) | — |
| `docs/` | This handbook, ADRs, OpenAPI, security inventories, evidence, phase reports | `docs/handbook/README.md` |

## 1.3 · Technology stack

| Layer | Choice | Why (ADRs in [docs/adr](../adr/)) |
|---|---|---|
| Language | TypeScript everywhere (strict) | One domain model shared by API and apps (`packages/shared`) |
| API | Node 22, Hono, zod | Small, fast, standard Request/Response; zod validation gives 400s with field paths |
| Database | PostgreSQL 16 with row-level security; **PGlite** (Postgres compiled to WASM) for demo, Replit and tests | Isolation enforced by the database as well as the API; one SQL dialect everywhere |
| Web apps | React 19 + Vite; small Node servers (`server.mjs`) for strict CSP, cookie sessions and a same-origin API proxy | No tokens in browser storage; design prototypes ported faithfully |
| Mobile | Expo SDK 57 / React Native 0.86 (read the versioned Expo docs before changing Driver code) | One codebase for iOS, Android and web |
| Identity | Managed OIDC provider (authorization code + PKCE) in staging/production; dev tokens in demo/test only | Tropos never stores passwords |
| Tests | Vitest (API, shared, Driver), node:test (web apps), Playwright + axe (browser, accessibility), PostgreSQL 16 in CI | See [05-development.md §5](05-development.md#5--testing-strategy) |
| CI | GitHub Actions (`.github/workflows/ci.yml`): checks; API on PostgreSQL 16 as a non-superuser; Docker build and container smoke; browser e2e | — |

## 1.4 · Responsibilities between the parts

- **Core decides; apps present.**
  - Prices, tax, session state, coverage and indicator values are computed in Core or `packages/shared`.
  - Apps never recompute money or indicators from partial data.
  - Apps map API shapes to view models in small, tested modules: `apps/operations/src/model/*`, `apps/driver/src/state/liveMapping.ts`.
- **Shared rules live once.** Units, money, RBAC, capabilities, energy KPIs and Transition methods are in `packages/shared`. Never duplicate them in an app (AGENTS.md).
- **Capabilities switch whole subsystems off** per deployment: the API answers 503 `capability_disabled` and the apps hide the feature ([docs/52](../52-capabilities.md), generated matrix in [docs/57](../57-reference.md)).
- **Transition is separate by design.**
  - It has its own membership model (jurisdictions, not organisations).
  - It is off in every commercial profile.
  - No data flows into it from charging, payments or private Energy clients.
