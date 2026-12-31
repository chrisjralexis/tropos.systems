# Staging templates

These files describe a **staging** environment. Nothing here is provisioned, built in CI or
deployed. Provisioning paid infrastructure, publishing services and choosing a host all need
REAP's approval (see the [owner action register](../docs/qa/owner-action-register.md)).

| File | Purpose |
|---|---|
| `Dockerfile` | One minimal image (non-root, Node 22, no shell) for the Core API, the worker, the migration, the web servers of Operations, Energy, Transition and Field, and the Edge ingress. |
| `Dockerfile.alpine-update` | Option, adopted by nobody yet (OA-42): HAProxy or ClamAV with Alpine's correction for BusyBox. Built only by `../scripts/patched-third-party.sh`, which checks what changed. |
| `compose.staging.yml` | Reference topology (C.8.4): no host ports, managed PostgreSQL via `DATABASE_URL`, private API/worker/ClamAV, web servers on the proxy network; Transition behind the opt-in `transition` profile; integrations, reporting and AI pinned off. |
| `compose.dokploy.yml` | Dokploy/Traefik routing for the web hosts only ([docs/80](../docs/80-dokploy-staging-package.md)). |
| `compose.staging.local.yml` | Local rehearsal and CI smoke only: PostgreSQL stand-in and loopback ports. |
| `managed-db-setup.sql` | Database, owner login (migrations only) and runtime login (owns nothing) on managed PostgreSQL. |
| `rehearsal/` | Stand-ins for the database, storage, identity provider, alert receiver and Traefik, used only by `../scripts/staging-rehearsal.mjs`. Never deployed. |
| `../scripts/check-deploy.mjs` | Offline validator for the topology and an operator env file. |
| `../scripts/staging-rehearsal.mjs` | The staging files with their real settings on one machine ([docs/80 §10](../docs/80-dokploy-staging-package.md#10-staging-acceptance-tests)). |
| `../scripts/staging-acceptance.mjs` | Acceptance tests S1 to S19 with evidence, for the hosted system and for the rehearsal. |

The API refuses unsafe settings at start-up:

- Staging and production refuse `AUTH_MODE=dev`, a missing `DATABASE_URL`, a weak `SESSION_SECRET`,
  an in-memory rate limiter and a sign-in limit above 60/min.
- Production also refuses `SIMULATION=on`, `AUTO_SEED=on` and a weak `PAYMENT_WEBHOOK_SECRET`.
- OIDC requires `OIDC_ISSUER` and `OIDC_JWKS_URL`.
- Invitation acceptance requires the identity provider's `email_verified: true` (C.4.6). Set `OIDC_EMAIL_VERIFIED=implied` only for an
  IdP that REAP has approved as issuing verified addresses alone, and record that approval. An explicit `false` is refused in both modes.

**Tropos Transition (opt-in, C.4.6).** The image contains the Transition web app, but staging keeps it off:
- `CAP_TRANSITION_MRV` defaults to `off`, so every `/v1/transition` route answers `503 capability_disabled`.
- Enabling it needs both settings, and only once the institutional pilot is authorised:
  `CAP_TRANSITION_MRV=live docker compose -f deploy/compose.staging.yml --profile transition up -d`.
- Synthetic datasets stay excluded in staging (`REPORTS_INCLUDE_SYNTHETIC=off`).
- `scripts/staging-smoke.mjs` checks the off state, the enabled state (sign-in and role required) and the web app's health.
- **Container smoke with Transition (C.5.3, CI job `docker-transition`):**
  - **Override:** `compose.smoke-transition.yml` (CI only) enables `CAP_TRANSITION_MRV=live` and starts the `transition` profile.
  - **Checks run by `scripts/container-smoke.mjs` with `TRANSITION_URL`:**
    - the platform administrator has onboarding only;
    - a fictional demonstration jurisdiction is onboarded through the API;
    - an institutional account is created through the invitation flow and reads its jurisdiction through the web app;
    - onboarding, other data and the platform console are refused to the wrong people;
    - every container stops cleanly.
  - **Default job:** the commercial smoke (`docker` job) keeps checking that Transition is **off** (503 `capability_disabled`).

**Variables for an enabled Transition** (in addition to the staging set):
- `CAP_TRANSITION_MRV=live`;
- the compose `--profile transition`;
- `REPORTS_INCLUDE_SYNTHETIC=off` (already the default in this file).

The web app needs `TROPOS_API_URL` (set in the compose file) and `HSTS` behind TLS.
- `scripts/staging-smoke.mjs` checks these guards end to end (CI runs it on PostgreSQL).

Procedure: [`docs/110`](../docs/110-private-staging-one-page.md), one page in the order of the work; the environments and their guards: `docs/20-environments.md`. The compose file runs a one-shot `migrate` service before
the API. CI builds the image and rehearses this topology on every change.

Secrets (`POSTGRES_PASSWORD`, `SESSION_SECRET`, `PAYMENT_WEBHOOK_SECRET`, S3 keys, vendor keys) belong in the host's secret store,
never in a committed file. `scripts/check-secrets.mjs` blocks common secret patterns in CI.

**REAP owns** the source code, data, infrastructure accounts and IP. Any staging host must be
registered under REAP-controlled accounts, with REAP holding the admin credentials.
