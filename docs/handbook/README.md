# Tropos developer handbook

**New here? Begin with [the first day](12-onboarding.md).** This is the current technical reference for engineers. It explains how the system is built and how to change it
safely. Where a topic is covered in depth elsewhere, the handbook links to that one place.

| Question | Answer |
|---|---|
| What is the state today: version, what is merged, what is waiting? | [docs/00-current-status.md](../00-current-status.md). The handbook does not repeat it, so that the two cannot disagree |
| Is anything live? | Only static pages: the website and a [public demonstration](../115-public-demonstration.md) with recorded, invented data. No product is deployed, no equipment or money is connected, and all operational data is synthetic. Public reference statistics (World Bank) can be loaded in demo and test databases, and are kept apart ([docs/public-data](../public-data/README.md)) |
| Which document wins? | Code and generated references, then this handbook and docs/00, then everything else. Documents marked *Historical* are evidence, never instructions |

## Start here

| If you are… | Read |
|---|---|
| New to the project (day 1) | [12 · Onboarding: first day and first week](12-onboarding.md). It names what to read next |
| Taking Tropos over as a professional developer | [111 · Takeover package](../111-developer-takeover-package.md): the job, the way to staging in order, the first 30 days |
| Changing code | [5 · Development workflow, conventions and testing](05-development.md), then the product guide |
| Touching security, money or data access | [6 · Security model](06-security.md) and [7 · Database](07-database.md) before you start |
| Looking for work | [15 · What to work on next](15-developer-pathway.md) |
| Writing an integration | [8 · External integrations §8.3](08-integrations.md#83--building-and-testing-an-integration) |
| Preparing a deployment | [9 · Deployment and operations](09-deployment.md) |
| The owner of the platform | [16 · Technical ownership](16-technical-ownership.md), [takeover package](../111-developer-takeover-package.md), [handover report](../qa/phase-c10.4-report.md) |
| Looking for a screen's code, a file or an endpoint | [Codebase map](reference/codebase-map.md), [Products](#products), [client → API map](reference/client-api-map.md), [API reference](reference/api.md) |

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
11. [Technical debt: findings of the last review, what was corrected, what remains](11-technical-debt.md)
12. [Onboarding: first day, first week, every procedure in one table](12-onboarding.md)
13. [Commercial launch prerequisites](13-launch-prerequisites.md)
14. [Design language](14-design-language.md)
15. [What to work on next: a prioritised way through the open work](15-developer-pathway.md)
16. [Technical ownership: accounts, access, people who come and go](16-technical-ownership.md)
17. [Editorial guide: how Tropos and REAP write for the public](17-editorial-guide.md)

### Products

| Product | Guide |
|---|---|
| Tropos Core (API, engine, database) | [products/core.md](products/core.md) |
| Tropos Driver (mobile app) | [products/driver.md](products/driver.md) |
| Tropos Operations (charging network, fleet, organisations, ministry, platform) | [products/operations.md](products/operations.md) |
| Tropos Energy (solar and storage assets) | [products/energy.md](products/energy.md) |
| Tropos Transition (energy-transition MRV for governments) | [products/transition.md](products/transition.md) |
| Tropos Field (service work on site) | [products/field.md](products/field.md) |
| Tropos Edge (read-only gateway) | [products/edge.md](products/edge.md) |
| Tropos Intelligence (off; synthetic only) | [products/intelligence.md](products/intelligence.md) |
| Corporate website (<https://tropos.systems>) | [products/website.md](products/website.md) |

Every guide answers the same questions: purpose, workflows, code, API, data, rules, permissions, tests, configuration, integration status, limitations, and how to extend it safely.

### Generated reference (never edited by hand; `npm run check` fails when out of date)

| Reference | Generated from |
|---|---|
| [Data dictionary](reference/schema.md) | the schema after all migrations (`scripts/gen-schema-docs.ts`) |
| [API reference](reference/api.md) | `docs/api/openapi.yaml` and the route registrations (`scripts/gen-api-docs.ts`) |
| [Client → API map](reference/client-api-map.md) | client source files (`scripts/gen-client-map.ts`) |
| [Codebase map](reference/codebase-map.md): every source file and what it is for | the first comment of each file (`scripts/gen-codebase-map.ts`) |
| [Roles × permissions, profiles × capabilities, integration register, settings](../57-reference.md) | `packages/shared`, `services/core-api/src/config.ts` (`scripts/gen-reference.ts`) |

Regenerate all of them with `npm run docs:generate`; check them with `npm run docs:check`.

## Single sources of truth

Other documents may summarise these topics, but they must link here rather than restate them.

| Topic | Authoritative document |
|---|---|
| Current state, versions, readiness | [docs/00-current-status.md](../00-current-status.md) |
| Outstanding engineering work | [docs/qa/remaining-developer-work.md](../qa/remaining-developer-work.md) (register) |
| Decisions and actions that only the owner can take | [docs/qa/owner-action-register.md](../qa/owner-action-register.md) |
| Architecture | [02-architecture.md](02-architecture.md), [03-diagrams.md](03-diagrams.md); reasons in [docs/adr](../adr/) |
| Release procedure; versions | [docs/96](../96-release-governance-and-procedure.md); [docs/97](../97-versioning-and-release-policy.md); components in `release/compatibility.json` |
| Checks a change must pass | `release/required-checks.json` and `.github/workflows/ci.yml` |
| Deployment and operations | [docs/67](../67-deployment-runbook.md), [docs/58](../58-operations-runbook.md), summarised in [09-deployment.md](09-deployment.md) |
| Integrations: evidence level; steps to switch one on | `packages/shared/src/integration-register.ts` ([docs/82](../82-api-guide-and-integration-register.md)); [docs/95](../95-integration-activation-register.md) |
| Risks | [docs/64-risk-register.md](../64-risk-register.md), updated by the [C.8 register](../qa/c8-readiness-and-risk-registers.md) |
| Commercial launch prerequisites | [13-launch-prerequisites.md](13-launch-prerequisites.md) |
| Words for the public | [17-editorial-guide.md](17-editorial-guide.md) |
| Design language | [14-design-language.md](14-design-language.md); values in `packages/design-tokens/src/index.ts` |
| Roles, permissions, capabilities, settings | [docs/57-reference.md](../57-reference.md) (generated) |
| Schema | [reference/schema.md](reference/schema.md) (generated) |
| API contract | [docs/api/openapi.yaml](../api/openapi.yaml), rendered in [reference/api.md](reference/api.md) |

**Historical documents.** The phase reports (`docs/phase*-*.md`) and the numbered documents marked *Historical* in [docs/README.md](../README.md) record decisions and evidence at the time. Keep them for audit, but do not treat them as current.
