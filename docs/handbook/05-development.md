# 5 · Development workflow, conventions, debugging and testing

## 1 · Workflow

1. **Branch from `main`.** `git fetch origin && git switch -c feature/<topic> origin/main`. `main` is protected: it changes through a pull request only.
2. **Write the regression test first** when fixing a confirmed defect, and see it fail.
3. **Make the change in the right layer.**
   - Shared rules go in `packages/shared`.
   - Database rules go in a new migration: never edit an applied or pushed one. Take the next number of the right range ([docs/98 §1](../98-field-edge-contracts-and-plan.md#1-migration-allocation-register)).
   - API routes go in `services/core-api/src/modules`.
   - View logic goes in an app's `model/` or `state/` modules.
   - Web components come from `@tropos/ui-web`; colours and sizes from the tokens ([14](14-design-language.md)).
4. **Keep the contract in step.** A new or changed endpoint needs:
   - an entry in `docs/api/openapi.yaml` (the contract test fails otherwise);
   - its SHA-256 as `openapiSha256` in `release/compatibility.json` (`npm run check:versions` says so);
   - a **cross-organisation or cross-jurisdiction negative test** (another organisation gets 404, an anonymous caller gets 401).
5. **Record any `db.sys(`** (RLS bypass). A new call must be listed, with its count and justification, in `docs/security/privileged-paths.json` (`test/privileged-paths.test.ts`).
6. **Regenerate the references** after a change of schema, API or client calls: `npm run docs:generate`.
7. **Run the checks.** `git add -A && npm run check` must pass before you commit; read the output.
8. **Run the PostgreSQL suite** for database or authorisation changes (§5).
9. **Run the browser tests** for UI changes: `npm run e2e:prepare && npm run test:e2e`. They test the **built** applications, so build again after a change.
10. **Commit** in small, logical steps, with a conventional prefix and your own identity ([CONTRIBUTING.md](../../CONTRIBUTING.md)). A change that a user or integrator can notice gets an entry in `CHANGELOG.md`.
11. **Open a pull request against `main`.** All eight required checks must pass on the last commit, and the branch must be up to date with `main`. Then it is squash-merged. A failing check is investigated, not repeated until it passes.

**Never:**
- commit secrets, `.env`, real personal, customer or energy data, or the confidential business case;
- connect real equipment or payments without an authorised integration-test plan ([docs/06](../06-integrations.md));
- weaken a test or a security control to make a check pass;
- push to `main`, force-push a protected branch, or move a release tag.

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
| Two people at once | What was judged before the change is looked at again inside it, with the row locked: `stillIs` (`modules/common.ts`), or `UPDATE … WHERE <state as judged> RETURNING`. The second person gets 409 `changed_meanwhile`, never a thank-you. Test it on PostgreSQL: the embedded database has one connection and hides the race (`c107-at-once.test.ts`) |
| Who decides | A change asks for a role or a permission to write, never for one to read. What the customer says asks for a role of the customer |
| Audit | `audit()` in the same transaction as the change, with a category |
| Synthetic data | Labelled SYNTHETIC. Excluded from official reports outside demo. Fixture e-mail addresses use `example.invalid` |
| Comments | Explain **why**: invariants, units, failure behaviour, security assumptions. No comments that restate the code |
| UI | Preserve the established Tropos design system. A bar that stays in view leaves room above a focused control with `scroll-margin` on the controls (`ui.css`), not with a padding on the page: WebKit then loses the place of Back. Do not redesign established Driver or Operations visuals. Accessibility: axe has no serious or critical issues; labels on every control |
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

### The first comment of a file

It says in one sentence what the file is for. The [codebase map](reference/codebase-map.md) is made of these sentences, and `npm run docs:generate` refuses a source file without one.

### Describing the answers of an area

Few operations in the API document say what they answer ([11](11-technical-debt.md#113--behaviour-contracts-and-tools)). Tropos Field is the example to follow:

1. Choose one path prefix, such as `/v1/field`. Read what the module really sends; do not describe what it ought to send.
2. Describe it in `components/schemas` with every field in `required`. A value that can be missing is `[string, 'null']`, with what null means. State units and closed lists.
3. Refer to it from each operation's success answer.
4. From then on the test harness holds every successful answer of these operations, in every test, against the description: its shape, and no field that is not described. In a test file of the area, call `describedAnswers(h, '/v1/field')` (a prefix or an expression, `services/core-api/test/openapi.ts`) right after the harness is made: there every status must be described too. End with a test that every operation of the area answered (`operationsOf`), as in `c9f1-field-visits.test.ts` or `c107-answers.test.ts`.
5. Run `npm run docs:generate` and update `openapiSha256`. If an answer looks wrong, correct it in a change of its own.

## 4 · Where the rules are tested

| Rule | Tests |
|---|---|
| Organisation isolation (API and RLS) | `services/core-api/test/isolation-matrix.test.ts`, `security-audit.test.ts` |
| Money: idempotency, uniqueness, concurrency | `concurrency.test.ts`, `financial-integrity.test.ts`, `ambiguous-outcomes.test.ts`, `recon-cases.test.ts` |
| Charging state machine and CSMS | `charging.test.ts`, `csms*.test.ts` |
| Energy data, import and reports | `energy*.test.ts`, `report-integrity.test.ts`, `energy-samples.test.ts` |
| Energy: one answer for one question, worked out by hand first ([cases](../samples/energy/reference/README.md)) | `c11a-energy-reference.test.ts`, `c11a-channel-merge.test.ts` |
| Transition: workflow, integrity, indicators, releases | `transition*.test.ts`; `packages/shared/test/transition*.test.ts` |
| Field: delegation, visits, offline sync | `c9fe-shared-foundation.test.ts`, `c9f1-field-visits.test.ts`, `c101-field-dispatch.test.ts`; `apps/field/tests` |
| Edge: identity, delivery, loss | `c9e1-edge.test.ts`, `edge-monitor.test.ts`; `services/edge-agent/test`, `packages/edge-protocol/test` |
| Intelligence: budgets, refusals, what a user may see | `c8-intelligence.test.ts`, `c9*-ai-*.test.ts`, `c10-intelligence-eval.test.ts` |
| Contract | `contract.test.ts` (OpenAPI valid and matching the routes), `openapi-schemas.test.ts` (real answers against their description), `privileged-paths.test.ts` |
| Configuration guards | `config.test.ts`; `scripts/profile-smoke.mjs` |
| UI view models | `apps/{operations,energy,transition,field}/tests`, `apps/driver` (Vitest) |
| No sample of the design on a live screen | `apps/operations/tests/no-samples-live.test.ts`; `tests/e2e/c103c-driver.spec.ts` |
| Browser journeys and accessibility | `tests/e2e/*.spec.ts` |

## 5 · Testing strategy

| Level | Command | Notes |
|---|---|---|
| Everything but the browser | `npm run check` | Secret scan, versions, generated references, documentation, types, all unit and API tests on PGlite. The API suite takes most of the time: see the [first-day page](12-onboarding.md) for measured times |
| One workspace, one file | `npm test -w @tropos/energy`; in `services/core-api`: `npx vitest run test/charging.test.ts` | Use this while you work |
| The API suite, faster | `node scripts/test-core-api.mjs --parts 3` | It normally runs one file after another. Each part has its own database in memory (PGlite); 8 minutes instead of 20 on 4 cores. With PostgreSQL give one URL for each part, each on a server of its own: roles belong to the server. CI runs it this way |
| API on PostgreSQL 16 | `TEST_DATABASE_URL=… npm test -w @tropos/core-api` | Required for RLS, trigger and concurrency changes. Use a non-superuser owner (setup page §4.7) |
| Browser | `npm run e2e:prepare && npm run test:e2e` | Builds the web apps and both Driver web exports; Playwright with axe, traces off. First time: `npx playwright install chromium`. It starts its own servers: stop the demo first |
| One browser test | `npx playwright test tests/e2e/energy.spec.ts --trace off --project chromium` | After `e2e:prepare` |
| Every screen at several widths | `QA_SWEEP_WIDTHS=320,390,768,1440 npx playwright test tests/e2e/qa-sweep.spec.ts --trace off --project chromium` | For visual changes |
| Backup and restore | `node scripts/backup-drill.mjs <src-url> <dst-url>` | Database **and** documents restored into a new database and verified |
| Profiles | `node scripts/profile-smoke.mjs <url>`, `STAGING_SMOKE_DATABASE_URL=… node scripts/staging-smoke.mjs` | Production guards; staging with a mock identity provider |
| Demo | `npm run demo:smoke` | Every Experience Centre link resolves |
| Upgrade | `npm run db:preflight -- <url>`, then migrate a copy | Before any migration of a database that holds data |
| Documentation | `npm run docs:check` | Links and generated references (also in `npm run check` and CI) |

**What the audit of December 2026 taught.** Nine findings, although every test had passed. When you write a test:
- work the expected number out by hand, before you ask the software, and ask for it wherever it is shown;
- set the clock to an evening in Grenada and to a day on which clocks change (in the API tests with `now` of the harness, in the browser with `page.clock` and `timezoneId`);
- send files in both orders, and one that corrects an earlier one;
- run what an operator runs with the rights an operator has, not as a superuser;
- break the code once on purpose and see the test fail. A test that has never failed has shown nothing.

**What C.11I added.** Everything had been tested in UTC, and on a computer in Grenada the charts began at four in the morning. Before you push something about dates: `TZ=America/Grenada npx vitest run <file>` and the same with `TZ=Asia/Tokyo`, in `services/core-api`. A `DATE` or a `timestamp` from the database arrives as a Date at midnight UTC (`readDay`, `readWallTime` in `db/db.ts`), so take its day with `toISOString().slice(0, 10)` and never with `getDate()`.

**What C.11H added.** Six rounds had tested what people do, and not what happens when nobody does anything:
- *Time.* Whatever repeats by itself (plans, schedules, jobs) is tested with a person who has left, equipment that was exchanged, a day or a month on which nothing ran, and one entry that fails among others that do not. Examples: `c11h-plans-and-schedules.test.ts`, `c11h-jobs.test.ts`.
- *Development builds.* React's warnings appear only there; the browser tests open production builds of every application but Energy. After a change to shared components, use the application once in development (`npm run dev:energy` and its like) with the console open.

**Test data** comes from the synthetic fixtures in `packages/shared/src/fixtures`. The API harness (`services/core-api/test/helpers.ts`) builds a fresh, migrated and seeded database for each file, with a controllable clock.
