# 20 · Environments: demo, staging, production

The Core API derives a **profile** from `TROPOS_ENV` and refuses to start when the configuration
is unsafe for that profile (`services/core-api/src/config.ts`; tested in `test/config.test.ts`
and end-to-end by `scripts/staging-smoke.mjs`).

| | Demo (`development`, `test`) | Staging (`staging`) | Production (`production`) |
|---|---|---|---|
| Purpose | Internal demos, development, CI | Closed beta with invited users | Real users — **disabled until formally authorised** |
| Users | Synthetic `@example.invalid` accounts | Invited only (single-use invitations) | Invited / self-registration (decision pending) |
| Sign-in | Dev sign-in allowed | Managed IdP (OIDC + PKCE); **dev sign-in refused** | Managed IdP; dev sign-in refused |
| MFA | — | Required for platform/org admins and charge operators (`amr`) | Same |
| Data | Synthetic seed (`AUTO_SEED=on`) | Isolated database; synthetic accounts locked at start; use `AUTO_SEED=off` | Real data; `AUTO_SEED=on` refused |
| Equipment, payments, telematics | Simulated | Simulated (`SIMULATION=on`) | `SIMULATION=on` refused; live integrations only after approval |
| Database | PGlite or PostgreSQL | Managed PostgreSQL 16 (required) | Managed PostgreSQL 16 (required) |
| Rate limiting | Memory | PostgreSQL-backed (required) | PostgreSQL-backed (required) |
| Secrets | Dev defaults | `SESSION_SECRET` ≥32 chars required | + strong `PAYMENT_WEBHOOK_SECRET` |
| Sign-in rate limit | Configurable | ≤ 60/min/IP | ≤ 60/min/IP |
| Operations prototypes, `/live`, `/start.html` | Available | **404** | **404** |
| Role switching, test/reset controls | Available | Hidden; role limited to memberships | Hidden |
| Vendor polling | Off unless enabled | `ENERGY_CONNECTORS=on` only for authorised read-only connections | Same |

## Running each profile locally

* **Demo:** `npm ci`, then `npm run demo` ([handbook §4](handbook/04-local-setup.md)).
* **Production-like staging:** create an empty PostgreSQL database, then
  `STAGING_SMOKE_DATABASE_URL=postgres://… node scripts/staging-smoke.mjs`. It starts a mock IdP,
  migrates, bootstraps an admin invitation, and checks the guards. CI runs it on every push.
* **Docker:** `deploy/compose.staging.yml` (template). Requires the variables it lists from a secret
  store; a one-shot `migrate` service runs before the API. CI builds the image and
  rehearses this topology on every change ([handbook §9.4](handbook/09-deployment.md#94--ci-githubworkflowsciyml)).

## Staging bring-up (needs REAP approval before any paid service or public URL)

1. REAP creates the accounts in its own name: hosting, managed PostgreSQL, object storage (private
   bucket, SSE), identity provider (tenant + PKCE public clients for Operations, Energy, Driver; MFA
   policy), secret store, alert channel, error reporting.
2. Set the variables from `.env.example` in the secret store (`TROPOS_ENV=staging`, `AUTH_MODE=oidc`…).
3. `npm run db:migrate -w @tropos/core-api`, then
   `npm run db:bootstrap-admin -w @tropos/core-api -- <admin email>`. Share the single-use token securely.
4. Deploy the API and the Operations server; build Energy with its API proxy; set CORS origins.
5. Verify: `/readyz`, `/v1/system/health` (as admin), `/prototype/` returns 404, dev sign-in refused.
6. Schedule `scripts/db-backup.sh` (daily) and run a restore drill with `scripts/db-restore.sh` +
   `scripts/db-verify.sh` before inviting anyone.

## Replit

`.replit` runs the **demo** profile only (synthetic data). It must not be published as a public
deployment. For a Replit-hosted staging, REAP must own the Replit account and approve the paid
deployment; use Replit Secrets for every variable above and an external managed PostgreSQL.
