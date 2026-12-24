# Owner's guide: domain, hosting and first deployment (C.9.0.13)

This guide is written for the owner (REAP), not for developers. It explains, in order, what to buy or choose, what to hand to the engineer who deploys, and what to check afterwards.

**Nothing in this guide has been bought, configured or published.** Every step needs your decision (the owner action numbers refer to the [owner action register](qa/owner-action-register.md)). The technical detail behind each step is in:
- [78 Staging setup](78-staging-setup-guide.md);
- [80 Dokploy staging package](80-dokploy-staging-package.md);
- [81 Domains and DNS](81-domains-dns-and-website.md).

Prices are illustrative and must be checked on the provider's site before purchase ([80 §9](80-dokploy-staging-package.md#9-cost-estimate-illustrative-to-verify-before-purchase)).

## The picture in one paragraph

You will rent:
- **one Linux server** that runs the Tropos web apps inside Docker, managed through **Dokploy** (a free, self-hosted control panel);
- a **managed PostgreSQL database**, so backups and patching are the provider's job;
- a **private storage bucket** for documents;
- an **identity provider** for sign-in with two-factor authentication;
- an **e-mail sending service** for invitations.

**Cloudflare** manages your domain name and points the sub-domains (`operations.`, `energy.` …) at the server. Staging comes first; production only after staging passes its acceptance tests.

## Step by step

| # | Step | You decide or provide | Hand to the engineer | Owner action |
|---|---|---|---|---|
| 1 | **Domain** | Register the domain (any registrar), then move its DNS to Cloudflare (free plan is enough). Turn on registrar lock and two-factor sign-in on both accounts | Cloudflare access limited to the DNS of that zone (an API token scoped to "Zone DNS edit" for that zone only) | OA-09 |
| 2 | **Server** | A Linux VM (Ubuntu LTS), about 4 vCPU, 8 GB RAM, 80 GB disk, in a region close to your users. Choose a provider with snapshots | SSH access for the engineer's key only (no passwords). Firewall: 22 from named addresses only; 80 and 443 open; nothing else | OA-10 |
| 3 | **Dokploy** | Nothing to buy. The engineer installs it on the server. The Dokploy panel must not be reachable from the internet except through an SSH tunnel or an allow-list | Confirmation of who may use the panel (named people, with two-factor) | OA-10 |
| 4 | **Database** | A managed PostgreSQL 16 service (in the same region as the server), with daily backups and point-in-time recovery | The connection details, given **only** through Dokploy's secret settings. The engineer runs `deploy/managed-db-setup.sql`, which creates the two restricted Tropos roles. The connection must use TLS with certificate verification (`sslmode=verify-full` and the provider's CA certificate as `sslrootcert=`); Tropos refuses an unencrypted database in staging and production | OA-11 |
| 5 | **Object storage** | An S3-compatible bucket, **private**, with versioning on | An access key limited to that one bucket | OA-12 |
| 6 | **Sign-in (OIDC)** | An identity provider (for example a managed OIDC service). Require two-factor for administrators | Client ID and secret; the redirect addresses the engineer gives you to register (one per web app) | OA-13 |
| 7 | **E-mail** | A transactional e-mail provider and a sending sub-domain (for example `mail.<domain>`). Add the SPF, DKIM and DMARC records it gives you in Cloudflare | SMTP host and credentials (or the provider's API key), via Dokploy secrets. Until then e-mail stays **off**, and invitations are shown as links to copy | OA-19 |
| 8 | **Monitoring** | An external uptime monitor (free tiers exist) watching each app's `/healthz` and the API's `/readyz`; an error-alert destination (an e-mail address or chat webhook) | The alert webhook address (`ALERT_WEBHOOK_URL`) | OA-10 |
| 9 | **Backups** | Accept the provider's retention (at least 7 days of point-in-time recovery for staging, 30 for production) | The engineer runs a **restore drill** to a scratch database and records the result before any pilot | OA-11 |
| 10 | **First deployment** | Approve the release to deploy (a specific image tag, never "latest") | — | OA-07, OA-08 |
| 11 | **Initial administrator** | Name the first platform administrator (a person, with two-factor) | The engineer runs `cli.mjs bootstrap-admin <e-mail>`. It produces a single-use invitation link. Send it to that person through a separate channel; it expires | — |
| 12 | **Acceptance** | Attend the staging acceptance tests ([80 §10](80-dokploy-staging-package.md#10-staging-acceptance-tests)) and sign them off | — | OA-14 |

## Cloudflare settings (staging)

- **DNS records:** `operations.staging`, `energy.staging` (and `transition.staging` only once that pilot is authorised), each an `A` record to the server's address.
- **Proxy:** staging uses **"DNS only" (grey cloud)**, so that the server obtains its own certificates and sees real visitor addresses. Do **not** switch on the Cloudflare proxy (orange cloud) for staging. Production may use it only with the production edge configuration: `deploy/compose.edge-cloudflare.yml` (3 trusted hops), Traefik trusting only Cloudflare's addresses, a firewall that admits only Cloudflare, and SSL mode **Full (strict)** ([C.9.2 evidence §1](qa/c9.2-deployment-and-recovery-evidence.md)).
- **Do not create** an `api.` record unless the engineer asks; it needs a different configuration.
- **Corporate website:** a separate static site (`apps/website`). It is built **not for publication** by default. It is online on `tropos.systems` since 24 December 2026, by decision of the owner and without a review by counsel, which is still advised (OA-15).

## Incident response (minimum before any pilot)

| Item | What is needed |
|---|---|
| Named owner | One person accountable for incidents, plus a deputy |
| Contact route | Where alerts go (step 8) and how the owner is reached out of hours |
| Severity | Sev 1 = data exposure or all users down; Sev 2 = one product down; Sev 3 = degraded |
| First actions | Sev 1: switch off the affected app in Dokploy; preserve logs; do not delete data. AI problems: platform console → AI emergency switch **off** |
| Rollback | Redeploy the previous image tag ([80 §8](80-dokploy-staging-package.md#8-backup-restore-and-rollback)); restore data only if a migration damaged it |
| Notification | Counsel decides whether customers or a regulator must be told (data-protection law of the territory) |
| Review | Written note within 5 working days: cause, effect, fix, prevention |

## What not to do

- Do not give anyone the database owner password for day-to-day use. Tropos runs with a restricted role so that row-level security protects each organisation's data.
- Do not open database, worker or virus-scanner ports to the internet. The deployment check refuses this.
- Do not deploy the local rehearsal file (`compose.staging.local.yml`) to a server. It is for a developer's machine only, and the API refuses its marker in production.
- Do not switch on AI, payments, real chargers or inverters, or institutional data sharing as part of the first deployment. Each has its own approval.
