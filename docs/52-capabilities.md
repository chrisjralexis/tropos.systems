# 52 · Deployment profiles and subsystem capabilities

**Problem solved (Phase 5, P0).** Production configuration refused simulation, but the API also refused to
start without simulation, because no production charging or payment adapter existed. Production could
therefore never start. Each subsystem now has its own mode, and a deployment runs only what it is allowed
to run.

## 1 · Modes

| Mode | Meaning |
|---|---|
| `off` | Not offered. The API refuses its routes with **503 `capability_disabled`**. Its adapter is a "disabled" adapter that throws, and its background jobs do not run. |
| `simulated` | A synthetic adapter: simulator, sandbox provider or synthetic vendor data. **Never allowed in production.** |
| `live` | A real implementation. For integrations, only where a verified adapter exists. |

There is **no silent fallback.** An impossible combination stops start-up with an explanation.

## 2 · Subsystems and default modes per profile

| Capability | demo / sandbox / beta_staging | energy_production | operations_production | full_production |
|---|---|---|---|---|
| energy_monitoring | simulated | live | live | live |
| energy_services | live | live | live | live |
| fleet | live | off | live | live |
| charging | simulated | off | off | live\* |
| payments | simulated | off | off | live\* |
| wallets | live | off | off | live\* |
| telematics | simulated | off | off | live\* |
| subscriptions | live | live | live | live |
| notifications | live | live | live | live |
| reporting | live | live | live | live |
| platform_admin | live | live | live | live |

\* **`full_production` is refused today.** No payment provider is verified, and no telematics provider is
implemented. `charging=live` additionally needs `CHARGING_ADAPTER=citrineos` and a verified CSMS. The
unverified CitrineOS opt-in is refused in production.

**Overrides:** `CAP_<NAME>=off|simulated|live`, for example `CAP_CHARGING=off`.

**Profile selection:** `DEPLOYMENT_PROFILE` is required in production. It defaults to `sandbox` in
development and test, and to `beta_staging` in staging.

## 3 · Validation rules (`services/core-api/src/config.ts`, `resolveCapabilities`)

- **Production** needs a `*_production` profile and no simulated capability. `SIMULATION=on` is refused.
- Internal subsystems (energy_services, fleet, wallets, subscriptions, notifications, reporting, platform_admin) have no simulated mode.
- `payments=live` and `telematics=live` are refused until providers are verified.
- `charging=live` requires `CHARGING_ADAPTER=citrineos`. `charging=simulated` requires the simulator.
- `wallets` require `payments`, because top-ups go through the provider.
- `subscriptions` require `platform_admin`.
- `SIMULATION` is derived: on if any capability is simulated. Setting it to off while something is simulated is refused.
- `PAYMENT_WEBHOOK_SECRET` is required in production only when payments are not off.

## 4 · Enforcement and discovery

- **Server:** a middleware maps route prefixes to capabilities (`CAPABILITY_ROUTES` in `packages/shared/src/capabilities.ts`) and refuses disabled ones before authentication. Disabled adapters also throw (defence in depth). The engine skips jobs of disabled subsystems.
- **Discovery:** `GET /v1/capabilities` (public) returns the environment, the profile, and each subsystem's mode, label and note.
- **Operations:** roles that depend on a disabled subsystem are not offered (operator needs charging, fleet roles need fleet). A clear message is shown if no role remains.
- **Driver:** if charging is off, starting a session shows "Charging is not available in this Tropos deployment yet" without calling the API.
- **Energy:** energy-only deployments are its primary target. Nothing is hidden.

## 5 · Evidence

| Check | Coverage |
|---|---|
| `services/core-api/test/capabilities.test.ts` | Valid and invalid combinations; route mapping; an energy-only API refusing charging, wallets, payments and fleet (503) while serving energy |
| `scripts/profile-smoke.mjs` (CI, PostgreSQL job) | Builds the production bundle, migrates, and starts the real server with `TROPOS_ENV=production`, `DEPLOYMENT_PROFILE=energy_production`, OIDC, Postgres rate limits and ClamAV configured. Nine checks: starts, no simulated capability, charging and webhooks refused, energy requires authentication, no dev sign-in. |

**Templates:** `deploy/energy-production.env.example` (first pilot) and `.env.example`.
