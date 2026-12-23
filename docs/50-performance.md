# 50 · Performance: synthetic scale scenarios and indexes

**Read this first:** every number below comes from **one development container**:
- 4 vCPU, shared;
- PostgreSQL 16 and the API on the same host;
- the API run by `tsx` in development mode as a single process with no clustering;
- **synthetic data**.

They show relative behaviour, such as whether a query scales and which plan it uses. **They are not
production capacity figures** and must not be extrapolated into user or charger counts. Capacity for a
REAP launch must be measured on the chosen infrastructure (docs/43) with a production build.

## 1 · Database scale tiers (`scripts/perf-scale.mjs`)

Synthetic, multi-tenant data seeded into a disposable database. Each hot query was run under `EXPLAIN (ANALYZE, BUFFERS)`.

| Tier | Tenants | Sites | Chargers | Drivers | Sessions | Energy sites × days | 15-min intervals | OCPP messages |
|---|---:|---:|---:|---:|---:|---|---:|---:|
| S | 5 | 10 | 10 | 100 | 1,000 | 10 × 30 | 28,800 | 20,000 |
| M | 20 | 100 | 100 | 1,000 | 10,000 | 100 × 14 | 134,400 | 100,000 |
| L | 50 | 500 | 500 | 10,000 | 100,000 | 1,000 × 7 | 672,000 | 500,000 |

**Before → after migration `0015_indexes.sql`, tier L** (execution time of one query):

| Query | Before | After | Plan after |
|---|---:|---:|---|
| Site sessions by end time (host statement) | 22.10 ms, seq scan | 0.23 ms | `sessions_site_ended_idx` |
| Payment by session (receipt) | 12.52 ms, seq scan | 0.03 ms | `payments_session_idx` |
| Payment by provider ref (webhook) | 7.43 ms, seq scan | 0.04 ms | `payments_provider_ref_idx` |
| Documents by owner | 1.15 ms, seq scan | 0.07 ms | `documents_owner_idx` |
| Portfolio aggregation, one tenant, 7 days | 30.59 ms, seq scan | 3.76 ms | `energy_intervals_tenant_time_idx` |

The other measured queries were already index-backed at every tier:
- driver history: 0.13 ms at L;
- operator sessions: 0.43 ms;
- engine tick: 0.01 ms;
- one-site intervals: 0.23 ms;
- CSMS dedupe: 0.03 ms;
- charger message log: 0.31 ms.

Full tables are in `docs/evidence/phase4/perf-before.md` and `perf-after.md`.

### Tier X (Phase C.9.0): the brief's scale targets

Tier X seeds the scale named in the C.9.0 brief: 1,000 energy sites, 1,000 chargers and 10,000 vehicles (plus 10,000 drivers, 100,000 sessions, 100,000 payments, 672,000 intervals and 500,000 OCPP messages across 50 tenants). Seeding took 30.6 s. Run with `node scripts/perf-scale.mjs x`.

| Query | Execution | Plan |
|---|---:|---|
| Driver history (user, recent 20) | 0.13 ms | `sessions_user_idx` |
| Operator sessions (tenant, 30 days) | 0.47 ms | `sessions_tenant_time_idx` |
| Site sessions by end time | 0.34 ms | `sessions_site_ended_idx` |
| Engine tick (active sessions) | 0.01 ms | `sessions_active_connector_uq` |
| Payment by session / by provider ref | 0.03 ms | unique / ref index |
| Documents by owner | 0.09 ms | `documents_owner_idx` |
| Energy intervals, one site, 7 days | 0.38 ms | `energy_intervals_pkey` |
| Portfolio aggregation, one tenant, 7 days | 5.66 ms | `energy_intervals_tenant_time_idx` |
| CSMS dedupe / charger message log | 0.02 / 0.26 ms | index-only scans |
| Fleet vehicles of one tenant (new) | 1.05 ms | sequential scan of `vehicles` |
| Chargers of one tenant with connector status (new) | 0.29 ms | sequential scans |
| Outbox: queued messages due (new) | 0.01 ms | sequential scan (table nearly empty) |
| AI month-to-date use (new) | 0.04 ms | sequential scan (table nearly empty) |

**Reading these numbers.**
- They are single-query execution times on one development container with a warm cache. They are not throughput, latency under concurrency, or results on the target host.
- The 10 and 100 energy-site and 100 charger scales are covered by tiers S and M above.
- The four new queries use sequential scans because the tables are small at this scale (10,000 vehicles is about 1 ms). Add `vehicles (tenant_id)` and `ai_usage (tenant_id, created_at)` indexes if a pilot grows these tables by an order of magnitude; this is recorded in the remaining-work list rather than added speculatively.
- Outbox and AI usage tables were empty in the synthetic seed, so their timings say nothing about a busy outbox.

