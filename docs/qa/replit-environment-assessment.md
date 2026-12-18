# Replit environment assessment — 6 December 2026

## Status and scope

**Phase A baseline and Phase B browser-access milestone verified.**
This is not an ecosystem acceptance or commercial-readiness sign-off.
The owner confirmed Networking → Private preview is enabled on 6 December 2026.
The agent could not inspect that setting independently; the Replit website
browser had no authenticated account session. No access control was bypassed.
The **Tropos private demo** workflow now runs all four products and Core using
an isolated, synthetic in-memory PGlite database. Actual preview links were
exercised in Chromium. No public deployment, push, merge or real integration
was performed.

## Repository and environment

- GitHub was fetched before changes. The latest fetched development branch was
  `feature/tropos-phase6.7-public-data`, commit `6c85ae9`, matching the brief.
  No newer remote branch tip was observed at that fetch. This does not establish
  the status of concurrent, unpushed work or constitute an independent PR review.
- Work branch: `feature/tropos-replit-experience-qa`, created from that reference.
  Main was not changed.
- The initial checkout was Phase 6.6 at `d82036d`. Three existing local edits
  were saved in a named Git stash before switching. Their Transition port fix
  is already present in Phase 6.7; the stash remains available.
- Actual repository: npm workspaces (`apps/*`, `packages/*`, `services/*`),
  four customer-facing applications and shared Core API. Earlier session
  observations of a Driver-only tree are not the current repository state.
- Node `22.23.5`, npm `10.9.9`; `npm ci` succeeded using the existing lockfile.
  No package versions or architecture were changed. Installation reported three
  moderate advisories; these are not remediated or an independent security audit.
- Reviewed startup and routing in `.replit`, `package.json`,
  `scripts/demo.mjs`, `scripts/dev-all.mjs`, `scripts/driver-server.mjs`,
  `tools/bff.mjs`, all web-server/Vite configurations, `playwright.config.ts`,
  the existing Experience Centre and demonstration guide.
- Core supports embedded PGlite for synthetic development; an external database
  is not required for that profile. Existing migrations run at demo startup;
  synthetic seeding is controlled by the existing configuration. No external
  database was connected, reset, migrated, or replaced.
- `.replit` retains development authentication and simulation. Startup uses
  `npm ci` rather than `npm install`. A database URL exists in the workspace,
  so both the workflow and the fallback run command explicitly exclude
  `DATABASE_URL` and `PGLITE_DIR` from the demo process. Readiness confirmed
  `db: pglite` and schema `0041_public_charging_sites.sql`. No secret values
  were accessed or printed. Restart discards this demo's in-memory changes.

## Reproduced security defect and limited fix

**High priority: API proxy destination escape and redirect following.**

Before the fix, removing `/api` from `/api//host/path` made `new URL()` interpret
the remainder as a new authority. Encoded slash and backslash variants also
escaped the intended origin after the web server decoded their paths. An
isolated second server received requests that should have remained on Core.
Automatic fetch redirects also allowed a session exchange to follow a foreign
307 redirect with its request body.

Reproduction uses only loopback test servers and synthetic tokens:

```sh
node --test scripts/tests/proxy-origin.test.mjs
```

The first run against the original shared proxy failed six security cases
(seven failures including their parent test); the ordinary API request passed.
After the fix, the expanded built-app, Vite development, and Vite preview
regressions pass: 24 reported tests, zero failures.

Changes:

- `tools/bff.mjs`: validate paths and compare the resolved origin with the
  configured upstream before forwarding any credentials; reject malformed,
  authority-like and backslash paths with 400; refuse API and session redirects.
  Redirecting upstreams now produce the existing explicit 502 failure.
- `tools/vite-api-proxy.mjs` and the three web Vite configurations: use the same
  safe API proxy in development and preview instead of separate proxy policies.
  Ordinary requests, query strings, body limits and response headers remain
  covered by the shared implementation and existing tests.
- Operations, Energy, Transition built servers and the Driver web server
  already import `proxyApi`; they receive the common fix without a new routing
  or authentication architecture.
- Vite's old fixed-target proxy was not proven to have the same authority-escape
  defect; sharing the helper ensures redirects and validation cannot diverge.

This is a focused proxy review, not a comprehensive security assessment.

**Environment-check correction:** `npm run docs:check` initially failed because
the repository walker scanned Replit's platform-provided `.local/skills` tree.
`scripts/check-docs.mjs` now excludes `.local`, like other non-project dependency
directories. A regression confirms that an invalid link in platform instructions
is excluded but a broken link in Tropos documentation still fails. Application
checks and generated-document comparisons were not disabled.

## Validation matrix

