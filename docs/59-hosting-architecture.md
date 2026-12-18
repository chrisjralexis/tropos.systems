# 59 · Hosting architecture: Grenada pilot and regional growth (proposal)

**Nothing has been purchased or provisioned.** Every account is to be opened in REAP's name with
REAP's approval. Prices are indicative; see docs/43, which also has its sources.

## 1 · Energy-only pilot (first production use)

`DEPLOYMENT_PROFILE=energy_production`:
- Energy monitoring is live through CSV import, and later through a verified connector.
- Reporting and platform admin are on.
- Charging, payments, wallets, telematics and fleet are **off**. Their endpoints return 503 `capability_disabled`, and the apps hide them.

Verified by `scripts/profile-smoke.mjs` in CI.

```
                 Users (REAP staff, energy customers)
                            │ HTTPS
                 ┌──────────▼──────────┐
                 │ Managed PaaS / LB   │  TLS, custom domain
                 ├─────────────────────┤
                 │ API container ×1–2  │  stateless; /healthz, /readyz
                 │ Worker ×1           │  jobs (connector polls, reports, retention)
                 │ Static web ×2       │  Operations + Energy apps
                 └───┬───────────┬─────┘
                     │           │
       ┌─────────────▼──┐   ┌────▼──────────────┐
       │ Managed        │   │ S3-compatible     │
       │ PostgreSQL 16  │   │ private storage   │
       │ (PITR, non-    │   │ (versioning)      │
       │ superuser app) │   └───────────────────┘
       └────────────────┘
       Secrets: provider secret manager · Alerts: webhook · Identity: managed OIDC (REAP tenant)
```

| Choice | Recommendation | Why |
|---|---|---|
| Platform | One managed PaaS: DigitalOcean App Platform or Render | Low operations effort, managed TLS, PITR available |
| Region | US East (New York, Virginia or Atlanta, depending on provider) | Lowest latency well-served region for the Eastern Caribbean. No data-residency requirement has been identified yet: REAP's counsel to confirm under Grenada's data-protection law |
| Size | API 1× small (2 for zero-downtime deploys), worker 1× small, managed PostgreSQL small with PITR | Pilot load is a handful of sites; see the measured figures in docs/50 |
| Indicative cost | **US$60–185/month (XCD 162–500)** | docs/43 "closed beta" row; the energy-only pilot sits at its lower end |
| Also required | **ClamAV (clamd)** beside the API, about 1–2 GB RAM | Production start-up refuses `UPLOAD_SCANNER=none` in every production profile, Energy included: Energy accepts site documents and CSV imports (`deploy/energy-production.env.example`). *Corrected in Phase 5.5; this row previously said ClamAV was not needed yet* |
| Not needed yet | CSMS hosting, payment provider | Capabilities are off |

**Industrial networks.** No monitoring or Modbus port is exposed to the internet. On-site gateways connect
outbound only (docs/56).

## 2 · EV charging field test and closed beta

Add the following to the pilot topology:
- a **CitrineOS** instance (its own PostgreSQL and message broker), staging only at first;
- the payment provider's **sandbox**.

ClamAV is already part of the pilot topology (above).

`DEPLOYMENT_PROFILE=beta_staging`: charging `simulated` until the hardware-in-the-loop (HIL) test passes,
and payments `simulated`. Indicative cost: US$120–300/month, plus CSMS hosting. A separate staging
environment is kept.

## 3 · Commercial production (charging and payments live)

This needs:
- the integration register at *Approved for production* for CitrineOS and the payment provider;
- REAP approval of tax and invoice rules;
- PITR with RPO ≤ 15 min.

Configuration:
- 2+ API instances;
- high-availability PostgreSQL;
- a separate staging environment.

Indicative cost: US$180–460/month (XCD 486–1,242), from the docs/43 "small production" row.

## 4 · Regional expansion

- One multi-tenant deployment serves several territories. Territories are configuration (docs/47): currency, VAT, time zone and emission factor are versioned, and activation is a two-person approval. Nothing is activated on unverified tax or legal assumptions.
- Add a deployment per jurisdiction only if a data-residency rule requires it.
- Scale in this order:
  1. a larger database;
  2. API replicas;
  3. a read replica for reports;
  4. partitioning of the interval and meter-value tables.

  Measured capacity is in docs/50.
