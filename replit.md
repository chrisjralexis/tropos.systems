# Tropos on Replit

## Project constraints

Tropos Systems is the intended corporate identity for REAP's existing Operations,
Energy, Driver, Transition and Core ecosystem. Preserve product names, established
visuals, architecture and stack; do not recreate the apps or perform a rebrand.
What is done and what is open: `docs/00-current-status.md`.

Use a separate feature branch from the approved development baseline. Do not
merge, force-push, change main or overwrite concurrent Claude Code work. Do not
purchase services or publish a paid deployment without approval. Use only
synthetic data and isolated accounts, with no real payments, chargers, customer
data or equipment. Never weaken security or fabricate successful responses.

## Setup and startup

- Node 22.13 or later, npm workspaces; install from the existing lockfile with `npm ci`.
- Read `AGENTS.md` before editing, including its versioned Expo guidance.
- **Before running on Replit, confirm Tools & files → Networking → Private
  preview is enabled.** Do not run or share development personas through an
  unverified/public preview. The owner confirmed it is enabled on 6 December
  2026; the setting itself was not independently accessible to the agent.
  Phase C.1 independently verified unauthenticated access denial: after clearing
  cookies in a disposable external browser context, the development URL
  redirected to Replit's "Log in to access a private app" page, without Tropos
  content. An earlier browser context contained a preview-access cookie and was
  therefore not an unauthenticated test. Never infer public exposure from an
  agent browser that already carries preview access; never inspect cookie
  values. The denial check verified the gate, not the editor toggle.
- The **Tropos private demo** workflow reuses `npm run demo` with
  `env -u DATABASE_URL -u PGLITE_DIR` so attached database credentials are not
  used and each run gets an isolated, synthetic in-memory PGlite database.
  Stopping/restarting this demo discards its in-memory changes.
- Use the Run button to start that workflow; the existing
  Experience Centre is `/start.html` on Operations (internal port 3000).
- Internal ports: Operations 3000, Energy 5174, Transition 5176, Field 5177,
  Driver web 8081, Core API 4000. `HOST=0.0.0.0` in `.replit` lets the private
  preview reach them; on an ordinary computer the demo listens there only. Do not assume external-port URLs work without browser tests.
- The synthetic Core demo supports embedded PGlite; do not provision or migrate
  an external database merely to run it. Demo startup migrates/seeds its
  isolated database. Check environment configuration before any database action.
- Development defaults are not production settings. Do not publish this demo.

See `docs/handbook/04-local-setup.md` for existing configuration/account guidance,
`docs/demo-guide.md` for journeys, and
`docs/qa/replit-environment-assessment.md` for this run's evidence and blockers.
Keep results there rather than treating historical reports as new verification.

## Checks

Use existing commands: `npm run typecheck`, `npm test`, `npm run build`,
`npm run test:scripts`, `npm run check:secrets`. The full repository check is
`npm run check`. Proxy regressions are in `scripts/tests/proxy-origin.test.mjs`.
The shared proxy is used by built web servers and Vite development/preview.
Run `env -u DATABASE_URL -u PGLITE_DIR npm run demo:smoke` while the workflow is
stopped. Once it is running, `npm run demo:preview-check` verifies the actual
Replit portal links using Playwright/Chromium, including sign-in, refresh,
return navigation and three viewport widths. Screenshots and its JSON report
are under `generated-artifacts/tropos-preview/` (ignored by Git and deployment).
The advertised testing helper was unavailable in this environment, so browser
verification used the installed Playwright and system Chromium directly.
Use condition-based readiness checks: waiting for network idle can stall on
polling/streaming applications. Neither workaround changes app access controls.

Only run these checks after confirming private-preview protection. The full
Playwright suite starts its own services on the same ports: stop the demo
workflow before running it and explicitly exclude external database credentials.
Driver's web preview intentionally keeps tokens only in memory; after reload
use its existing Sign in → Continue journey. Record failures, skips and
environmental limitations honestly. Broader product and commercial QA is not
covered by the access-only preview tour.

## Public GitHub handover

The GitHub repository is public. Do not push without explicit owner approval,
or include private preview hostnames, asset/storage records, credentials,
uploaded briefs, databases or raw generated evidence. The retained investigation
branch contains local-only metadata in its history and must not be pushed.
Use only the separately sanitised publication ref and exact SHA approved by
the owner; see `docs/qa/claude-core-remediation-handover.md`. Preserve existing
Claude Code work and the private workspace settings.
