> **Historical (Phase 3).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Onboarding: first day and first week](handbook/12-onboarding.md) in the [developer handbook](handbook/README.md).

# 29 · Developer onboarding guide

> **Superseded for current status (Phase 5.5, 3 Dec 2026).** This document is kept as the record of when it was written. For current status, read [62-developer-handover.md](62-developer-handover.md) and the feature-readiness matrix in [63-feature-readiness.md](63-feature-readiness.md).

For a competent TypeScript developer new to Tropos. Allow half a day to work through it.

## 1 · What Tropos is
Three applications on one API, for Grenada's EV and renewable-energy ecosystem:
**Driver** (Expo/React Native: drivers charge and pay), **Operations** (React web: charge operators,
fleets, hosts, government), **Energy** (React web: solar/storage asset management). **Core**
(`services/core-api`, Hono + PostgreSQL) holds all data and rules. Read `docs/01-overview.md` and
`docs/02-architecture.md` first.

## 2 · Repository map
```
apps/driver        Expo SDK 57 app (demo mode on fixtures, live mode on Core)
apps/operations    React/TS console + small Node server (CSP, staging hardening)
apps/energy        React/TS (Vite) asset-management app
services/core-api  API: src/modules (routes), src/services (jobs, engine), src/integrations (contracts + simulators), test/
packages/shared    domain types, zod schemas, RBAC, fixtures, methodologies — never duplicate in an app
packages/api-client typed client + PKCE/session helpers used by all apps
database/migrations SQL migrations (0001–0008), applied in order
docs/              this documentation; docs/api/openapi.yaml is enforced by a contract test
scripts/           dev-all, db backup/restore/verify, load test, staging smoke, secret scan
deploy/            Dockerfile and staging compose template (not provisioned)
```

## 3 · Run it (demo profile)
```bash
npm install
node scripts/dev-all.mjs          # Core :4000, Energy :5174, Operations :3000 (synthetic data)
npm run web -w tropos-driver       # Driver in the browser (demo fixtures)
EXPO_PUBLIC_TROPOS_API_URL=http://127.0.0.1:4000 npm run web -w tropos-driver   # Driver on Core
```
Sign in with the synthetic accounts listed on `http://localhost:3000/start.html` (demo only).

## 4 · Test it
```bash
npm run check                      # secret scan, typecheck, unit + API tests (PGlite)
TEST_DATABASE_URL=postgres://owner:pw@host/db npm test -w @tropos/core-api   # real PostgreSQL (non-superuser!)
npm run e2e:prepare && npm run test:e2e                                       # Playwright
STAGING_SMOKE_DATABASE_URL=postgres://… node scripts/staging-smoke.mjs        # staging profile
```

## 5 · Rules of the house (AGENTS.md)
* Every new endpoint: zod-validated input, permission check, RLS context, audit for changes, an
  `openapi.yaml` entry, and a **cross-tenant negative test**.
* Unknown values are `null` and render as "—"; every reading carries source and freshness.
* Money is integer minor units; financial and audit rows are never deleted.
* No real equipment, payment or vendor connection without an authorised test plan. Equipment control
  stays disabled.
* Never commit secrets or real personal data; fixtures use `@example.invalid`.
* Don't redesign the Driver/Operations visuals.

## 6 · Key concepts
* **Profiles:** demo / staging / production with startup guards (`docs/20-environments.md`).
* **Auth:** IdP token → `POST /v1/auth/session` → Tropos access (15 min) + rotating refresh token.
  Permissions come from memberships (`packages/shared/src/rbac.ts`).
* **Two-layer authorisation:** code checks (`hasPerm`, `siteAllowed`) + PostgreSQL RLS (`db.tx(ctx)`).
  `db.sys` bypasses RLS and must only be used with explicit ownership checks.
* **Jobs:** `deps.jobs.enqueue(type, payload, { dedupeKey })`; handlers in `src/services/handlers.ts`.
* **Integrations:** add a provider by implementing the contract in `src/integrations/<domain>/types.ts`.

## 7 · Where to start
Pick a backlog item from `docs/11-backlog.md` (Phase 3 status) or `docs/26-feature-status.md` (OUT
items). Good first tasks: Operations UI for payment reconciliation (API ready), vendor-connection
management UI (API ready).

## 8 · Phase 4 orientation

| Area | Where |
|---|---|
| Platform administration (least privilege, approvals, grants, incidents, audit seals) | `services/core-api/src/modules/platform.ts`, `src/services/security.ts` |
| Regional configuration (versioned territories) | `src/modules/regional.ts`, docs/47 |
| Energy technical services, KPIs, reports | `src/modules/energy-services.ts`, `packages/shared/src/domain/kpis.ts`, `src/services/energy-report.ts` |
| Huawei northbound client | `src/integrations/energy/huawei.ts`, docs/45 |
| CSMS layer (OCPP-J ingestion, reconciliation, CitrineOS adapter) | `src/integrations/charging/ocpp.ts`, `src/services/csms.ts`, `src/integrations/charging/citrineos.ts`, docs/48 |
| Accounting journal, chargebacks | `src/modules/accounting.ts`, `src/modules/payments.ts` |
| SaaS subscriptions and usage | `src/modules/saas.ts`, docs/49 |
| Operations console screens | `apps/operations/src/PlatformConsole.tsx` |
| Energy inspections and warranty UI | `apps/energy/src/Inspections.tsx` |
| Driver navigation rules | `apps/driver/src/state/navigation.ts` |
| Deployment | `deploy/`, `build.mjs`, docs/42 |
| Scripts | `scripts/ocpp-sim.mjs`, `scripts/perf-scale.mjs`, `scripts/verify-native-config.mjs`, `scripts/container-smoke.mjs` |

**Two guards to know:**
- **Privileged database calls:** every new `db.sys(` must be reviewed and recorded in `docs/security/privileged-paths.json`. A test enforces this.
- **Migrations:** must never be edited after they have run. The runner records checksums and fails on drift outside development and test.
