# 1 · Overview

## 1.1 · What Tropos is

Tropos, by REAP (Renewable Energy Asset Performance Ltd., Grenada), is one platform. Its products share a backend, an identity model and a data standard:

| Product | For | Main jobs |
|---|---|---|
| **Tropos Core** | every product | API, authentication, authorisation, PostgreSQL with row-level security, background engine, integration adapters |
| **Tropos Driver** | EV drivers (public and fleet) | find chargers, start and stop charging, pay (wallet or card), receipts, complaints, garage, privacy |
| **Tropos Operations** | charge-point operators, fleet managers, organisations, ministry analysts, site owners, REAP platform staff | chargers and sessions, refunds and disputes, tariffs, revenue and reconciliation; fleet readiness and schedules; organisation users; national aggregates; platform administration |
| **Tropos Energy** | owners and managers of solar and storage, O&M technicians | portfolio and site performance, data import, equipment, alarms, maintenance and inspections, client reports |
| **Tropos Transition** | ministries, utilities, regulators, statistics offices, regional institutions | submit, review, approve and publish national energy-transition data; indicators with coverage and uncertainty; NDC tracking; reports and regional comparison |
| **Tropos Field** (alpha) | technicians and engineers on site; supervisors and customers in Energy | visits, offline records, evidence, review, delegated access to a customer's installation |
| **Tropos Edge** (laboratory alpha) | installations with a gateway | reads equipment, stores and delivers readings; cannot write to equipment |
| **Tropos Intelligence** (off) | users of Energy | explains results that were already calculated, in Tropos's own words |
| **Corporate website** (<https://tropos.systems>) | visitors | describes the products and how far each capability is |

Each has a [product guide](README.md#products). Versions of each component: `release/compatibility.json`.

**Data honesty is a product rule, not a style preference** (ADR-0008, [docs/adr](../adr/)):
- an unknown value is `null` and renders as "—";
- every reading carries its source and freshness;
- synthetic data is labelled;
- a gap is never shown as zero.

## 1.2 · Repository structure

npm workspaces monorepo (`package.json`). The folders are here; every source file with what it is for is in the [codebase map](reference/codebase-map.md):

| Path | What | Key entry points |
|---|---|---|
| `services/core-api` | Tropos Core API (Node 22, Hono, zod) | `src/server.ts` (start-up), `src/http/app.ts` (pipeline), `src/modules/*.ts` (routes), `src/services/*.ts` (engine, charging, payments, jobs, Transition data), `src/integrations/*` (adapters), `src/db/*` (database, migrations, seed) |
| `apps/driver` | Tropos Driver (Expo SDK 57, React Native 0.86; iOS, Android, web) | `App.tsx`, `src/state/AppState.tsx`, `src/screens/*`, `src/state/useLiveDriver.ts` |
| `apps/operations` | Tropos Operations (React 19, Vite) + production server `server.mjs` | `src/OpsApp.tsx`, `src/live.ts`, `src/views/*`, `src/PlatformConsole.tsx`, `src/model/*` |
| `apps/energy` | Tropos Energy (React, Vite) + `server.mjs` | `src/EnergyApp.tsx`; one file per area (`Reports.tsx`, `Commissioning.tsx`, `Maintenance.tsx`, `FieldWork.tsx`, `EdgeConnectivity.tsx` …) |
| `apps/transition` | Tropos Transition (React, Vite) + `server.mjs` | `src/TransitionApp.tsx`, `src/dashboard.tsx`, `src/regional.tsx`, `src/governance.tsx`, `src/state.ts` |
| `apps/field` | Tropos Field Mobile (React, Vite; installable web app) + `server.mjs` | `src/FieldApp.tsx`, `src/offline.ts` |
| `apps/website` | Corporate website: static, no scripts | `src/content.mjs`, `build.mjs` |
| `services/edge-agent` | Tropos Edge agent and synthetic simulator (Node 22, SQLite) | `src/cli.ts`, `src/agent.ts`, `src/queue.ts` |
| `packages/edge-protocol` | Contract between gateway and Core: messages, signing, decoding | `src/index.ts` |
| `packages/ui-web` | Design System 2.0 components for the web applications | `src/index.tsx`, `src/ui.css`; showcase at `/design-system.html` in Operations |
| `packages/shared` | Domain model and rules shared by every app and the API: units, money, RBAC, capabilities, energy KPIs, Transition indicators, validation, synthetic fixtures | `src/index.ts`, `src/rbac.ts`, `src/capabilities.ts`, `src/domain/*`, `src/fixtures/*` |
| `packages/api-client` | Typed client and sign-in helpers (PKCE, refresh) | `src/index.ts`, `src/auth.ts` |
| `packages/design-tokens` | Every colour, size and space, for mobile and web | `src/index.ts` (source), `tokens.css` (generated) |
| `database/migrations` | Forward-only SQL migrations (schema, RLS, triggers). Number ranges are reserved per area in [docs/98 §1](../98-field-edge-contracts-and-plan.md#1-migration-allocation-register), so numbers have gaps | applied by `src/db/migrate.ts` with checksums |
| `tools/bff.mjs` | Backend-for-frontend helpers shared by the web servers (cookie session, CSRF, `/api` proxy) | — |
| `tools/edge-ingress.mjs` | The only public route for gateways in a deployment | — |
| `scripts/` | dev and demo runners, database backup/restore/verify, preflight, smoke tests, doc generators, release checks, secret scan | `demo.mjs`, `dev-all.mjs`, `preflight.mjs`, `db-*.sh`, `backup-drill.mjs`, `gen-*.ts` |
| `release/` | The required checks and the compatibility manifest (component versions, schema, API hash) | `required-checks.json`, `compatibility.json` |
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
| Edge agent | Node 22, built-in SQLite, Modbus TCP (read only) | Same language and contract package as Core ([ADR-0010](../adr/0010-tropos-edge.md)) |
| Tests | Vitest (API, shared, Driver, Edge), node:test (web apps, scripts), Playwright + axe (browser, accessibility), PostgreSQL 16 in CI | See [05-development.md §5](05-development.md#5--testing-strategy) |
| CI | GitHub Actions: eight required jobs (`release/required-checks.json`), plus native builds and a Windows start-up check when relevant files change | See [09-deployment.md §9.4](09-deployment.md#94--ci-githubworkflowsciyml) |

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
