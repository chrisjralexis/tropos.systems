# Tropos developer handbook

**This is the authoritative, current reference for engineers.** It replaces reconstructing the system from the phase reports. Where a topic is covered in depth elsewhere, the handbook links to one place and says so.

Status on 3 December 2026 (Phase 6.3, branch `feature/tropos-phase6.3-handover`):
- **Data:** operational data is all synthetic. Since Phase 6.7, real public reference statistics (World Bank, licence-checked per indicator) can be loaded into demo and QA databases; they are kept apart from synthetic records ([docs/public-data](../public-data/README.md)).
- **Integrations:** chargers, payments, telematics and inverter feeds are simulated; none is connected to real equipment or money.
- **Release:** nothing is merged to `main`; the 14 stacked pull requests are described in [docs/66 §6](../66-release-candidate.md).

## Start here

| If you are… | Read |
|---|---|
| New to the project (day 1) | [12 · Onboarding: first day and first week](12-onboarding.md) → [1 · Overview](01-overview.md) → [4 · Local setup](04-local-setup.md) |
| Changing code | [5 · Development workflow, conventions and testing](05-development.md), then the product guide |
| Touching security, money or data access | [6 · Security model](06-security.md) and [7 · Database](07-database.md) before you start |
| Preparing a deployment | [9 · Deployment and operations](09-deployment.md) |
| Looking for a screen's code or an endpoint | [Products](#products), [client → API map](reference/client-api-map.md), [API reference](reference/api.md) |

## Contents

1. [Overview: ecosystem, repository, technology, responsibilities](01-overview.md)
2. [Architecture: how the parts fit and why](02-architecture.md)
3. [Diagrams (Mermaid): ecosystem, identity, isolation, charging, reconciliation, solar, maintenance, Transition, data flows, deployment, backup](03-diagrams.md)
4. [Local setup, configuration and running the ecosystem](04-local-setup.md)
5. [Development workflow, coding conventions, debugging and testing](05-development.md)
6. [Security model](06-security.md)
7. [Database: structure, isolation, audit, migrations, retention, synthetic data](07-database.md)
8. [External integrations: status, prerequisites and the path to verification](08-integrations.md)
9. [Deployment, backup and operations](09-deployment.md)
10. [Troubleshooting](10-troubleshooting.md)
11. [Technical debt and outstanding development](11-technical-debt.md)
12. [Onboarding: first-day checklist and first-week plan](12-onboarding.md)
13. [Commercial launch prerequisites](13-launch-prerequisites.md)
14. [Design language](14-design-language.md)

### Products

| Product | Guide |
|---|---|
| Tropos Core (API, engine, database) | [products/core.md](products/core.md) |
| Tropos Driver (mobile app) | [products/driver.md](products/driver.md) |
| Tropos Operations (charging network, fleet, organisations, ministry, platform) | [products/operations.md](products/operations.md) |
| Tropos Energy (solar and storage assets) | [products/energy.md](products/energy.md) |
| Tropos Transition (energy-transition MRV for governments) | [products/transition.md](products/transition.md) |

### Generated reference (never edited by hand; `npm run check` fails when out of date)

| Reference | Generated from |
|---|---|
| [Data dictionary](reference/schema.md) | the schema after all migrations (`scripts/gen-schema-docs.ts`) |
| [API reference](reference/api.md) | `docs/api/openapi.yaml` and the route registrations (`scripts/gen-api-docs.ts`) |
| [Client → API map](reference/client-api-map.md) | client source files (`scripts/gen-client-map.ts`) |
| [Roles × permissions, profiles × capabilities, integration register, settings](../57-reference.md) | `packages/shared`, `services/core-api/src/config.ts` (`scripts/gen-reference.ts`) |

Regenerate all of them with `npm run docs:generate`; check them with `npm run docs:check`.

## Single sources of truth

Other documents may summarise these topics, but they must link here rather than restate them.

| Topic | Authoritative document |
|---|---|
| Current architecture | [02-architecture.md](02-architecture.md) and [03-diagrams.md](03-diagrams.md) |
| Feature readiness (with evidence) | [docs/63-feature-readiness.md](../63-feature-readiness.md) |
| Remaining risks | [docs/64-risk-register.md](../64-risk-register.md) |
| Release candidate and consolidation of the pull requests | [docs/66-release-candidate.md](../66-release-candidate.md) |
| Deployment instructions | [docs/67-deployment-runbook.md](../67-deployment-runbook.md), summarised in [09-deployment.md](09-deployment.md) |
| Commercial launch prerequisites | [13-launch-prerequisites.md](13-launch-prerequisites.md) |
| Design language (colours, type, patterns) | [14-design-language.md](14-design-language.md); tokens in `packages/shared/src/design-tokens.ts` |
| Decisions required from REAP | [13-launch-prerequisites.md §2](13-launch-prerequisites.md#2--decisions-required-from-reap) |
| Roles, permissions, capabilities, settings | [docs/57-reference.md](../57-reference.md) (generated) |
| Schema | [reference/schema.md](reference/schema.md) (generated) |
| API contract | [docs/api/openapi.yaml](../api/openapi.yaml), rendered in [reference/api.md](reference/api.md) |

**Historical documents.** The phase reports (`docs/phase*-*.md`) and the numbered documents marked *Historical* in [docs/README.md](../README.md) record decisions and evidence at the time. Keep them for audit, but do not treat them as current.
