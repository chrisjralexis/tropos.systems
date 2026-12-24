# 67 · Deployment runbook for REAP-controlled accounts (Phase 6 WS2)

**Status:**
- **Ready in code:** templates, guards, verification and the deploy sequence.
- **Not provisioned:** no accounts, credentials or infrastructure exist. Every step marked **REAP** needs an account opened in REAP's name. Engineering must not create or pay for any service without written approval.

## 1 · What is deployed

```
                Internet ──TLS──► Load balancer / CDN (managed certificate, HSTS)
                                   │
          ┌────────────────────────┼───────────────────────────┐
          ▼                        ▼                           ▼
  Operations web (BFF)     Energy web (BFF)              Core API × 2 (ENGINE=off)
  apps/operations/server   apps/energy/server            /healthz /readyz /v1/*
          └──────────── cookie session → API ─────────────┘    │
                                                               ├─► Managed PostgreSQL 16 (PITR, TLS, non-superuser owner)
  Worker × 1 (ENGINE=on): jobs, sealing, timeouts ─────────────┤
                                                               ├─► S3-compatible private bucket (SSE, versioning)
                                                               ├─► ClamAV (clamd, private network only)
                                                               └─► IdP (OIDC + MFA) · error reporting · alert webhook
```

There is one container image, `tropos:<git-sha>`, built and smoke-tested by CI. It runs as:
- the API;
- the worker;
- `cli.mjs migrate` and `cli.mjs verify`;
- the two web servers.

Tropos Driver ships through the app stores (Phase 6C), not this topology.

## 2 · Cloud-provider decision matrix

**Basis of the figures:**
- Costs are the docs/43 planning ranges (official pricing pages checked 30 Nov 2026), not quotes.
- Region facts are general knowledge as of 2026 and **must be confirmed on the provider's pages before signing**.

| Criterion | DigitalOcean (App Platform + Managed PostgreSQL + Spaces) | Render (web services + PostgreSQL) | AWS (ECS Fargate or Lightsail + RDS + S3) | Regional or Caribbean colocation |
|---|---|---|---|---|
| Pilot cost (staging + energy pilot) | US$60–185/month (docs/43) | Similar order (docs/43) | Usually higher at pilot size; more line items | Not assessed (quotes needed) |
| Nearest regions to Grenada | New York, Toronto (verify) | Virginia, Ohio (verify) | us-east-1 (Virginia); São Paulo (verify) | In-region (e.g. Trinidad, Barbados, Jamaica): not assessed |
| Data residency | No Caribbean region. Acceptable only if counsel confirms that Grenada's data-protection law allows hosting abroad | Same | Same; widest compliance documentation | Strongest residency story if a ministry requires in-region hosting |
| Operational complexity | Low | Low | Medium to high (needs infrastructure-as-code skills) | High (REAP or a partner operates it) |
| Point-in-time recovery | Yes (managed PostgreSQL) | Yes (paid plans) | Yes (RDS) | Depends on operator |
| Private network for ClamAV and the worker | Yes (VPC) | Private services | Yes (VPC) | Depends |
| Caribbean expansion | Fine for multi-country SaaS from one region | Fine | Best for many regions, larger scale, government compliance asks | Per-country deployments, if sovereignty demands it |
| **Recommendation** | **Pilot (Stage A): first choice**, for lowest effort | Equal alternative | Revisit at commercial scale or for government data needing documented controls | Only if a government partner requires in-region hosting (Tropos Transition, Phase 6T) |

**Decision needed from REAP:**
1. Provider.
2. Region.
3. Whether counsel accepts hosting outside Grenada for Energy client data.
4. For Tropos Transition: whether government data needs separate, possibly in-country, hosting (docs/69).

## 3 · Required services and settings

