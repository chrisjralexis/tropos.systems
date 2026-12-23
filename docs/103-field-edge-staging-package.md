# 103 · Field and Edge in the staging package

**Status:** built and tested with local and CI containers. **Not deployed anywhere.** Provisioning, DNS and any external
deployment stay with the owner (OA-09 to OA-14). This closes the engineering part of ST-01 to ST-06 in the
[staging preparation](qa/c9i-staging-preparation.md).

## 1. What is added

| Gap | Service or change | On by default |
|---|---|---|
| ST-01 | `field`: Tropos Field Mobile and its same-origin API proxy, port 5177 | No: `--profile field` |
| ST-02, ST-03 | `edge-ingress`: the only public route for gateways, port 5178 | No: `--profile edge` |
| ST-04 | Sizing model with measured row sizes (§4) | — |
| ST-05 | Worker job `edge.monitor`, migration `0083_edge_gateway_signals.sql` | Yes, with the worker |
| ST-06 | `scripts/staging-acceptance-field-edge.mjs`, run in CI's container job | — |

An existing staging start (`docker compose … up -d`) exposes nothing new. CI checks that.

## 2. Request paths

```mermaid
flowchart LR
  T[Technician's browser] -->|field.host| P[Reverse proxy, TLS]
  G[Edge gateway] -->|edge.host, signed requests| P
  P --> F[field: web app and /api proxy]
  P --> I[edge-ingress: 4 machine paths]
  F --> L[api-lb, private]
  I --> L
  L --> A[Tropos Core API replicas, private]
```

**Why a separate ingress.** A gateway signs the method, path and body of each request. The web servers serve the API
under `/api`, which changes the path, so the signature would fail. The alternative is path rules in each reverse proxy.
The rules would then exist several times (Dokploy, Caddy) and could not be tested here. One small service can.

**What it does**
- Accepts exactly `POST /v1/edge/enrol`, `GET /v1/edge/config`, `POST /v1/edge/telemetry`, `POST /v1/edge/health`.
  Everything else, including any other spelling or a query string, is 404.
- Passes method, path, body and signature headers on unchanged. Drops sessions, cookies and tenant headers.
- Holds no key, secret or database access. Tropos Core verifies every signature, as before.
- Answers 502 or 504 if Tropos Core does not answer. It never invents a success, so a gateway never deletes data.

## 3. Limits

| Limit | Default | Setting |
|---|---|---|
| Telemetry and health body | 256 KB (protocol 1) | fixed |
| Enrolment body | 8 KB | fixed |
| Enrolments per address | 5 a minute (Tropos Core also applies its shared sign-in limit) | `EDGE_ENROL_PER_MIN` |
| Other requests per address | 120 a minute, enough for 40 gateways at 60 s behind one address | `EDGE_REQUESTS_PER_MIN` |
| Requests in progress | 64 | `EDGE_MAX_IN_FLIGHT` |
| Time to send a body; time for Tropos Core to answer | 15 s each | `EDGE_BODY_TIMEOUT_MS`, `EDGE_UPSTREAM_TIMEOUT_MS` |

A refused gateway keeps its data and tries again. The per-address limits are held in the memory of one process.

**Address used.** The last `X-Forwarded-For` entry, which the reverse proxy writes. If Cloudflare also proxies the host,
`compose.edge-cloudflare.yml` sets `EDGE_PROXY_HOPS=2`. `scripts/check-deploy.mjs` refuses a mismatch.

## 4. Sizing

Measured on PostgreSQL 16 with 200,000 synthetic readings, indexes included: **544 bytes per reading**, **582 bytes per
delivered batch**. `node scripts/edge-sizing.mjs --measure <disposable database>` repeats the measurement.

| Gateways × devices | Poll | Readings a day | Requests a second | Database a day | Database after a year |
|---|---|---|---|---|---|
| 1 × 1 | 60 s | 5,760 | 0.05 | 4 MB | 1.4 GB |
| 5 × 2 | 60 s | 57,600 | 0.25 | 36 MB | 13 GB |
| 50 × 3 | 60 s | 864,000 | 2.5 | 512 MB | 187 GB |
| 50 × 3 | 15 s | 3,456,000 | 10 | 2.0 GB | 747 GB |

Four parameters per device, as in the synthetic profile. Real profiles will differ.

- **Polling is the main lever.** Four times the rate is four times the storage.
- **Laboratory and first pilot** (up to about five gateways): the staging database plan in
  [docs/93](93-infrastructure-schedule-and-budget.md) is enough for the first year.
- **Tens of gateways:** decide retention and partitioning first. Readings are append-only and **nothing deletes them
  today**. How long REAP keeps readings is an owner decision (OA-ST-01). Monthly partitions are the likely design; they
  are not built.
