# Tropos — Caribbean energy & mobility platform (REAP Ltd.)

Monorepo for the Tropos ecosystem, **release candidate 1.0.0-rc.1** (branch `release/1.0`, not yet merged or deployed). Five products share a backend, an identity model and a data standard:

| Product | What it is |
|---|---|
| **Driver** | EV charging app |
| **Operations** | Charging network, fleet, organisations, ministry and platform administration |
| **Energy** | Solar and storage asset management |
| **Transition** | Energy-transition MRV for governments and regional institutions |
| **Tropos Core** | The shared backend, including Tropos Intelligence (an AI gateway with hard budgets, **off** by default) |

> **Status: development sandbox.** Three kinds of data, never mixed:
> 1. **Public reference statistics (real).** World Bank indicators for 14 Caribbean countries (dataset version 2026-11-11), each with its source, licence and year. Shown in Transition → Public data when an approved snapshot is loaded ([docs/public-data](docs/public-data/README.md)).
> 2. **Synthetic operational scenarios.** Every organisation, charger, payment, vehicle, energy site and Transition submission is fictional. Chargers, payments, vehicle telematics and inverter feeds are **simulated**.
> 3. **Authorised live operational data.** Future, and disabled: nothing is connected to real equipment or money, and no environment is deployed.
> **Current status, readiness gates and outstanding external dependencies: [docs/00-current-status.md](docs/00-current-status.md)** (authoritative).

**New here? Start with the [developer handbook](docs/handbook/README.md)** and its [first-day checklist](docs/handbook/12-onboarding.md).

| Path | What | Run (port) |
|---|---|---|
| `services/core-api` | Tropos Core API — Node 22, Hono, PostgreSQL/PGlite | `npm run dev:api` (4000) |
| `apps/driver` | Tropos Driver — Expo SDK 57 / React Native 0.86 (iOS, Android, web) | `npm run dev:driver` (8081, web) |
| `apps/operations` | Tropos Operations — operators, fleets, organisations, ministry, site owners, platform admins | `npm run dev:operations` (5175 dev; 3000 production server) |
| `apps/energy` | Tropos Energy — solar and storage asset management | `npm run dev:energy` (5174) |
| `apps/transition` | Tropos Transition — energy-transition MRV for governments | `npm run dev:transition` (5176) |
| `packages/shared` | Domain model and rules: units, money, RBAC, capabilities, energy KPIs, Transition indicators, fixtures | — |
| `packages/api-client` | Typed client and sign-in helpers used by every app | — |
| `packages/design-tokens` | Brand tokens shared by mobile and web | — |
| `apps/website` | Corporate website: static, built not for publication by default | `npm run build -w @tropos/website` |
| `database/migrations` | PostgreSQL schema with row-level security (0001–0052) | `npm run db:migrate` |
| `docs/` | [Handbook](docs/handbook/README.md), ADRs, OpenAPI, runbooks, historical phase reports | [docs/README.md](docs/README.md) |

## Quick start

```sh
nvm use 22            # Node 22+
npm install
npm run demo          # everything; open http://localhost:3000/start.html (Tropos Experience Centre); Ctrl+C stops it
npm run dev           # Core API :4000 · Energy :5174 · Transition :5176 · Operations :3000 (no Driver)
```

- **No database needed for development.** The API runs on embedded **PGlite** (PostgreSQL compiled to WASM) and seeds synthetic data on start. Set `DATABASE_URL` to use PostgreSQL.
- **Sign-in in the sandbox** uses synthetic accounts such as `operator@example.invalid`, `energy.manager@example.invalid` and `transition.viewer@example.invalid`. Full list: [handbook §4.4](docs/handbook/04-local-setup.md#44--synthetic-demonstration-accounts).
- **More detail** (running each app separately, configuration, PostgreSQL, Replit and port conflicts): [docs/handbook/04-local-setup.md](docs/handbook/04-local-setup.md).

## Quality gates

```sh
npm run check         # secret scan, vendored-asset and documentation checks, typecheck (all workspaces), unit and API tests
npm run e2e:prepare   # build the web apps and the Driver web exports
npm run test:e2e      # Playwright: Driver, Energy, Operations, Transition, accessibility
npm run docs:generate # regenerate docs/57 and the handbook's reference pages after schema, API or client changes
```

CI (`.github/workflows/ci.yml`) runs all of the above, plus:
- the API suite on PostgreSQL 16 as a non-superuser, so row-level security is genuinely enforced;
- backup and restore drills;
- a container smoke test.

## Ground rules

1. The release candidate is `release/1.0` (draft PR #26 → `main`); `main` is not yet updated. Changes go through reviewed PRs; the merge and release sequence is in [docs/79 §12](docs/79-release-manifest-and-consolidation.md#12-exact-merge-and-release-sequence-c92-supersedes-10). Current state: [docs/00-current-status.md](docs/00-current-status.md).
2. Never commit secrets, `.env`, real customer, driver or energy data, or the confidential business case.
3. Never display a reading without its source and freshness; unknown is "—".
4. No real charger, inverter, battery, vehicle or payment connection without a written, authorised integration-test plan ([docs/06](docs/06-integrations.md)).
5. Equipment control (`energy.control`) is disabled platform-wide by design.

## Ownership and licence

This repository is publicly visible but **not open source**. No licence is granted: every `package.json` declares `"UNLICENSED"`, and the code, designs and documentation belong to REAP. Any licence (open source or commercial) is REAP's decision; the wording of this notice is for REAP to confirm. Third-party dependencies keep their own licences ([docs/sbom/licences.md](docs/sbom/licences.md)).

Security issues: see [SECURITY.md](SECURITY.md); please report privately.