| Service | Setting(s) | How it fails safely | Verified by |
|---|---|---|---|
| Managed PostgreSQL 16 | `DATABASE_URL` (the running login, which owns nothing), `MIGRATION_DATABASE_URL` (the owner of the schema, no superuser; the migration only), both with `sslmode=verify-full`; PITR on | Staging/production refuse to start without `DATABASE_URL` | `verify`: role is not superuser or BYPASSRLS, TLS, RLS, migrations |
| OIDC IdP with MFA | `AUTH_MODE=oidc`, `OIDC_ISSUER`, `OIDC_JWKS_URL`, `OIDC_AUDIENCE`, `OIDC_CLIENT_ID` | Dev sign-in refused outside demo; privileged roles refused without an MFA `amr` claim | `verify`: discovery issuer match, JWKS keys. MFA enrolment confirmed in the IdP (manual) |
| S3-compatible storage | `OBJECT_STORAGE=s3`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Missing keys → the API throws at first use | `verify`: probe write, read, delete |
| ClamAV | `UPLOAD_SCANNER=clamav`, `CLAMAV_HOST`, `CLAMAV_PORT` | Production refuses `none`; an unreachable scanner keeps uploads quarantined | `verify`: EICAR detected, clean data passes |
| Secrets | `SESSION_SECRET` (≥ 32), `SESSION_SECRET_PREVIOUS` (rotation), `PAYMENT_WEBHOOK_SECRET` | Weak or `dev-only` secrets refused outside demo | `config.test`, start-up |
| TLS | Managed certificate at the load balancer; `TRUSTED_PROXY_HOPS`; `HSTS=on` for the web servers | API sends `Strict-Transport-Security` (secure headers) | `verify --url`: HTTPS, HSTS, certificate expiry > 14 days |
| Error reporting | `ERROR_REPORT_URL` | Without it, errors are only logged; `verify` FAILS in staging and production | `verify` |
| Alerts | `ALERT_WEBHOOK_URL` | As above | `verify --send-test-alert` |
| Reports | `REPORTS_INCLUDE_SYNTHETIC` (default off outside demo) | Production refuses `on` | `config.test`, `report-integrity.test` |

**Templates:**
- `deploy/staging.env.example` (private staging);
- `deploy/energy-production.env.example` (Energy-only production);
- `deploy/compose.staging.yml` (topology).

Put the values in the provider's secret manager; never in a file in the repository.

## 4 · First deployment (staging first, then the Energy pilot)

1. **REAP:** open the accounts; create the PostgreSQL database and its two logins (`deploy/managed-db-setup.sql`, which must end with 0); create the bucket (private, encrypted, versioned), the IdP tenant with MFA, and the alert and error destinations.
2. Load the secrets into the provider's secret manager from the template.
3. Run the CI-built image once as a one-off task: `node services/core-api/dist/cli.mjs migrate`.
4. Start 2 API replicas (`ENGINE=off`), **exactly one** worker (`ENGINE=on`), and the Operations and Energy web servers. Start ClamAV on the private network.
5. `node services/core-api/dist/cli.mjs verify --url https://<operations host> --send-test-alert`. Every check must be PASS, except the MFA reminder, which is WARN until confirmed in the IdP.
6. Bootstrap the first administrator: `node services/core-api/dist/cli.mjs bootstrap-admin <email>`. Share the one-time token securely.
7. Run the restore drill on the provider: `scripts/backup-drill.mjs`, against a scratch database created there.

## 5 · Every later deployment

`deploy/deploy-workflow.example.yml` is the manual GitHub workflow. It is copied into `.github/workflows/` only once REAP has chosen a provider, and changes to an environment need approval. The sequence:

1. **Backup:** `scripts/db-backup.sh` to REAP-owned storage; record the backup id.
2. **Preflight:** `npm run db:preflight -- <url>`. A FAIL stops the release.
3. **Migrate:** with the new image.
4. **Roll out:** the two API copies one after the other (`scripts/rolling-restart.sh`), then the worker and the web servers (`docker compose up -d`; about 5 s of interruption for each web server).
5. **Verify:** `cli.mjs verify --url …`.

**Rollback** (docs/42, docs/66 §3):
1. **To rc.4: read [114 §5](114-upgrade-from-rc4.md#5--back-or-forward); to rc.3 or rc.2: stop and read [42](42-deployment.md#from-100-rc4-back-to-100-rc3) first.** rc.2 shows a closed facility as operating; with rc.3 one administrator can erase a person's data for good.
   For other versions: redeploy the previous image tag if every newer migration declares compatibility with it.
2. Restore the backup only if the **data** must be reverted: [58 §3](58-operations-runbook.md).

## 6 · Backups and drills

| What | How | Owner |
|---|---|---|
| Continuous | Provider PITR (7–14 days, by plan) | REAP (enable it) |
| Daily logical copy | `scripts/db-backup.sh` and `scripts/objects-backup.sh` from a scheduled job to a **second** provider or account | Engineering sets it up; REAP owns the storage |
| Restore drill | `scripts/backup-drill.mjs` monthly, and before each major release; record the result | Engineering |
| Proposed RPO / RTO | docs/58 §2: Energy pilot RPO ≤ 24 h (dump) or ≤ 15 min (PITR), RTO ≤ 8 h; charging and payments RPO ≤ 15 min, RTO ≤ 4 h | REAP to approve |
