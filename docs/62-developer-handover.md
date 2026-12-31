> **Historical (Phase 5.5).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [the developer handbook](handbook/README.md) in the [developer handbook](handbook/README.md).

# 62 · Developer handover index (authoritative; updated Phase 6, 3 Dec 2026)

**Start here.** This page is the single entry point to the codebase. It names one authoritative document per topic and states the current facts. Older phase reports remain as history. Where they disagree with this page, this page and the documents it links are current. Documents superseded for status carry a banner saying so.

**What Tropos is:** one platform with four applications on a shared Core API.

- **Tropos Driver:** EV drivers, mobile.
- **Tropos Operations:** charge-point operators, fleets, government and platform administration, web.
- **Tropos Energy:** solar and storage owners, managers and technicians, web.
- **Tropos Transition** (Phase 6): energy-transition and climate intelligence for governments, utilities, regulators and regional institutions, web. Capability `transition_mrv`, off outside demo. See [69](69-tropos-transition.md).

Everything runs on synthetic data. Chargers, payments and vehicle telemetry are simulated. Live charging, live payments and equipment control are **disabled**.

## 1 · Architecture and code

| Topic | Authoritative source | Current facts |
|---|---|---|
| Architecture | [02-architecture.md](02-architecture.md), [adr/](adr/) (ADR-0001 to ADR-0008) | Modular monolith: one Core API (Hono, Node 22+) with PostgreSQL 16 and row-level security. Three front ends. Adapters and simulators for every external system (ADR-0005). Provenance on every reading (ADR-0008) |
| Repository structure | This page §2 | npm-workspaces monorepo |
| Data model and schema | [03-data-model.md](03-data-model.md), `database/migrations/` | 27 forward-only migrations (0001–0027; 0026 energy record kinds, 0027 Tropos Transition). Never edit an applied migration; add a new one. Run `npm run db:preflight` before upgrading |
| Migration history | [18-merge-sequence.md](18-merge-sequence.md) (which PR added which) | 0021 transaction integrity · 0022 vehicle privacy · 0023 payer read · 0024 per-channel provenance · 0025 driver favourites (Phase 5.5) |
| API | `docs/api/openapi.yaml` (contract-tested), [04-api.md](04-api.md) | 178 paths. `test/contract.test.ts` fails if a route is missing from the spec |
| Authentication and sessions | [20-environments.md](20-environments.md), [05-security-privacy.md](05-security-privacy.md) | OIDC (managed IdP, not provisioned), Tropos BFF cookie sessions, refresh rotation with reuse detection, MFA required for privileged roles. Dev sign-in exists only in demo and test |
| Roles and permissions | [57-reference.md](57-reference.md) §1 (generated from code; `npm run check` fails if stale) | 12 roles. Enforced twice: `hasPerm`/`siteAllowed` in the API, and PostgreSQL RLS (60 tables; Tropos Transition isolates by jurisdiction membership, not tenant). Platform administrators never see customer data without a time-limited, approved support grant |
| Privileged database paths | `docs/security/privileged-paths.json` (test-enforced) | Every `db.sys(` (RLS bypass) is counted per file. A new one fails CI until it is reviewed and recorded |

## 2 · Repository map

```
apps/driver        Expo SDK 57 (React Native + web). Demo mode (design samples) and live mode (Core API)
apps/operations    React + Vite console; /prototype/ holds the original design (hidden in staging/production)
                   public/start.html is the Experience Centre (demo profile only)
apps/energy        React + Vite Energy application
apps/transition    React + Vite Tropos Transition application (port 5176)
services/core-api  Hono API, engine (session simulator tick), CSMS ingest, jobs worker
  src/modules/     one file per domain (charging, energy, fleet, support, …) · common.ts: idempotency, audit, local periods
  src/services/    charging lifecycle, CSMS ingest, energy connectors, jobs
  src/integrations adapters: charging (simulator / CitrineOS), payments (simulator / provider-neutral), vendors
  test/            Vitest suites (PGlite by default; PostgreSQL with TEST_DATABASE_URL)
packages/shared    domain types, zod schemas, methodologies, money, local periods. Never duplicate these in an app
packages/api-client typed client used by all three apps
packages/design-tokens
database/migrations forward-only SQL
deploy/            Dockerfile, compose (smoke, staging), production env example
scripts/           demo, smoke tests, backup/restore, load and scale tests, reference generator
tests/e2e/         Playwright (Operations, Energy, Driver demo and live)
```

