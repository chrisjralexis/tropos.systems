# 10 · Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `npm run demo` says ports are in use | Another process, or an earlier demo, holds 3000, 4000, 5174, 5176 or 8081 | `lsof -i :<port>`; stop that process yourself (the demo never kills processes it did not start) |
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
| Playwright cannot find the browser | A second Playwright version was installed | Use the pre-installed Chromium; do not run `playwright install` in the managed environment |
| PGlite data looks wrong after switching branches | `PGLITE_DIR` holds a database from another schema version | Delete the `PGLITE_DIR` directory, or leave it empty for an in-memory database |