- **Backups:** a compressed dump needs roughly 20 bytes per reading. The synthetic values compress well, so expect more.
- **Compute:** a full batch of 2,000 readings is stored with one database statement. Request rates here are small.
- **Memory measured idle:** `field` 28 MB, `edge-ingress` 19 MB (limits 384 MB and 256 MB).

## 5. Monitoring

The worker checks every active gateway every five minutes. A problem opens one signal; the operator is alerted when it
opens and once when it ends. Open signals are shown with the gateway in Energy → Edge & connectivity.

| Signal | Meaning | Condition |
|---|---|---|
| `offline` | No contact | Longer than three polls plus two minutes (the same rule as the screen); one hour for a new gateway |
| `telemetry_stale` | In contact, no reading accepted | 15 minutes, or the contact limit if longer |
| `equipment_unreachable` | Its last health report names equipment that did not answer | — |
| `deliveries_rejected` | Tropos Core rejected readings, with the reasons | In the last 15 minutes |
| `queue_backlog` | Oldest unsent reading is over an hour old, or readings are set aside | From the health report |
| `data_loss` | The gateway reported lost readings, or a damaged queue that lost an unknown number (`damagedQueues`) | In the last 15 minutes |
| `health_refused` | Tropos Core refuses its signed health reports, with Core's reason | None accepted for longer than three polls plus two minutes. One refused report between accepted ones raises nothing |
| `health_missing` | In contact, no health report arrives | 15 minutes, or the contact limit if longer |

While a gateway is offline its other signals stay as they are: nothing new is known. The same holds for equipment and
queue while no health report is accepted, and for `health_refused` when the gateway stops sending after a refusal. A
request without the signature of the gateway's approved key opens and closes nothing. Energy lists the latest 20
problems of a gateway with their beginning and end. The limits are proposals of engineering, not agreed response times.

Nothing is late before it could have arrived (C.10.7). The limits count from the return of the gateway after an outage, from
the approval of a renewed key, and from the first look after a pause of more than seven minutes, which means that Tropos Core
itself was stopped. A queue that is still old 15 minutes after the return is reported. Losses and rejected readings are those
since the previous look, also when that was long ago. When they end, the message says that no more were reported: what was lost
stays lost. A pause of five to seven minutes can still raise `offline` for gateways that were due in it; it ends at the next look.

Alerts go to the operator's alert channel of the deployment (`ALERT_WEBHOOK_URL`); no e-mail or message is sent to a
customer. They carry identifiers only. A
signal describes communication, never the condition of equipment.

## 6. Starting it (after the owner has approved a deployment)

1. DNS and TLS for `HOST_FIELD` and, if wanted, `HOST_EDGE` (OA-09).
2. Register `https://<field host>/` as a redirect URI at the identity provider (OA-13).
3. Validate: `docker compose … --profile field --profile edge config --format json`, then
   `node scripts/check-deploy.mjs --resolved <file>`.
4. Start with `--profile field`. Add `--profile edge` only once a laboratory gateway is approved (docs/100, OA-C9H-02).
5. Gateways enrol with `--api https://<edge host>`.

**Update Tropos Core before the gateways** (health receipt, C.10.2). The receipt is an addition to protocol 1:

| Agent | Tropos Core | Result |
|---|---|---|
| With receipts | With receipts | Loss records are cleared once Tropos Core has named each of them |
| With receipts | Older | Readings are delivered as usual. The agent reports `health: false` with the reason (`healthReason`) and keeps its loss records; Tropos Core counts each once. They clear after Tropos Core is updated. Nothing is lost |
| Older | With receipts | As before the change: the older agent ignores the receipt. The defect remains on that gateway until its agent is updated |

No agent has been released or installed at a site, so no gateway needs a planned update today.

**Rollback:** stop the two services. Gateways keep buffering; Field keeps its queue on the device. Migration 0083 is
additive and can stay.

## 7. Acceptance

`scripts/staging-acceptance-field-edge.mjs` runs only against loopback addresses. It uses the mock identity provider, new
synthetic organisations, the real agent and the simulator, and enters through the public surfaces only.

| Scenario (staging preparation §3) | Covered |
|---|---|
| 1. Field sign-in, work package, queued work sent once, supervisor verifies | Yes. Installing on a phone and offline use in a browser are tested separately (`tests/e2e/field-offline.spec.ts`) |
| 2. Change after reassignment is quarantined | Yes |
| 3. Gateway enrols through the Edge host, is approved, buffers an outage, delivers once | Yes, with three missed polls instead of an hour |
| 4. Diagnostic session, closure, verification | Yes. The controlled report is covered by the C.9I browser journey |
| 5. Revocation stops delivery; readings stay | Yes |
| 6. Backup and restore include the Edge and Field tables | Existing drill (all tables) in CI's PostgreSQL job |

**Not shown by this:** a real domain, certificate or identity provider; a phone; a gateway device or equipment; load
from many gateways; a deployment by a person.
