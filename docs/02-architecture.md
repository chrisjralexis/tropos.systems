> **Historical (Phase 1).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Architecture and diagrams](handbook/02-architecture.md) in the [developer handbook](handbook/README.md).

# 4–5 · Architecture and repository structure

## System context

```mermaid
flowchart LR
  subgraph Clients
    D[Tropos Driver<br/>Expo iOS/Android/web]
    O[Tropos Operations<br/>web]
    E[Tropos Energy<br/>web]
  end
  subgraph Core[Tropos Core — modular monolith]
    API[Core API<br/>Hono · Node 22]
    DB[(PostgreSQL<br/>RLS per tenant)]
    API --- DB
  end
  subgraph Adapters[Integration adapters — interfaces in code]
    CH[Charging adapter<br/>sim.ocpp16 → CSMS/OCPP]
    PY[Payment provider<br/>pay.sandbox → regional PSP]
    VE[Vehicle telematics<br/>sim.oem → aggregator]
    EN[Energy ingestion<br/>synthetic → vendor APIs/Modbus]
  end
  D & O & E -->|HTTPS JSON /v1| API
  API --> CH & PY & VE & EN
  CH -.->|future| CSMS[CitrineOS / managed CPMS<br/>OCPP 1.6J / 2.0.1]
  CSMS -.-> CP[Chargers]
  EN -.->|future| INV[Inverters · BESS · meters]
  PY -.->|future| PSP[Payment provider]
```

Solid lines exist today. Dotted lines are future integrations that need
agreements, credentials and hardware (see [06-integrations.md](06-integrations.md)).

## Core API internals

```mermaid
flowchart TB
  R[Request] --> M1[correlation id · security headers · CORS · body limit · rate limit]
  M1 --> M2[auth: dev JWT or OIDC/JWKS → Principal<br/>memberships + permissions]
  M2 --> MOD{module}
  MOD --> S[sites] & C[charging: sessions, commands,<br/>wallet, refunds, support] & V[vehicles & consent] & EG[energy & work orders] & RP[reports] & AD[admin & audit]
  S & C & V & EG & RP & AD --> TX["db.tx(ctx): SET LOCAL ROLE tropos_app<br/>app.tenant_ids / app.user_id → RLS"]
  C --> AD2[audit_events append-only]
  C --> IDEM[idempotency_keys]
  C --> ADP[ChargingAdapter / PaymentProvider]
```

**Two layers of authorisation.** Every handler checks permissions in code
(`hasPerm`, `siteAllowed`). Every query then runs as the non-owner role
`tropos_app` with the caller's tenants set, so PostgreSQL row-level security
blocks cross-tenant rows even if a `WHERE` clause is forgotten. Both layers are
tested (`services/core-api/test/security.test.ts`).

**Integrated solar + EV.** `sites.energy_site_id` links a charging site to an
energy site. Driver users charge there, Operations sees the site's sessions
and the host's revenue, and Energy monitors the PV/BESS and recommends
charging windows. Recommendations are advisory: `controlEnabled` is false
everywhere.

## Phase 3 additions

```mermaid
flowchart LR
  subgraph Apps
    DRV[Driver<br/>OIDC+PKCE · keystore tokens] ; OPS[Operations<br/>staging hides prototypes] ; EN[Energy<br/>OIDC session]
  end
  IdP[(Managed IdP<br/>MFA via amr)] -- id token --> CORE
  Apps -- Tropos access token 15 min<br/>+ rotating refresh --> CORE[Core API]
  CORE --> PG[(PostgreSQL 16 + RLS<br/>sessions · jobs · rate limits · retention)]
  CORE --> OBJ[(Object storage<br/>local or S3, private, SSE)]
  CORE -- jobs --> J[monitor · retention · maintenance · reports · reconcile · energy.poll · push]
  PAY[Payment provider<br/>simulator] -- signed webhooks --> CORE
  VEN[Vendor APIs<br/>read-only, e.g. SolarEdge] -- poll --> CORE
  CORE -- redacted --> OBS[Logs · error reports · alerts]
```

* **Sessions:** the IdP proves identity once; Core issues its own short-lived access token bound to a
  revocable session row (logout and deactivation take effect immediately).
* **Jobs:** one PostgreSQL-backed queue (`jobs`) with de-duplication keys, retries, backoff and
  dead-letter alerts drives every scheduled task.
* **Integrations:** payments, vendors and vehicles each sit behind a read-only or provider-neutral
  contract (`src/integrations/*`); simulators implement the same contracts.

## Repository structure

```
apps/driver           Expo app (unchanged structure; src/data/live.ts = API seam)
apps/operations       prototype (public/operations.dc.html) + live console (public/live.*) + server.mjs
apps/energy           Vite/React monitoring foundation
services/core-api     src/{config,db,auth,http,modules,integrations}, test/
packages/shared       src/{units,provenance,geo,rbac,entitlements,schemas,api-types,domain/*,integrations/*,fixtures/*}
packages/api-client   typed fetch client
packages/design-tokens  colour, type, radii, provenance colours → RN + CSS variables
database/migrations   0001 identity/tenancy · 0002 charging · 0003 energy · 0004 telemetry · 0005 RLS
docs/                 this package; docs/adr for decisions
tests/e2e             Playwright suite across apps
```

## Technology decisions (validated in this session)

| Area | Choice | Why / validation |
|---|---|---|
| Repo | npm workspaces monorepo | One PR changes contract + API + clients atomically; Expo SDK 57 Metro resolves workspace packages (verified by web export) |
| Mobile | Expo SDK 57 / RN 0.86 (kept) | Existing working app; EAS for store builds |
| Web | React 19 + Vite 8 (Energy); Operations prototype kept, port to React/TS planned | Lightweight; same React as Driver |
| Backend | Node 22 + Hono 4 modular monolith | Small, typed, fast; runs anywhere (Replit, Render, Fly, containers). NestJS rejected as heavier than needed now (ADR-0002) |
| Database | PostgreSQL 16; PGlite for dev/tests | Same SQL & RLS in both — whole suite passes on each |
| Auth | Managed OIDC (e.g. Supabase Auth) in staging/prod; dev tokens only for synthetic accounts | Tropos never stores passwords; config refuses dev auth in production |
| Validation | zod 4 schemas shared by API and clients | One definition per request shape |
| Tests | Vitest, node:test, Playwright + axe | Run in CI |

Versions are pinned in `package-lock.json`. Hosting choices and costs are
**not yet validated against current price lists**; see [08-setup.md](08-setup.md#15--deployment-proposed--not-yet-provisioned)
and [12-plan.md](12-plan.md).

## Architecture decision records

See [adr/](adr/). Summary: ADR-0001 monorepo · 0002 modular monolith on Hono ·
0003 PostgreSQL with RLS, PGlite for dev · 0004 telemetry separated from
business records · 0005 adapters with simulators before vendors · 0006 OCPP via
an existing CSMS before building one · 0007 entitlements before billing ·
0008 provenance on every value.
