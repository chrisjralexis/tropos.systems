# 10 · Troubleshooting

**Tropos does not start on your computer?** The table for that is in [Setup §4.2](04-local-setup.md#if-tropos-does-not-start). This one begins where it runs.

| Symptom | Likely cause | Fix |
|---|---|---|
| `npm run demo` says ports are in use | Another process, or an earlier demo, holds 3000, 4000, 5174, 5176, 5177, 8081, or a port of the Edge laboratory (4010, 4011, 15020) | The demo prints the command that names the program: `lsof -i :<port>` on macOS and Linux, `Get-NetTCPConnection -LocalPort <port>` in PowerShell. Stop it yourself; the demo never stops a program it did not start |
| The Driver web shows old screens | The web export is older than the source | `npm run demo -- --rebuild` |
| Operations shows "Tropos Core is unavailable" | The API is not running or not reachable at `TROPOS_API_URL` (production server) or `TROPOS_API_PROXY` (dev server) | Start `npm run dev:api` and check http://localhost:4000/readyz. The design samples are only at `?mode=demo` |
| Operations shows "Connecting to Tropos Core…" indefinitely | Sign-in or the first load is slow or blocked | Check the API log for the correlation id. In demo, the dev sign-in needs `AUTH_MODE=dev` |
| `503 capability_disabled` | The subsystem is off in this deployment profile | Check `DEPLOYMENT_PROFILE` and `CAP_*` ([docs/57 §2](../57-reference.md)). Transition is off in commercial profiles (`CAP_TRANSITION_MRV=live`) |
| `404` for data you expect to see | Row-level security or an organisation mismatch: objects of other organisations are reported as not found | Check the account's memberships, the selected organisation (`x-tropos-tenant`) and site scope. For platform admins, customer data needs a support grant |
| `409 request in progress` or `key reused` | Idempotency: the same key is still running, or was used with a different body | Retry later with the same key, or use a new key for a new request. `previous_attempt_unknown` means check the outcome before retrying |
| A payment stays "authorised" | The provider's answer was lost; the outcome is unknown | Do not retry. After the confirmation window it appears under *Payments with an unknown outcome*; resolve it with a reconciliation case |
| The API refuses to start: "… not allowed in production" | A production guard (simulation, seed, dev sign-in, weak secret, synthetic reports, scanner `none`) | Fix the setting; never weaken the guard ([06-security.md §6.5](06-security.md)) |
| Start-up error: migration checksum mismatch | An applied migration file was edited | Revert the edit and add a new migration |
| Tests pass on PGlite but fail on PostgreSQL | RLS is enforced only for a non-superuser; concurrency differs | Run with `TEST_DATABASE_URL` and a non-superuser owner ([04-local-setup.md §4.7](04-local-setup.md)) |
| `npm run check` fails "… is out of date" | A generated reference drifted after a schema, API or client change | `npm run docs:generate`, review the diff, commit |
| `npm run check` fails with a broken link | A Markdown link points to a missing file | Fix the link; `node scripts/check-docs.mjs` lists them |
| `privileged-paths` test fails | A new `db.sys(` call is not in the inventory | Prefer `db.tx(ctx)`. If the bypass is necessary, add the file, count and justification to `docs/security/privileged-paths.json` |
| A Transition indicator is "unavailable" | A system or technology is missing or undeclared, or a month is missing | This is intended. The reason is shown; check the submission's coverage declarations ([docs/71](../71-transition-submission-workshop.md)) |
| Energy KPI shows "—" or "incomplete" | Intervals are missing or below the coverage threshold | Intended: gaps are never filled. Import the missing data, or check the connector's freshness |
| Playwright cannot find the browser | The browser for this Playwright version is not installed, for example after an update of `@playwright/test` | `npx playwright install chromium` (add `firefox webkit` for the cross-browser project). Where a browser is there already and none may be loaded: `PLAYWRIGHT_EXECUTABLE_PATH=<its path> npx playwright test …`. Say so in the result: it is not the version that CI uses |
| "… has not been built. Run `npm run e2e:prepare` first", or in an older copy `Timed out waiting 60000ms from config.webServer` | The browser tests open built applications, and there are none yet | `npm run e2e:prepare` |
| `aborting because of server version mismatch`; or a restore stops at `unrecognized configuration parameter "transaction_timeout"` | `pg_dump` or `pg_restore` has another main version than the server (`pg_dump --version`, `SHOW server_version`) | Use the programs of version 16, or put `PG_DOCKER_IMAGE=postgres:16` in front of the script ([§4.7](04-local-setup.md#47--postgresql-locally-as-ci-runs-it)) |
| `failed to connect to the docker API`, `Cannot connect to the Docker daemon`, `docker: not found` | Docker is not installed, or not running | Start it (`docker info` must answer). Only the image, the rehearsal of staging and `PG_DOCKER_IMAGE` need it; `npm run demo`, `npm run check` and the browser tests do not |
| CI: "Package server, not a test" | Both mirrors of Ubuntu's packages were too slow or away. No test has run | Repeat only this job. With "Going on with the next mirror" alone, nothing is to be done |
| A browser test shows the previous version of a screen | The tests run the built applications | `npm run build -w <workspace>`, or `npm run e2e:prepare`. The Operations workspace is `tropos-operations`, the Driver `tropos-driver`; the others are `@tropos/…` |
| `check:versions` fails after a change to the API document | The hash in the compatibility manifest is older | Put the SHA-256 of `docs/api/openapi.yaml` in `release/compatibility.json` (`openapiSha256`) |
| Field says that work could not be sent | The visit moved on, or access ended | Not an error to repeat: Energy → Field work → exceptions; a supervisor decides |
| The Edge laboratory shows a silent gateway | The connection is cut on purpose, or the agent stopped | `npm run demo:edge -- status`, then `online` |
| PGlite data looks wrong after switching branches | `PGLITE_DIR` holds a database from another schema version | Delete the `PGLITE_DIR` directory, or leave it empty for an in-memory database |
