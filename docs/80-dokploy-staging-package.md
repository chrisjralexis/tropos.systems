# Dokploy staging package (C.8.4)

Status: **template, not provisioned.** Choosing a host, buying a server or managed database, pointing DNS and deploying all need REAP approval (owner actions OA-10 to OA-14). Validate the configuration offline first with `node scripts/check-deploy.mjs` (topology) and `node scripts/check-deploy.mjs --env <file>` (an operator's env file; values are never printed). The whole package is rehearsed with its real settings in CI (§10).

## 1. Topology

```mermaid
flowchart LR
  U[Browsers and Driver app] -->|HTTPS 443| T[Traefik via Dokploy\nTLS, HTTP to HTTPS redirect]
  subgraph host[Staging host: only 22 admin-restricted, 80, 443 open]
    T --> OPS[operations web + BFF :3000]
    T --> EN[energy web + BFF :5174]
    T -. only when authorised .-> TR[transition web + BFF :5176]
    subgraph backend[private backend network]
      OPS --> API[Core API :4000\nENGINE=off]
      EN --> API
      TR --> API
      W[worker\nENGINE=on, exactly one]
      M[migrate one-shot]
      C[ClamAV clamd]
      API --> C
    end
  end
  API -->|TLS| PG[(Managed PostgreSQL 16\nnon-superuser owner, RLS)]
  W -->|TLS| PG
  M -->|TLS| PG
  API --> S3[(Private object storage)]
  API --> IDP[Managed OIDC identity provider]
```

- Browsers reach the API **only** through a web server's same-origin proxy (BFF). That is why `TRUSTED_PROXY_HOPS=2` (Traefik + BFF).
- `api.staging.` is **not** routed in this phase. If it is routed later (for mobile or external clients), that router must use `TRUSTED_PROXY_HOPS=1` on a separate API service. The validator enforces this.
- The worker, migrations and ClamAV have no router and no host port.

## 2. Files

| File | Purpose |
|---|---|
| `deploy/compose.staging.yml` | Base topology (no host ports, no database container, switches pinned off) |
| `deploy/compose.dokploy.yml` | Traefik labels for the web hosts on `dokploy-network` |
| `deploy/compose.staging.local.yml` | Local rehearsal and the CI smoke only: PostgreSQL stand-in and loopback ports |
| `deploy/managed-db-setup.sql` | Owner role and database on the managed PostgreSQL, plus verification queries |
| `deploy/staging.env.example` | Variable template (placeholders only) |
| `scripts/check-deploy.mjs` | Offline validator (topology and env file) |

## 3. Dokploy instructions

1. **Server.** Ubuntu LTS, at least 4 vCPU and 8 GB RAM (ClamAV needs about 1.5 GB). Install Dokploy with its documented installer. Restrict SSH to named addresses with key authentication only.
2. **Project.** Create a project `tropos-staging` with a **Compose** service from this repository.
   - Branch: the release branch, or a pinned commit.
   - Compose path: `deploy/compose.staging.yml`.
   - Additional compose file: `deploy/compose.dokploy.yml`.
3. **Environment.** Enter the variables from §4 in Dokploy's Environment tab (secrets there, never in git). Set `TROPOS_IMAGE` to the digest of the published image; a tag is refused. Never build on the server.
4. **Database.** Run `deploy/managed-db-setup.sql` once as the provider's administrator ([110 §4](110-private-staging-one-page.md#4-first-deployment), step 2). It must end with 0; it makes the roles, their rights and the database, and nothing has to be granted after the migration (C.11A). Allow-list the server's egress address on the database firewall.
5. **Validate.** On an administrator's machine, against the same values. The second form also compares the file with what Docker would run: a variable left in the shell silently wins over the file.

   ```bash
   node scripts/check-deploy.mjs --env staging.env
   # Through a pipe, never into a file: the resolved configuration has every secret in clear text
   docker compose --env-file staging.env -f deploy/compose.staging.yml -f deploy/compose.dokploy.yml config --format json | node scripts/check-deploy.mjs --env staging.env --resolved -
   ```
6. **Deploy manually.** No automatic deploy on push: disable Dokploy auto-deploy and webhooks for this service. Run the migration preflight (§6), then deploy.
7. **Verify.** Run the acceptance tests in §10.

## 4. Environment variable matrix

| Variable | Dev | Staging | Production | Notes |
|---|---|---|---|---|
| `TROPOS_ENV` | development | staging | production | |
| `DATABASE_URL` | local | managed, `sslmode=verify-full`, runtime login `tropos_runtime` (C.9V) | same, separate instance | secret |
| `MIGRATION_DATABASE_URL` | — | same database, schema owner `tropos_owner`; migrate job only | same, separate instance | secret |
| `AUTH_MODE` | dev | oidc | oidc | dev sign-in refused outside development |
| `OIDC_ISSUER`, `OIDC_JWKS_URL`, `OIDC_AUDIENCE`, `OIDC_CLIENT_ID` | — | IdP staging tenant | IdP production tenant | https only |
| `OIDC_CLIENT_SECRET` | — | web servers only, if confidential | same | secret; never on the API |
| `SESSION_SECRET`, `PAYMENT_WEBHOOK_SECRET` | any | 48+ random characters | 48+, separate values | secret; rotate with `SESSION_SECRET_PREVIOUS` |
| `TRUSTED_PROXY_HOPS` | 0 | 2 | 2 | 1 only for a directly routed API |
| `RATE_LIMIT_STORE` | memory | postgres | postgres | |
| `OBJECT_STORAGE`, `S3_*`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | local | s3 (private bucket) | s3 | keys are secrets |
| `S3_SERVER_SIDE_ENCRYPTION` | — | `AES256` | `AES256` | `provider-default` only for a provider that refuses the request and documents that it always encrypts, such as Cloudflare R2 ([78 §1](78-staging-setup-guide.md#1-infrastructure-requirements)) |
| `UPLOAD_SCANNER` | none | clamav | clamav (required) | |
| `DEPLOYMENT_PROFILE` | demo | beta_staging | energy_production etc. | |
| `CAP_TRANSITION_MRV` | live (demo) | off | off | on only with institutional authorisation |
| `CROSS_PRODUCT_REPORTING` | off | **off (pinned)** | refused on | |
| `ENERGY_CONNECTORS` | off | **off (pinned)** | per verified connector | |
| `CHARGING_ADAPTER` | sim | **sim (pinned)** | citrineos once verified | |
| `MAIL_PROVIDER` | log | off | off until a provider is chosen | `log` refused outside dev/test |
| `AI_PROVIDER` | off / mock | **off (pinned)** | off (mock refused) | [83](83-tropos-intelligence.md) |
| `WEB_URL_*` | localhost | `https://<product>.staging.<domain>` | `https://<product>.<domain>` | used in e-mail links |
| `ERROR_REPORT_URL`, `ALERT_WEBHOOK_URL` | — | set | set | secret |

## 5. Firewall and HTTPS checklist

- [ ] Inbound: 80 and 443 from anywhere; 22 from named administrator addresses only. Nothing else, including the Dokploy panel port: reach the panel through an SSH tunnel or an allow-list.
- [ ] Database reachable only from the server's address, TLS required, no public superuser login.
- [ ] Let's Encrypt certificates via Traefik for each host; HTTP redirects to HTTPS; `HSTS=on` (preload only after the domain is final).
- [ ] `docker ps` shows no `0.0.0.0` port mappings except Traefik.
- [ ] Unattended security updates on; Docker log rotation set.
- [ ] Backups of the database and object storage verified (§8) before any invited user signs in.

## 6. Build, deploy and migration preflight

```bash
# Build (CI does this on every PR; the image is tagged with the commit)
docker build -f deploy/Dockerfile --build-arg GIT_SHA=<sha12> -t <registry>/tropos:<sha12> .
# Preflight against the staging database (read-only; stops on findings)
npm run db:preflight -- "$DATABASE_URL"
# Backup before migrating
scripts/db-backup.sh ./backups
export COMPOSE="docker compose -p <project> --env-file staging.env -f deploy/compose.staging.yml -f deploy/compose.dokploy.yml"
# First deployment: managed-db-setup.sql has ended with 0; migrate, start
$COMPOSE run --rm migrate && $COMPOSE up -d
# Every later update: migrate with the SAME image the app will run; the two API copies one after the other; then the rest
$COMPOSE run --rm migrate && scripts/rolling-restart.sh && $COMPOSE up -d
```

## 7. Observability

- **Health:** `/healthz` (liveness) and `/readyz` (database, build SHA) on the API. Each web server has `/healthz`. Container health checks are defined in the compose file.
- **Logs:** structured JSON to stdout. Use Dokploy's log viewer, or ship to a log service (owner choice).
- **Errors and alerts:** `ERROR_REPORT_URL` and `ALERT_WEBHOOK_URL`. These alerts fire: dead jobs, AI budget thresholds, the AI emergency switch, and security events.
- **Platform console:** jobs, messages (including `unknown` outcomes), integrations, AI budgets and usage.
- **External uptime:** `/healthz` on each public host, and `https://<operations host>/api/readyz` for the API and its database, expecting `"status":"ready"` in the answer. Without `/api` the web server answers with its own page and 200, whatever the API does.

## 8. Backup, restore and rollback

| Item | Method | Drill |
|---|---|---|
| Database | Provider point-in-time recovery; every night `scripts/backup-nightly.sh`, with a copy at another provider; `scripts/db-backup.sh` before every deploy | [58 §3](58-operations-runbook.md), on a second database |
| Object storage | Bucket versioning, plus `scripts/objects-backup.sh` | `scripts/objects-restore.sh` to a scratch bucket, then `cli.mjs documents-verify` |
| Rollback (code) | Set `TROPOS_IMAGE` to the previous digest and update as in §6, without the migration. **Not to rc.2 without a decision:** rc.2 shows a closed facility as operating ([42](42-deployment.md#from-100-rc3-back-to-100-rc2-only-after-a-decision)) | Practised in the acceptance tests |
| Rollback (data) | Restore the pre-deploy backup only if a migration damaged data ([79 §6](79-release-manifest-and-consolidation.md#6-rollback)) | |

## 9. Cost estimate (illustrative, to verify before purchase)

These are assumptions, not quotes. Prices vary by provider and region and change over time.

| Item | Assumption | Monthly (USD) |
|---|---|---|
| Staging server (4 vCPU, 8 GB) | Mainstream VPS provider | 25–60 |
| Managed PostgreSQL 16 (small, backups, TLS) | Single node, staging | 15–60 |
| Object storage (< 50 GB) | S3-compatible | 1–5 |
| Identity provider | Free or developer tier for under 50 users | 0–25 |
| Domain and DNS | One domain | 1–2 |
| Error reporting and uptime | Free tiers | 0–30 |
| AI (off in staging; mock is free) | [88 §4](88-commercial-guide-and-cost-model.md#4-ai-operating-cost-model) | 0 |
| **Total** | | **≈ 45–180** |

## 10. Staging acceptance tests

One command runs them and writes the evidence: `scripts/staging-acceptance.mjs`. For each test it records the environment, the commit and the digest of the image, the profile, the time, what was expected, what was seen,
and who has still to look. **A hosted result and a rehearsal are kept apart:** in a rehearsal every hosted result is `BLOCKED`, whatever the substitute did.

| # | Test | Passes when | Also needs |
|---|---|---|---|
| S1 | Settings | Nothing is missing, contradictory or unsafe, and Docker would run what the file says | — |
| S2 | What can be reached | From outside only 80, 443 and the restricted 22 | Engineer |
| S3 | HTTPS on every web host | Trusted certificate for more than 14 days, http leads to https, security headers | — |
| S4 | The Core API has no public address | No host leads to it; through a web host an unsigned request is refused | — |
| S5 | Sign-in and the session after it | Protected cookie; refresh and sign-out work; no second factor, no privileged role | Engineer, with the real identity provider |
| S6 | The deployed version | Staging profile, expected build and schema, no synthetic charging sites, Transition only if chosen | — |
| S7 | Database | Every migration applied; the running login owns nothing; verified encryption; separation of customers on | — |
| S8 | The way back | The copy made before the change is restored into a second database and verified; an earlier image only where [42](42-deployment.md#versions-and-rollback) allows it | Engineer |
| S9 | Copies of database and files (§8) | The same rows, and every file matches its recorded hash | Engineer |
| S10 | External AI | Off; the Energy Copilot answers with evidence and says so | — |
| S11 | A malicious file (EICAR) | Refused with 422, never stored, a security event; a clean file is stored | — |
| S12 | Two customers | The same role in another organisation gets nothing of the first one | — |
| S13 | Payments, manufacturers, equipment | Simulated or off | — |
| S14 | The platform administrator | Cannot read or change a customer's energy data without that customer's approval | — |
| S15 | The scanner stops | An upload is available to nobody until it answers again; nothing else stops | Engineer |
| S16 | One API copy after the other is restarted | No failed request while people work | Engineer |
| S17 | Field and gateways | The gateway host answers four signed paths and nothing else; without the profiles neither exists | — |
| S18 | An alert | Arrives where the incident owner reads it | Incident owner |
| S19 | The audit chain | No break, also after a restore | — |

### On the staging system

```bash
# 1. The inside: settings, exposure, the API's own verification, one test alert. From a checkout of the release, with access to
#    the server's Docker (on the server, or with DOCKER_HOST=ssh://…). Values of settings are never written.
COMPOSE="docker compose -p <project> --env-file staging.env -f deploy/compose.staging.yml -f deploy/compose.dokploy.yml" \
  node scripts/staging-acceptance.mjs --collect --env staging.env --out inside.json
# 2. The outside, from another place than the server.
node scripts/staging-acceptance.mjs --class hosted --domain staging.<domain> --profiles field,edge \
  --commit <commit> --image sha256:<digest> --build <first 12 characters of the commit> --inside inside.json --manual manual.json --out evidence/
```

- **Two synthetic customers** are needed for S10 to S14: each with an energy manager and one facility. Sign in as each of them and as the administrator, and give the tokens as environment variables for this one call:
  `ACCEPT_ADMIN_TOKEN`, `ACCEPT_MANAGER_A_TOKEN`, `ACCEPT_MANAGER_B_TOKEN`, `ACCEPT_SITE_A`. They end after minutes, are never written, and the evidence is searched for them before it is saved. Without them the tests say "not executed".
- **What a person has seen** goes into `manual.json`: `[{ "id": "S5", "status": "pass", "actual": "…", "reviewer": "<role>", "at": "<time>" }]`. Such a result never replaces a failure of the program.
- **S8, S9, S15 and S16** are done by hand on the server ([runbook](58-operations-runbook.md)) and entered the same way.
- The evidence names no person and holds no secret. It belongs in the private record of the deployment, not in this public repository.
- The owner decides on acceptance (OA-37). The command only says whether all nineteen passed.

### The rehearsal on one machine

`scripts/staging-rehearsal.mjs` runs the same files with the **real staging settings**: managed-style PostgreSQL over verified TLS, S3 storage over TLS, an https identity provider, Traefik with the labels of `compose.dokploy.yml`, ClamAV. Only the outside is a stand-in (`deploy/rehearsal/`). It needs Docker, openssl and about 6 GB of memory.

```bash
docker build -f deploy/Dockerfile --build-arg GIT_SHA=$(git rev-parse --short=12 HEAD) -t tropos:rehearsal .
node scripts/staging-rehearsal.mjs up --image tropos:rehearsal --profiles field,edge,transition
node scripts/staging-rehearsal.mjs accept     # S1 to S19, as far as one machine can
node scripts/staging-rehearsal.mjs gateway    # the real gateway agent and a field visit, through TLS
node scripts/staging-rehearsal.mjs roll       # both API copies restarted while six people work; --image <next> for a whole update as in §6
node scripts/staging-rehearsal.mjs recover    # S8, S9: backup, a new database server and bucket, restoration, proof
node scripts/staging-rehearsal.mjs faults     # S15 and eleven more: what happens when a part fails (58 §7)
node scripts/staging-rehearsal.mjs down       # removes containers, data, passwords and keys
```

CI does this for every pull request. **It is never an acceptance:** no public certificate, no provider, no real identity provider, no server.
