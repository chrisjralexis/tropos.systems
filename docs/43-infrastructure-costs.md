# 43 · Infrastructure options and monthly operating-cost model

**Status: planning estimates, not quotes.** Prices change often.

* **Where the figures come from:** official pricing pages, checked 30 Nov 2026, where they were
  accessible. The pages gave entry prices but not always full plan tables, so figures are rounded
  ranges. Confirm on the live pages before committing.
* **Nothing has been provisioned.** Every account must be opened in REAP's name, with REAP's approval.

## What Tropos needs from any provider

* Containers (one image, several processes): API (≥ 1, more for redundancy), exactly one worker, two web servers.
* Managed **PostgreSQL 16** with point-in-time recovery. The app connects as a **non-superuser** owner, because row-level security must apply.
* S3-compatible private object storage; optionally a ClamAV daemon (~1–2 GB RAM for signatures).
* TLS load balancer, secret manager, logs, alert webhook.

## Options

| Tier | Recommended platform | Why | Watch out for |
|---|---|---|---|
| **Internal demo** (synthetic data, no external users) | **Replit** (`.replit` runs the demo profile) or one small VM | One command, no database to manage (PGlite) | Never publish a public deployment of the demo; data is ephemeral |
| **Secure staging / closed beta** | Managed PaaS with managed Postgres: e.g. **DigitalOcean** (App Platform + Managed PostgreSQL + Spaces) or **Render** (web services + Postgres) | Low ops effort, managed TLS, PITR available | Confirm the Postgres plan allows creating a non-superuser role (it normally does) |
| **Production (scalable)** | The same PaaS at larger sizes, or **AWS** (ECS/Fargate or Lightsail containers + RDS/Lightsail PostgreSQL + S3) | Standard building blocks, regional choice (e.g. us-east-1 is closest well-served AWS region to the Eastern Caribbean) | Higher ops complexity on AWS; keep IaC in REAP's account |

Price anchors seen on official pages:
* **DigitalOcean:** managed databases from **US$15/month**; App Platform from US$0. The full PostgreSQL plan table was not current in the sources found ([pricing](https://www.digitalocean.com/pricing), [PostgreSQL pricing doc](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/)).
* **Amazon Lightsail:** managed database from **US$15/month** (1 GB RAM, 40 GB SSD); high-availability plans cost twice the standard price ([Lightsail pricing](https://aws.amazon.com/lightsail/pricing), [billing FAQ](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-frequently-asked-questions-faq-billing-and-account-management.html)).
* **Render:** web services and Postgres are on tiered compute plans with storage billed separately. Render's own example puts a small always-on service plus a small database at about US$13/month ([pricing](https://render.com/pricing), [Postgres pricing article](https://render.com/articles/managed-postgresql-pricing-2026)).
* **Replit:** Reserved VMs are billed hourly by tier, and autoscale deployments are usage-based. Replit announced price reductions from 1 Aug 2026; confirm current rates with its calculator ([deployment pricing](https://docs.replit.com/billing/deployment-pricing)).

## Monthly operating-cost model (US$, indicative)

Synthetic volume scenarios for planning, **not business forecasts**.

| Scenario | Drivers / chargers / energy sites | Compute | PostgreSQL (with PITR) | Storage + backups | Monitoring, email, misc. | **Total / month** |
|---|---|---|---|---|---|---|
| Internal demo | synthetic | 0–25 | — (PGlite) | — | — | **0–25** |
| Closed beta (staging) | ≤ 100 / ≤ 10 / ≤ 20 | 40–80 (API, worker, 2 web, small ClamAV) | 15–60 | 5–15 | 0–30 | **60–185** |
| Small production | 1,000 / 50 / 100 | 80–200 (2 API, worker, web ×2, ClamAV) | 60–150 (HA) | 10–30 | 30–80 | **180–460** |
| Medium production | 5,000 / 200 / 500 | 200–450 | 150–400 (HA, more RAM) | 25–80 | 60–150 | **435–1,080** |
| Large production | 10,000 / 500 / 1,000 | 400–900 | 400–1,000 (HA, read replica) | 60–200 | 100–300 | **960–2,400** |

Data growth that drives database size:
* **Energy telemetry:** 96 intervals per site per day. 1,000 sites ≈ 35 M rows/year, roughly 6–10 GB/year with indexes. Raw vendor payloads are kept 395 days.
* **Charging meter values:** depends on sessions and the meter interval. At 500 chargers, 3 sessions/day and a 1-minute interval: ≈ 30 M rows/year, ≈ 5 GB.

**Not included:**
* Payment provider fees (per transaction).
* CSMS hosting, if separate: CitrineOS needs its own PostgreSQL and message broker.
* Vendor API fees and telematics aggregator fees (per vehicle).
* App store fees: Apple US$99/year, Google US$25 one-off.
* SMS, domain names.
* Staff time for operations and on-call.

## Recommendation

1. **Now:** keep demos on Replit (demo profile only).
2. **Closed beta:** one managed PaaS account (DigitalOcean or Render) in REAP's name. Use managed PostgreSQL with point-in-time recovery, S3-compatible storage and the compose topology mapped to the platform's services. Budget **US$60–185/month**.
3. **Production:** decide after the beta, using measured load (`docs/44-performance.md`).