## 3 · Running, testing and demonstrating

| Topic | Authoritative source | Current facts |
|---|---|---|
| Local development | [08-setup.md](08-setup.md) §12 | `npm install`, then `npm run demo`, then open `http://localhost:3000/start.html` |
| Demonstrations | [demo-guide.md](demo-guide.md) | Nine demonstrations mapped to Experience Centre journeys. `npm run demo:smoke` checks every link |
| Testing | [09-testing.md](09-testing.md), [phase5.5-progress.md](phase5.5-progress.md) §8 | Gate: `npm run check`. Core on PostgreSQL: `TEST_DATABASE_URL=… npx vitest run --no-file-parallelism` in `services/core-api`. Browser: `npm run e2e:prepare && npx playwright test --trace off` |
| CI | `.github/workflows/ci.yml` | Four jobs: checks (secrets, types, unit, SBOM, audit, native config); API on PostgreSQL 16 (RLS, backup drill, production-profile and staging smoke); Docker image and container smoke; browser e2e |
| Mobile builds | [08-setup.md](08-setup.md) §14, [55-driver-maps-offline.md](55-driver-maps-offline.md) | EAS configuration exists. **No APK or IPA has been built or tested on a device.** `scripts/verify-native-config.mjs` checks the permission allow-list |
| Replit | [08-setup.md](08-setup.md) §13 | Unverified since Phase 3 |

## 4 · Configuration, hosting and deployment

| Topic | Authoritative source | Current facts |
|---|---|---|
| Environment variables and flags | [57-reference.md](57-reference.md) §4 (generated from `config.ts`) | Every setting with its type and default |
| Deployment profiles and capabilities | [52-capabilities.md](52-capabilities.md), [57-reference.md](57-reference.md) §2 | `energy_production` runs Energy live with charging, payments and wallets **off**. Start-up guards refuse unsafe combinations (`config.test.ts`, `profile-smoke.mjs`) |
| Hosting | [59-hosting-architecture.md](59-hosting-architecture.md), [43-infrastructure-costs.md](43-infrastructure-costs.md) | Recommended: one server with containers, managed PostgreSQL 16 (point-in-time recovery), private storage and a second provider for the copies. **Nothing is provisioned** |
| Deployment and rollback | [42-deployment.md](42-deployment.md), `deploy/` | One image for API, worker and web. Migrations run before traffic switches. Rollback means the previous image plus additive migrations |
| Backup and restore | [58-operations-runbook.md](58-operations-runbook.md) §1–3 | `db-backup.sh`/`db-restore.sh`/`db-verify.sh` and object backups. The drill passed on 3 Dec 2026 (database and files) |
| Incident response | [58-operations-runbook.md](58-operations-runbook.md) §5, [19-privacy.md](19-privacy.md) | Severity levels, first actions and breach notification. Alert destinations are not provisioned |
| Performance | [50-performance.md](50-performance.md), [phase5.5-progress.md](phase5.5-progress.md) §8 | Local only: 338 req/s, 0 errors, at 25 concurrent clients on one process. **No production capacity is claimed** |

## 5 · Security

Authoritative sources:
- [25-security-review.md](25-security-review.md);
- [41-engineering-audit.md](41-engineering-audit.md);
- [phase5.5-progress.md](phase5.5-progress.md) §1–2;
- [64-risk-register.md](64-risk-register.md).