| Check | This run |
|---|---|
| Reproducible dependencies, `npm ci` | Passed |
| `npm run typecheck` | Passed across workspaces |
| `npm run build` | Passed, including a rerun after Vite configuration changes; Driver web export is separate |
| `npm run check:secrets` | Passed for tracked files at the time of the check |
| Shared proxy origin/redirect regression | 24 reported tests passed |
| `npm run test:scripts` | 36 reported tests passed; final proxy assertion also passed in its focused rerun |
| `npm run docs:check` | Passed, including all generated reference comparisons |
| Existing Operations BFF tests | 6 passed, including cookies, CSRF, CSV limits and report digest |
| Actual Vite startup on all three configurations | Passed on ephemeral loopback ports; app HTML served and foreign-origin paths rejected |
| Actual Vite development and preview API forwarding | Passed against a loopback fixture, preserving query strings |
| `npm test` | Phase A baseline passed; Core API 549 passed and 2 skipped; changed Operations server tests rerun separately in Phase B |
| Full `npm run check` | Not yet run as a single composite command |
| `npm run demo:smoke` | Passed with external database settings excluded; all five services healthy, 42 Operations role links, 12 Energy/Driver personas and 5 Transition personas checked |
| `npm run demo:preview-check` | All four products passed actual Replit-linked browser sign-in, refresh, return navigation and three viewport checks |
| `npm run test:e2e` | Full functional suite not run in this milestone; it starts its own services on the same ports |
| PostgreSQL / RLS integration | Not claimed; separate database environment required |
| Driver web export and all-app runtime | Passed through smoke check and the running demo |
| Browser screenshots and responsive entry journeys | Captured all four products at 1440×900, 768×1024 and 390×844; no page-level horizontal overflow in these landing screens |
| Phase B status endpoint and proxy checks | 40 focused Node tests passed, including staging/production exclusion, tenant/credential non-disclosure and the existing proxy regressions |
| Portal status failure/retry behavior | Covered by focused UI logic regression tests |
| Phases C–H broader functional, UX, persona and commercial review | Not completed by this access milestone |

Passing builds do not establish correct browser behavior or commercial readiness.
Historical QA reports describe earlier runs and are not results of this run.

## Phase B: verified access and routing

Replit's current official documentation says development previews require
authentication when **Private preview** is enabled. The owner confirmed this
setting before services were started. It was not independently inspected, and
this report does not claim an unauthenticated external access-denial test.

- [Development URL privacy](https://docs.replit.com/core-concepts/project-editor/app-setup/development-urls)
- [Port mapping](https://docs.replit.com/features/project-setup/ports)

Mappings remain Operations 3000 → 80, Energy 5174 → 3001, Core 4000 → 3002,
Driver 8081 → 3003, Transition 5176 → 4200. The current portal's external-port
links worked in the real Chromium tour. The earlier Operations-only problem
was not reproduced on this updated branch and configuration, so no replacement
gateway or speculative routing rewrite was introduced.

### Actual browser-tested entry links

Workspace-specific hostnames were removed for the public handover. These paths
describe the historically tested entries, not a new verification or published URLs.
Use the current owner's protected preview and the approved port mappings above.

- Experience Centre: `/start.html` on Operations.
- Operations: `/?role=operator`.
- Energy: `/?as=energy.manager%40example.invalid` on Energy.
- Transition: `/?as=transition.viewer%40example.invalid` on Transition.
- Driver: `/?as=driver.demo%40example.invalid` on Driver.

| Product | Signed-in data loaded | Browser refresh | Return to portal | Three viewport widths |
|---|---|---|---|---|
| Operations | Passed | Screen retained | Passed; added demo-only link | Passed |
| Energy | Passed | Screen retained | Passed | Passed |
| Transition | Passed | Screen retained | Passed | Passed |
| Driver | Passed | Existing Sign in → Continue required | Passed via Account | Passed |

The Driver refresh behavior is intentional for its web preview: tokens are
memory-only. Native behavior and active-session recovery are separate checks.
This test does not assert comprehensive token/role isolation, every deep link,
all navigation screens, every console log or private-preview authentication.
No JavaScript page exceptions or failed `/api/` responses were observed in
the recorded entry journeys.

### Small Experience Centre improvements

- Explicit open buttons for all four products, preserving the existing visuals
  and persona links.
- Per-product server-reachability badges and Core readiness, refreshed every
  15 seconds while visible; genuine unknown/unavailable states and retry.
- Product versions, ecosystem version, Git commit and dirty-checkout warning.
- Demo-only Operations return navigation.
- `/demo/status` on Operations uses fixed loopback destinations, forwards no
  request credentials, refuses redirects, and accepts no upstream URL input.
  It returns 404 in staging/production; this is not a new Core API endpoint.

Evidence is in `generated-artifacts/tropos-preview/report.json` and product
screenshots in that same ignored directory. The advertised browser-testing
helper was unavailable; the recorded tour used installed Playwright with
system Chromium directly. It follows actual rendered persona links, uses
readiness conditions rather than network-idle waits, and changes no business
records. Checks were made against a running demo after a workflow restart.
This is Chromium web testing, not real iOS/Android, Safari or Firefox testing.

## Commercial and handover limitations

No claims are made about asset/user quantity enforcement, expired trials,
product entitlements, Transition plans, invitation delivery or regional
restrictions. These need reproduction against actual backend behavior with
isolated fixtures after access is working. No commercial backend redesign,
live payments, equipment access or paid services were introduced.

Changes remain on the feature branch; use `git status` and `git diff` for the
current patch. The initial Replit setup checkpoint is `0072a53`. The browser
evidence records that commit plus an uncommitted-changes warning for the Phase B
patch; it does not claim the source reference commit contains these fixes.
Preserve the pre-existing stash until its owner no longer needs it.

## Final execution results

`npm test` completed successfully (exit 0). Core API: 70 test files passed,
one skipped; 549 tests passed, two skipped; approximately 500 seconds.
Other workspaces: Driver 50 tests; api-client 9; shared 94; web and
design-token Node test groups 3, 3, 14, 35, 3 and 4, all passing.
The two Core skips remain skips, not passes; PostgreSQL/RLS coverage is not
claimed for this embedded-database run. The Core error log was generated by
the intentional client-error-reporting fixture, not a suite failure.

Phase B access is no longer blocked. This report is an incremental access
handover, not the final comprehensive assignment or commercial-readiness report.
