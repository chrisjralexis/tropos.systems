# Phase C.9.0 checkpoint (resume notes)

**Branch:** `release/1.0`, created from the C.8 head `71a0f07`. Draft PR **#26** targets `main`. Version: **1.0.0-rc.1**.

**Do not:**
- merge into `main`;
- tag;
- publish images;
- change repository visibility;
- switch on AI, e-mail, payments, chargers or inverters.

Each of these needs the owner ([owner action register](owner-action-register.md)).

## How to resume

1. `git fetch origin release/1.0 && git checkout release/1.0`
2. `npm ci && git add -A && npm run check`. Expected: core 790 passed and 8 skipped (PGlite), shared 143+ passed, scripts and website tests pass.
3. `npm run e2e:prepare && npx playwright test --trace off --project=chromium`. Full e2e; the sweep runs at 390 and 1440 px by default.
4. PostgreSQL suite: the CI job `api-postgres`. Locally, Postgres with TLS (`scripts/ci-postgres-tls.sh <dir> none` makes the certificate).
5. Read, in order:
   - [00-current-status](../00-current-status.md);
   - [phase-c9-report](phase-c9-report.md);
   - [c9-refinement-register](c9-refinement-register.md);
   - [remaining-developer-work](remaining-developer-work.md).

## State at the end of C.9.0

| Area | State |
|---|---|
| CI | All 6 jobs required (`checks`, `api-postgres`, `container`, `docker-transition`, `e2e`, `cross-browser`); the result for the final SHA is in PR #26 |
| Open findings | C9-PERF-01, C9-DEP-04, C9-SEC-01, C9-AI-01, C9-MAIL-01, C9-A11Y-01, C9-DRV-01 (register §2) |
| Owner actions | OA-01 … OA-31, none done |
| Next phase | See the report §9 |

## Commits in C.9.0

`2419241` AI gateway · `d198b8b` deployment assurance · `306335b` Energy/Operations/Transition refinements · `26ca707` Anthropic and SMTP adapters · `0cf6dd7` website · `7006ef0` CI TLS follow-up · final commits: release engineering, regression tests, deliverable documents.