**Controls in place, all tested:**
- tenant isolation in the API and in RLS (`isolation-matrix.test.ts`, `security-audit.test.ts`);
- per-user privacy of personal vehicles and payments (0022, 0023);
- claim-first idempotency, safe across API instances;
- one active session per driver and per connector, enforced by the database;
- per-charger CSMS serialisation across instances (advisory lock, R-01 resolved);
- financial uniqueness backstops (one payment per session, one charge debit, one top-up credit);
- redacting logs;
- shared rate limits;
- webhook HMAC with a replay window;
- upload quarantine with ClamAV;
- delete protection on financial and audit records;
- a privileged-path inventory.

**Testing so far:** internal testing only. The security tests are written by the same team that wrote the code. **An independent penetration test has not been done.** It is required before a closed beta that involves real people's money or personal data.

## 6 · Integrations and external services

| System | Status | Authoritative source |
|---|---|---|
| Charging (OCPP via CitrineOS) | Adapter and ingest built. Simulator only. **Live charging disabled.** Hardware-in-the-loop test not done | [48-csms-integration.md](48-csms-integration.md), [24-ocpp-csms.md](24-ocpp-csms.md) |
| Payments | Provider-neutral layer and simulator. **No provider connected.** Receipts say "sandbox, not a tax invoice" | [21-payments.md](21-payments.md) |
| Solar and storage (Huawei FusionSolar and others) | Connectors built and tested against recorded or fake responses. Pilot plan written, not performed | [45-huawei-fusionsolar.md](45-huawei-fusionsolar.md), [56-huawei-pilot-plan.md](56-huawei-pilot-plan.md), [22-vendor-integrations.md](22-vendor-integrations.md) |
| Vehicle telematics | Labelled simulator only | [23-telematics.md](23-telematics.md) |
| Maps and routing | Configurable providers. No licensed basemap | [55-driver-maps-offline.md](55-driver-maps-offline.md) |
| Identity provider, secret manager, error reporting, alerting, push | Interfaces exist; nothing provisioned | [20-environments.md](20-environments.md) |
| Verification levels for every integration | — | [54-integration-register.md](54-integration-register.md), [57-reference.md](57-reference.md) §3 |

Rule: no real equipment or payment connection without an authorised integration-test plan ([06-integrations.md](06-integrations.md)).

## 7 · Status, debt and what comes next

| Topic | Authoritative source |
|---|---|
| Feature readiness (six categories, with evidence) | [63-feature-readiness.md](63-feature-readiness.md) |
| Risk register | [64-risk-register.md](64-risk-register.md) |
| Technical debt | [63-feature-readiness.md](63-feature-readiness.md) §Debt |
| Phase 6 roadmap (stages, skills, hours, costs) | [65-phase6-roadmap.md](65-phase6-roadmap.md) |
| Phase 6 progress and completion report | [phase6-progress.md](phase6-progress.md), [phase6-completion-report.md](phase6-completion-report.md) |
| Release candidate RC-1, upgrade preflight, reviewer checklist | [66-release-candidate.md](66-release-candidate.md) |
| Deployment on REAP accounts (`cli.mjs verify`, provider matrix) | [67-deployment-runbook.md](67-deployment-runbook.md) |
| Energy pilot programme (4 weeks) | [68-energy-pilot-programme.md](68-energy-pilot-programme.md) |
| Tropos Transition specification, Grenada pilot concept, CARICOM roadmap | [69-tropos-transition.md](69-tropos-transition.md) |
| Driver native testing (TestFlight, Android internal track) | [70-driver-native-testing.md](70-driver-native-testing.md) |
| Phase 5.5 completion report | [phase5.5-completion-report.md](phase5.5-completion-report.md) |
| Merge sequence | [18-merge-sequence.md](18-merge-sequence.md) |

## 8 · Repository rules (from AGENTS.md)

- Run `npm run check` before committing.
- Add tests with every behaviour change, including a cross-tenant negative test for any new endpoint.
- Keep `docs/api/openapi.yaml` in step with the routes.
- Unknown values are `null` and render as "—". Every reading carries its source and freshness. Missing telemetry is never shown as zero.
- Never commit secrets, `.env` files, or real personal, customer or energy data. Fixture emails use `example.invalid`.
- Equipment control stays disabled.
- Preserve the established Driver and Operations visual direction.
