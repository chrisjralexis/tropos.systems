> **Historical (Phase 1).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Local setup](handbook/04-local-setup.md) in the [developer handbook](handbook/README.md).

# 12–15 · Local, Replit, mobile and deployment guides

## 12 · Local setup

Prerequisites: Node 22+, npm 10+, Git. PostgreSQL 16 is optional (PGlite is embedded).

```sh
git clone https://github.com/chrisjralexis/tropos.systems && cd tropos.systems
git checkout feature/tropos-phase5.1-product-polish   # latest work; main does not contain the ecosystem yet
npm install                 # one install for every workspace
cp .env.example .env        # optional; defaults work for development
npm run dev                 # API :4000 · Energy :5174 · Operations :3000 (/live)
```

- API only: `npm run dev:api` (auto-migrates and seeds synthetic data into in-memory PGlite; set `PGLITE_DIR=.pglite` to persist).
- With PostgreSQL: `DATABASE_URL=postgres://owner:pass@localhost:5432/tropos npm run db:reset` then `npm run dev:api`. The login role needs `CREATEROLE`, or a DBA runs `GRANT tropos_app TO <login>` (see `database/README.md`).
- Smoke test: `services/core-api/scripts/smoke.sh` (with the API running).
- Before pushing: `npm run check`.

## 13 · Replit

**Whole ecosystem, one command:** `npm run demo` builds Operations, exports the Driver for the web (first run only; `-- --rebuild` to refresh) and starts the Core API (4000), Operations (3000), Energy (5174) and Driver web (8081). Open **http://localhost:3000/start.html**, the Tropos Experience Centre, which links every app and demonstration role. On Replit the Run button does the same (private preview only; `.replit` maps the ports). **Replit compatibility has not been verified in a real Replit workspace**: the port mapping in `.replit` and the Experience Centre's Replit link rule are untested there. The demo refuses to start outside development, reports occupied ports instead of stopping other processes, waits for each app to become healthy and shows their status, and stops only what it started (Ctrl+C). `npm run demo:smoke` starts everything, checks every Experience Centre link, and shuts down; it runs in CI. Staging templates (not provisioned) are in `deploy/`.

1. **Import from GitHub** → `chrisjralexis/tropos.systems`. The repo is private, so authorise the Replit GitHub app for it. Select branch `feature/tropos-ecosystem-foundation`.
2. The root `.replit` runs `npm install && node scripts/dev-all.mjs` (Node 22 module).
3. Webview port **3000** → Operations (`/live` for the API console, `/operations.dc.html` for the design prototype). Port **5174** → Energy. Port **4000** → API.
4. No secrets are required for the sandbox. Use Replit **Secrets** (never `.env` in the repo) for anything else.
5. Keep the Repl **private**; don't publish a deployment. Data is synthetic, but dev sign-in has no passwords by design.

Replit cannot build or run the native iOS/Android Driver. It can serve the Driver's **web** build (`npm run dev:driver`) for UI review only.

## 14 · Mobile development (Tropos Driver)

```sh
cd apps/driver
npx expo start              # scan the QR with Expo Go (iOS/Android) — demo mode
EXPO_PUBLIC_TROPOS_API_URL=http://<your-LAN-IP>:4000 npx expo start --clear   # live sandbox mode
```

- `EXPO_PUBLIC_*` variables are **inlined at bundle time and are public**. Restart with `--clear` after changing them. Never put secrets there.
- On a phone, `localhost` is the phone itself: use the laptop's LAN IP and add it to the API's `CORS_ORIGINS` (native apps don't need CORS; Expo web does).
- Expo SDK 57 docs: https://docs.expo.dev/versions/v57.0.0/ (`AGENTS.md` requires reading the versioned docs before changing Expo code).
- Store builds: EAS Build (`eas build -p ios|android`) needs an Expo account, Apple Developer and Google Play accounts **owned by REAP**, and `app.json` identifiers (`ios.bundleIdentifier`, `android.package`). These aren't set yet.
- The map runs Leaflet inside a WebView with Esri tiles and public OSRM routing. Both need licensed or self-hosted replacements before launch (see 07).

## 15 · Deployment (proposed — not yet provisioned)

| Component | Recommended starting point | Notes |
|---|---|---|
| PostgreSQL | Managed Postgres 16 (e.g. Supabase, Neon, AWS RDS) with PITR backups | Separate dev/staging/prod projects; run migrations from CI |
| Identity | Managed OIDC (e.g. Supabase Auth) → `AUTH_MODE=oidc` | MFA for operator/admin roles |
| Core API | Container or Node host (e.g. Render, Fly.io, Railway, Cloud Run): `npm run start -w @tropos/core-api` | Health `/healthz`, readiness `/readyz`; ≥2 instances needs a shared rate-limit store |
| Energy / Operations web | Static hosting (`vite build`) / Node host for Operations | Same-origin `/api` proxy or CORS allow-list |
| OCPP | CSMS on an always-on VM/container with a static IP and TLS (WSS) | Separate from web hosting (ADR-0006) |
| Mobile | EAS Build + Submit | REAP-owned store accounts |

Environment promotion: `feature/*` → PR (CI green, review) → `main` → **staging** (synthetic + invited testers) → **production** (only after the Phase 4 gates in [12-plan.md](12-plan.md)). Hosting prices weren't validated in this session; get current quotes before committing (indicative monthly sandbox/staging footprint: low tens of US$; production with HA and backups: low hundreds).
