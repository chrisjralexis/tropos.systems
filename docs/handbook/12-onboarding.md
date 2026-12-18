# 12 · Onboarding: first day and first week

Goal: a professional developer can make a safe, reviewed change by the end of week one, without reading the history of the AI development sessions.

## 12.1 · First-day checklist

- [ ] **Access.** You have access to the GitHub repository and the latest tested branch (see [README](README.md)). Read `AGENTS.md`, which holds the repository rules.
- [ ] **Install and check.** Node 22; then `npm install` and `npm run check`. It must pass on a clean clone; if not, that is the first bug to report.
- [ ] **Run the ecosystem.** Run `npm run demo` and open http://localhost:3000/start.html.
- [ ] **Walk four journeys** in the Experience Centre:
  - a Driver charging session and its receipt;
  - Operations: an unknown payment outcome resolved through a reconciliation case;
  - Energy: a site's performance with gaps;
  - Transition: submission → review → publication, then the report card.
- [ ] **Read** [1 · Overview](01-overview.md), [2 · Architecture](02-architecture.md) and the [diagrams](03-diagrams.md).
- [ ] **Read** [6 · Security model](06-security.md) §6.6, the reviewer checklist you will be held to.
- [ ] **Trace one request end to end:**
  1. In the Driver, start a session; find `POST /v1/sessions` in the [API reference](reference/api.md).
  2. Read `modules/charging.ts` (its header lists the rules in order), then `services/charging.ts`.
  3. Find the tables in the [data dictionary](reference/schema.md): `charging_sessions`, `payments`, `ledger_entries`.
- [ ] **Run one API test file** and read it: `npx vitest run services/core-api/test/charging.test.ts` (from `services/core-api`).
- [ ] **Know what is not real.** Every integration is simulated or contract-tested only ([8 · Integrations](08-integrations.md)), and no environment is deployed.

## 12.2 · First-week plan

| Day | Focus | Outcome |
|---|---|---|
| 1 | Checklist above | Running ecosystem; mental model of the five products |
| 2 | **Core and data.** Read [7 · Database](07-database.md) and the data dictionary for your area; run the API suite on PostgreSQL 16 ([04 §4.7](04-local-setup.md)); read `isolation-matrix.test.ts` and `privileged-paths.json` | You can explain how a request becomes RLS-scoped SQL, and when `db.sys()` is allowed |
| 3 | **Your product.** Read the product guide ([products/](README.md#products)) and its screen → code → API table; run its browser tests (`npx playwright test tests/e2e/<product>.spec.ts --trace off` after `npm run e2e:prepare`) | You can locate any screen's code and endpoints |
| 4 | **A small change, end to end.** Pick an item from [11 · Technical debt](11-technical-debt.md) marked 2–6 h, or a reviewer-approved bug. Write the test first; update OpenAPI and the docs; run `npm run check` | A draft PR with tests and green CI |
| 5 | **Operations and release.** Read [9 · Deployment](09-deployment.md), [docs/66](../66-release-candidate.md) (stacked PRs, consolidation) and [docs/64](../64-risk-register.md); run `node scripts/backup-drill.mjs` against a local PostgreSQL | You know how a release, a rollback and a restore work, and which risks are open |

## 12.3 · People and decisions

- **Product and commercial decisions** (providers, pilots, pricing, who holds which role) belong to REAP; see [13 · Launch prerequisites §2](13-launch-prerequisites.md#2--decisions-required-from-reap).
- **Design.** Preserve the established Tropos design system (`design/`, `docs/handbook/14-design-language.md`). Raise visual changes before making them.
- **Institutions (Transition).** Nothing has been agreed with any government or regional body. Do not imply otherwise in code, data or copy.