## 2 · HTTP measurements (same container, PostgreSQL, standard seed)

**CSMS ingestion:**

```
frames 3000 · concurrency 20 · 653 frames/s · p50 28.6 ms · p95 44.7 ms · p99 69.0 ms · errors 0
```

**Read API mix:** `scripts/load-test.mjs`, 20 concurrent clients for 15 s, per-account limit raised for the test.

```
endpoint                                      req   err    p50    p95    p99  ms
GET /v1/sites (public registry)              1841     0     37     64     79   {"200":1841}
GET /v1/wallet (driver)                       945     0     55     88    118   {"200":945}
GET /v1/notifications (driver)                913     0     51     84    107   {"200":913}
GET /v1/energy/sites (portfolio)              501     0    104    152    183   {"200":501}
GET /v1/energy/sites/:id?bucket=hour          470     0     94    133    159   {"200":470}
GET /v1/sessions?scope=tenant (operator)      458     0     58     93    124   {"200":458}

total 5128 requests, 341.9 req/s, error rate 0.00%
```

With the default per-account limit of 600 requests/min, a single test account is throttled (HTTP 429).
That is the intended abuse protection, not a capacity limit.

## 3 · Scenarios still to measure on target infrastructure

The following have no measurements yet:
- **Uploads:** malware-scanner throughput is bounded by clamd.
- **Report generation at month end:** a job per site.
- **Webhook bursts:** payment and CSMS reconnect storms.
- **Multi-instance behaviour:** Postgres rate limiter and the worker split.

Each needs the production build (`dist/server.mjs`) on the selected host.

## 4 · Horizontal scaling design (implemented)

- **Stateless API replicas.** `ENGINE=off` on API instances. Sessions are cookies plus Postgres-backed refresh tokens. Rate limits use `RATE_LIMIT_STORE=postgres` and are shared.
- **One worker** (`ENGINE=on`) runs the jobs and session engine. The jobs table uses row locks and dedupe keys, so a second worker would be safe for jobs. The session tick is idempotent under row locks.
- **CSMS ingestion** is per-frame and stateless, so it scales with API replicas. Dedupe holds under concurrency through a unique index.
- **Next limits to watch:**
  - `energy_intervals` growth (about 35k rows per site-year): monthly partitioning by `interval_start` beyond roughly 50M rows;
  - `csms_messages` and `audit_events` volume: retention sweep and partitioning;
  - read replicas for reporting.

## 5 · One large organisation, through the API (C.10.7)

`scripts/perf-api.mjs` asks Tropos Core what the screens ask it, and sends what a gateway and a technician's phone send. One synthetic
organisation has 120 facilities with 35 days of readings (403,200 intervals), 600 devices, 4,000 alarms and as many work orders, 200 chargers,
20,000 sessions and 300 vehicles. Same container and same limits as above: compare the columns, not the milliseconds.

**What was slow, and why.** Both versions were asked in turn on the same database, and every answer was compared field by field: the figures are the same.

| Answer | Before, ms | After, ms | Cause |
|---|---:|---:|---|
| Operations: 200 chargers | 1,509 | 17 | All sessions were read three times for each charger. They are read once |
| Energy: performance of a facility | 490 | 30 | A new time formatter was made for each of 2,880 readings. One for each time zone is kept |
| Energy: preview of a report | 487 | 53 | The same |
| Energy: portfolio of 120 facilities | 1,333 | 497 | The newest reading was found by sorting every reading ever received, so the page became slower each month; and the source of each single reading was judged. It takes one step in the index, and the sources are judged by kind |

**The rest, after the change** (median and 95 % of up to 24 requests, one at a time):

| Answer | Median, ms | 95 %, ms |
|---|---:|---:|
| Energy: one facility · equipment · work orders | 42 · 10 · 18 | 54 · 12 · 22 |
| Energy: maintenance of the whole portfolio | 51 | 62 |
| Operations: latest sessions · sessions by day · revenue of the month | 9 · 49 · 124 | 11 · 58 · 155 |
| Fleet: readiness · costs · schedule | 12 · 14 · 12 | 16 · 19 · 14 |
| Driver: stations · history | 15 · 7 | 21 · 9 |
| Transition: dashboard | 59 | 69 |
| Edge: a batch of 873 readings, near the size limit | 57 | 72 |
| Field: 200 observations of one queue, each stored on its own | 918 | 960 |

The portfolio still grows with the number of readings in the period. Beyond a few hundred facilities, daily totals kept beside the readings are the next step.
