# C.9I · Local quality assurance procedure (CI-equivalent, not CI)

**Why this exists.** GitHub Actions minutes for the period are exhausted (C.9I), so no change can be verified by the
required CI jobs. This procedure lets a developer run the closest local equivalent of each required job and record the
result honestly. **A local pass is evidence for review; it is not CI approval and does not satisfy branch protection.**
When Actions capacity returns, the same commit must pass the real jobs before it is merged.

The required jobs are listed in `release/required-checks.json` (eight, verified 20 Dec 2026 against `main` `e4678c9`).

## 1. Mapping of required CI jobs to local commands

| # | Required job (exact name) | Local equivalent | Needs |
|---|---|---|---|
| 1 | Secrets, types, unit & API tests (PGlite) | `npm ci` · `npm run check` (secrets, versions, scripts, vendored assets, generated docs, docs links, public data, typecheck, every workspace's tests) · `npm run build -w tropos-operations -w @tropos/energy -w @tropos/transition` · `node scripts/verify-native-config.mjs` · `npm sbom --sbom-format cyclonedx --omit dev > /tmp/sbom.json && node scripts/license-inventory.mjs --check` · `npm audit --omit=dev --audit-level=high` | Node 22, network for `npm audit` |
| 2 | Core API tests (PGlite) | included in `npm run check` (the Core API suite); alone: `npm test -w @tropos/core-api` | — |
| 3 | API tests on PostgreSQL 16 (RLS as non-superuser) | `TEST_DATABASE_URL=postgres://tropos_owner:…@127.0.0.1:<port>/tropos_test npx vitest run` in `services/core-api`, with `tropos_owner` a non-superuser (the suite then creates and uses the restricted runtime login); plus the backup, restore and drill scripts listed in `.github/workflows/ci.yml` | A local PostgreSQL 16 |
| 4 | Docker image build + container smoke test (staging profile, mock IdP) | the `container` job steps in `.github/workflows/ci.yml` (`docker build -f deploy/Dockerfile …`, `scripts/verify-image.mjs`, compose smoke) | Docker daemon; network to pull base images |
| 5 | Malware scanner rehearsal (ClamAV candidate digest, EICAR, fail closed, restart) | the `clamav-rehearsal` job steps (pinned ClamAV digest, `scripts/clamd-wait.mjs`, `test/c9r-clamav-live.test.ts`) | Docker; ~1.5 GB RAM; network to download signatures |
| 6 | Docker container smoke with Tropos Transition enabled (opt-in profile) | the `docker-transition` job steps | Docker |
| 7 | Browser end-to-end (Driver web, Energy, Operations) | `npm run e2e:prepare` (once; Driver web exports) · `npx playwright test --project chromium --trace off` | Chromium (pre-installed here) |
| 8 | Cross-browser smoke (Firefox, WebKit, mobile emulation) | `PW_CROSS_BROWSER=1 npx playwright test --trace off` | Firefox and WebKit builds for Playwright; **only Chromium is installed in this environment** (mobile-chromium emulation can run) |

Additional local checks used in C.9I (not separate required jobs):
- `npm run demo:smoke` — the whole Experience Centre, persona sign-ins, Field Mobile and Edge laboratory telemetry;
- `services/edge-agent` real-process tests (part of `npm run check`);
- `VISUAL=1 npx playwright test tests/e2e/visual.spec.ts` — opt-in visual baselines (not a CI job);
- `node scripts/ds-adoption.mjs <baseRef>` — Design System adoption measure.

## 2. Recording results

Record each check as exactly one of: **Passed locally** · **Failed locally** · **Not run** · **Blocked by environment** ·
**Requires GitHub Actions** · **Requires independent or physical validation**. Name the commit, the command and the
date. Do not re-run an unexplained failure until it passes; find the cause.

## 3. Avoiding needless repetition

A long check need not be repeated when the candidate has not changed in a way it covers since its last local pass
(for example, documentation-only commits after a passing `npm run check`). Say so explicitly in the record.

## 4. C.9I results

See the [C.9I report §5](c9i-ecosystem-experience-report.md#5-local-testing-and-ci-equivalence) for the results on the
C.9I branch.
