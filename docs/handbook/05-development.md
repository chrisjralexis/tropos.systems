# 5 · Development workflow, conventions, debugging and testing

## 1 · Workflow

1. **Branch.** Branch from the latest tested branch, not `main`. Name it `feature/<topic>`.
2. **Write the regression test first** when fixing a confirmed defect, and see it fail.
3. **Make the change in the right layer.**
   - Shared rules go in `packages/shared`.
   - Database rules go in a new migration: never edit an applied or pushed one.
   - API routes go in `services/core-api/src/modules`.
   - View logic goes in an app's `model/` or `state/` modules.
4. **Keep the contract in step.** A new or changed endpoint needs:
   - an entry in `docs/api/openapi.yaml` (the contract test fails otherwise);
   - a **cross-organisation or cross-jurisdiction negative test** (another organisation gets 404, an anonymous caller gets 401).
5. **Record any `db.sys(`** (RLS bypass). A new call must be listed, with its count and justification, in `docs/security/privileged-paths.json` (`test/privileged-paths.test.ts`).
6. **Run the checks.** `git add -A && npm run check` must pass before you commit; read the output.
7. **Run the PostgreSQL suite** for database or authorisation changes (§5.3).
8. **Run the browser tests** for UI changes: `npm run e2e:prepare && npm run test:e2e`.
9. **Commit and open a draft PR.** Use small, logically grouped commits and a draft PR against the previous branch. CI runs four jobs: checks, PostgreSQL, Docker smoke and browser e2e.

**Never:**
- commit secrets, `.env`, real personal, customer or energy data, or the confidential business case;
- connect real equipment or payments without an authorised integration-test plan ([docs/06](../06-integrations.md));
- weaken a test or a security control to make a check pass.

## 2 · Coding conventions

| Area | Convention |
|---|---|
| Money | Integer minor units with a currency (`amountMinor`, `currency`). Never floats, and never add amounts in different currencies. Show the tax basis (ex-VAT or VAT-inclusive) |
| Unknown values | `null`, rendered as "—". Never `0` or a default. A gap in a time series stays a gap |
| Provenance | Every reading carries `source` (measured, reported, calculated, estimated) and freshness (ADR-0008) |
| Time | Store UTC. Compute days, months and reports in the site's or territory's IANA zone (`DEFAULT_TIMEZONE` only as a fallback). Labels are `YYYY` or `YYYY-MM` |
| Units | In names: `_kwh`, `_kw`, `_kwp`, `_mw`, `_mwh`, `_pct` (0–100), `_bps`, `_s`. Energy is kWh, power kW, capacity kWp (DC) or kW (AC) |
| Validation | zod at every API boundary (`body`, `queryParams`). Errors use the JSON envelope (`http/errors.ts`) with a correlation id |
| Authorisation | `requireAuth`, then `hasPerm`/`siteAllowed`, then `db.tx(ctxFor(p, perm))`. Return 404, not 403, when the object belongs to someone else, so existence does not leak |
| Idempotency | Money and equipment mutations take an `idempotencyKey` and run through `idempotent()`. An ambiguous external outcome is `outcome_unknown` and is never retried automatically |
| Audit | `audit()` in the same transaction as the change, with a category |
| Synthetic data | Labelled SYNTHETIC. Excluded from official reports outside demo. Fixture e-mail addresses use `example.invalid` |
| Comments | Explain **why**: invariants, units, failure behaviour, security assumptions. No comments that restate the code |
| UI | Preserve the established Tropos design system. Do not redesign established Driver or Operations visuals. Accessibility: axe has no serious or critical issues; labels on every control |
| Driver | Read the versioned Expo SDK 57 documentation before changing native or Expo code (AGENTS.md) |

## 3 · Debugging

**Correlation ids.** Every API response carries one (`x-correlation-id`, and `correlationId` in error bodies). The access log is JSON, one line per request, with the same id. Search for it.

**Log level.** Set `LOG_LEVEL=debug` on the API. Logs are redacted: no bodies, no query strings, pseudonymous user ids.

**Inspecting the database:**
- With PGlite, keep the data between runs with `PGLITE_DIR=.data/pglite npm run dev:api`.
- For SQL, use PostgreSQL (§4.7 of the setup page) and `psql`.
- Remember that RLS hides rows: query as the owner, or run `SET ROLE tropos_app` with the context settings in `db.ts` to see what the API sees.

**Background engine.** Sessions and captures progress on engine ticks. In tests, use `h.svc.tick()` and `h.advance(ms)` (`test/helpers.ts`).

**Web app against the API:**
- the Vite dev servers proxy `/api` to `TROPOS_API_PROXY`;
- the production servers proxy to `TROPOS_API_URL`;
- in Operations, `?mode=demo` shows the design samples; live mode never does (it shows "Tropos Core is unavailable" instead).

**A single failing browser test:** `npx playwright test tests/e2e/<spec> -g "<title>" --trace on`, then `npx playwright show-trace`.

**Diagrams:** validate Mermaid by pasting into any Mermaid renderer, or with `mermaid.parse()` in a browser.

## 4 · Where the rules are tested

| Rule | Tests |
|---|---|
| Organisation isolation (API and RLS) | `services/core-api/test/isolation-matrix.test.ts`, `security-audit.test.ts` |
| Money: idempotency, uniqueness, concurrency | `concurrency.test.ts`, `financial-integrity.test.ts`, `ambiguous-outcomes.test.ts`, `recon-cases.test.ts` |
| Charging state machine and CSMS | `charging.test.ts`, `csms*.test.ts` |
| Energy data, import and reports | `energy*.test.ts`, `report-integrity.test.ts`, `energy-samples.test.ts` |
| Transition: workflow, integrity, indicators, releases | `transition*.test.ts`; `packages/shared/test/transition*.test.ts` |
| Contract | `contract.test.ts` (OpenAPI valid and matching the routes), `privileged-paths.test.ts` |
| Configuration guards | `config.test.ts`; `scripts/profile-smoke.mjs` |
| UI view models | `apps/operations/tests/*.test.ts`, `apps/driver` (Vitest), `apps/transition/tests` |
| Browser journeys and accessibility | `tests/e2e/*.spec.ts` |

## 5 · Testing strategy

| Level | Command | Notes |
|---|---|---|
| Everything quick | `npm run check` | Secret scan, vendored-asset and documentation drift checks, typecheck (all workspaces), all unit and API tests on PGlite |
| API on PostgreSQL 16 | `TEST_DATABASE_URL=… npm test -w @tropos/core-api` | Required for RLS, trigger and concurrency changes. Use a non-superuser owner (setup page §4.7) |
| Browser | `npm run e2e:prepare && npm run test:e2e` | Builds the web apps and both Driver web exports; Playwright with axe. Pass `--trace off` unless debugging |
| Backup and restore | `node scripts/backup-drill.mjs <src-url> <dst-url>` | Database **and** documents restored into a new database and verified |
| Profiles | `node scripts/profile-smoke.mjs <url>`, `STAGING_SMOKE_DATABASE_URL=… node scripts/staging-smoke.mjs` | Production guards; staging with a mock identity provider |
| Demo | `npm run demo:smoke` | Every Experience Centre link resolves |
| Upgrade | `npm run db:preflight -- <url>`, then migrate a copy | Before any migration of a database that holds data |
| Documentation | `npm run docs:check` | Links and generated references (also in `npm run check` and CI) |

**Test data** comes from the synthetic fixtures in `packages/shared/src/fixtures`. The API harness (`services/core-api/test/helpers.ts`) builds a fresh, migrated and seeded database for each file, with a controllable clock.
