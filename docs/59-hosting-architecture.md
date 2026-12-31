# 59 · Hosting architecture: private staging, the pilot, and growth

**Reviewed on 31 December 2026 (Stage 6A) against what is built.** A recommendation: nothing has been bought, provisioned or deployed. Every account is opened in REAP's name with REAP's approval.
What it costs: [93](93-infrastructure-schedule-and-budget.md). How it is built, step by step: [110](110-private-staging-one-page.md).

## 1 · The recommended architecture: one server, and four rented services

**In plain words.** One rented computer runs Tropos. Everything that must not be lost lies elsewhere: the readings and records in a database that a provider looks after, the uploaded files in a private storage, and every night a copy of both
at a second provider. If the computer breaks, a new one is set up from the same instructions and nothing is lost. People sign in with a service that REAP already trusts; Tropos never sees a password. A second pair of eyes outside notices when the
computer is silent. That is enough for two solar facilities and for the first ten to twenty-five.

```mermaid
flowchart TB
  people["REAP staff and invited customers<br/>browser"]
  idp["Identity provider<br/>OIDC, two-step sign-in"]
  subgraph server["One server · Ubuntu, Docker, Dokploy or Caddy · open: 80, 443; 22 for named addresses"]
    proxy["Reverse proxy<br/>TLS, list of allowed addresses"]
    subgraph front["Network of the proxy"]
      energy["Energy"]
      field["Field"]
      ops["Operations<br/>administration"]
    end
    subgraph private["Private network · nothing of it can be reached from outside"]
      lb["Balancer"]
      api1["Core API, copy A"]
      api2["Core API, copy B"]
      worker["Worker<br/>reports, checks, alarms"]
      clam["Malware scanner"]
    end
    watch["Nightly backup and<br/>watch of the server (cron)"]
  end
  db[("Managed PostgreSQL 16<br/>point-in-time recovery")]
  files[("Private file storage<br/>versions, encryption")]
  second[("Second provider<br/>nightly copies, no deletion")]
  alerts["Alerts and errors<br/>to the incident owner"]
  uptime["Uptime check from outside"]
  people -->|HTTPS| proxy
  people -->|sign in| idp
  proxy --> energy & field & ops
  energy & field & ops --> lb --> api1 & api2
  energy & field & ops -->|code exchange| idp
  api1 & api2 -->|keys| idp
  api1 & api2 & worker --> db
  api1 & api2 & worker --> files
  api1 & api2 & worker --> clam
  api1 & api2 & worker --> alerts
  watch --> db & files
  watch --> second
  watch --> alerts
  uptime -->|HTTPS| proxy
  watch -.->|sign of life| uptime
```

### What each part is today

| Part | Class | What that means |
|---|---|---|
| Core API in two copies, worker, balancer, web servers of Energy, Field and Operations | **Already implemented** | One image; [`compose.staging.yml`](../deploy/compose.staging.yml) starts it. Rehearsed on one machine |
| Private network, no published port, containers without special rights, limits for memory and logs | **Already implemented** | Fixed in the file and checked by `scripts/check-deploy.mjs` |
| Two database logins, row-level security, migrations | **Already implemented** | [`managed-db-setup.sql`](../deploy/managed-db-setup.sql) |
| Malware scanner | **Already implemented** | Runs beside Core and cannot be switched off. Whether its image is accepted is OA-C9R-01 |
| Sign-in through OIDC, Microsoft Entra ID included | **Implemented, needs configuration** | [94 §6](94-identity-and-email-activation.md#6-microsoft-entra-id) |
| Reverse proxy, TLS, host names | **Implemented, needs configuration** | Labels for Dokploy, or [`Caddyfile.example`](../deploy/Caddyfile.example) |
| Nightly backup, restore, comparison | **Implemented, needs configuration** | [58 §1 to §3](58-operations-runbook.md) |
| Alerts, health page, watch of the server | **Implemented, needs configuration** | [58 §4](58-operations-runbook.md#4--monitoring-and-alert-thresholds-proposal) |
| Server; managed PostgreSQL 16; private file storage; second storage; receiver of alerts; uptime check; DNS | **Needs an external service** | Six accounts at the most; one provider may give the first three, never the second storage as well |
| Which identity provider, who may reach staging, who is called, which products first, budget | **Needs a decision of the owner** | [122 §1](122-owner-decisions.md#1--before-private-staging) |
| Publication of the image | **Needs a decision of the owner** | [122](122-owner-decisions.md), 7 and 8 |
| Transition, Driver, gateways (Edge), charging, payments, e-mail, external AI, connections to manufacturers | **Deferred until after the pilot** | In the repository and off. Each is switched on by itself later |
| A second server, a log service, a database with a standby, more regions | **Deferred until after the pilot** | §1.2 |

### 1.1 · Judged point by point

| | Verdict | Why |
|---|---|---|
| One application server | **Enough** | 4 processors, 8 GB, 80 GB. The scanner needs about 1.5 GB of it. Measured load: [50](50-performance.md). **What it costs in safety:** when the server is away, Tropos is away until it is back or replaced; no data is lost. For a pilot in working hours that is right, and REAP should say so to the two customers |
| Managed PostgreSQL, not one in a container | **Keep** | Recovery to a minute, updates and disks are the hardest part to do well alone. Connections: up to 18 in use (three programs with six each), at the most 27 with a migration, a backup and a person beside them. The server keeps about 3 for itself, so a plan has to allow **30**. `cli.mjs verify` compares |
| Private file storage | **Keep** | "S3-compatible" says little: whether a provider accepts the request for encryption, keeps versions and refuses strangers is tried by `cli.mjs verify`, before go-live and as part of S11 ([78 §1](78-staging-setup-guide.md#1-infrastructure-requirements)) |
| Independent backup | **Keep** | Another provider and a key that cannot delete. **Every night takes all files again, not only the new ones:** the second storage and the server's disk hold all files times the number of nights kept. Small with two facilities; look at it again at about 5 GB of files |
| Logs in one place | **Docker's own logs are enough for the pilot** | Each container keeps 100 MB, one line of JSON for each event, without personal data. A log service is worth it when more than one person looks for faults |
| Monitoring | **What Tropos has, one script, one uptime check from outside** | [58 §4](58-operations-runbook.md#4--monitoring-and-alert-thresholds-proposal). No platform for metrics: nobody would look at it |
| Restricted administration | **Keep** | Keys only, 22 for named addresses, the panel of Dokploy never open to the internet. Tropos administrators need a second factor and cannot read customers' data without their approval |
| TLS | **Keep** | Public certificates from the proxy, renewed by themselves, watched from 14 days before their end. To the database: verified, both logins |
| Identity | **Keep the one OIDC integration** | No second system. Entra fits REAP's staff; customers do not need Microsoft 365 |
| Recovery | **Keep** | Restore into a new place, compare, switch over. A new server from [110](110-private-staging-one-page.md) |
| Later growth | **Possible without rebuilding** | A larger database, then a second server behind a rented balancer, then parts of their own. Everything is a container, PostgreSQL, S3 and OIDC: each provider can be exchanged |

### 1.2 · Not now, and when

| | Not now, because | It becomes right when |
|---|---|---|
| Kubernetes | Two copies on one server need no scheduler, and somebody would have to know it | Several servers, and a person who runs them |
| More services out of Core | One program and one database are why two people can run this | One part needs to grow alone, measured |
| A platform as a service instead of a server | Recommended here until December 2026. Dropped: the scanner, two copies behind a private balancer and a private network are what the compose file and all rehearsals have. On such a platform they would have to be built and proved again | REAP has nobody who looks after a server |
| A standby database | Point-in-time recovery meets the proposed targets of the pilot | Customers were promised an availability |
| A paid monitoring platform | See above | More than about 25 facilities, or people on call at night |

`DEPLOYMENT_PROFILE=beta_staging` for staging. The pilot with real readings is `energy_production`: monitoring by file, reports and administration on; charging, payments, telematics and fleet off (they answer 503, and the applications hide them). `scripts/profile-smoke.mjs` proves
that in CI. The region: US East is nearest among the large providers; whether Grenada's data-protection law allows it is for REAP's counsel.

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
