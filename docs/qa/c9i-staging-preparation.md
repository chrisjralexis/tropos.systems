# C.9I · Staging preparation: Field, Edge and the current `main`

**Status:** review only. **Nothing has been provisioned, deployed, published or changed in any deployment file.** This
document compares the existing staging package ([docs/80](../80-dokploy-staging-package.md), `deploy/compose.staging.yml`,
`deploy/Dockerfile`, `deploy/Caddyfile.example`, [docs/93](../93-infrastructure-schedule-and-budget.md)) with what is on
`main` after C.9F.1, C.9E.1 and C.9EF, and proposes the amendments and owner decisions needed before staging. Proposed
changes are written here as text; they are applied only in a reviewed pull request when CI capacity is available.

> **Update, 21 December 2026:** the engineering part of ST-01 to ST-06 is built and tested
> ([docs/103](../103-field-edge-staging-package.md)). Nothing is deployed. The text below is the original assessment.
>
> **23 December 2026:** what is done and what is missing for a staging system is now one list: [107](../107-staging-readiness.md).
>
> **22 December 2026 (C.10.2):** rehearsed again in CI. Two additions: update Tropos Core before any gateway
> ([docs/103 §6](../103-field-edge-staging-package.md#6-starting-it-after-the-owner-has-approved-a-deployment)), and scan the
> third-party images again, because three now have high findings ([readiness §4](c10.2-release-readiness.md#4-open-findings)).

## 1. What the staging package already covers

| Area | Covered by | Assessment |
|---|---|---|
| Core API (two replicas behind HAProxy), worker, one-shot `migrate` job | compose `api`, `api-b`, `api-lb`, `worker`, `migrate` | Adequate. Migrations 0069–0081 run in the same job; each declares `schema_compat` (readiness fails closed otherwise). |
| Restricted runtime database login (owner only for migrations) | compose `MIGRATION_DATABASE_URL` vs runtime URL; `managed-db-setup.sql` block E | Adequate. The 0069–0081 tables all have `system_access` policies to `tropos_system` and RLS; tested on PostgreSQL 16 as the runtime login in CI. |
| Energy, Operations, Transition web servers with OIDC (BFF) and same-origin `/api` proxy | compose `energy`, `operations`, `transition` (opt-in profile) | Adequate. Field work and Edge & connectivity are screens inside Energy, so they ship with it. |
| Intelligence | Inside the API (AI gateway), provider off | Adequate; external AI stays off (OA-16/17). |
| Private evidence storage, malware scanning | S3-compatible bucket (OA-12), `clamav` pinned digest | Adequate for Field evidence: Field uploads use the same `/v1/documents/upload` path with scanning. |
| Monitoring, backups, recovery | docs/58, docs/67, backup drills in CI (`api-postgres` job) | Adequate for the database; Edge data volume is new (§3). |

## 2. Gaps found (predate Field and Edge)

| Id | Gap | Evidence | Consequence |
|---|---|---|---|
| ST-01 | **Field Mobile is not in the image or compose.** The Dockerfile builds and copies Operations, Energy and Transition only (`deploy/Dockerfile` lines 41 and 68–74); compose has no `field` service; Caddy has no Field host. | grep of `deploy/` | Technicians cannot reach Field Mobile on staging. |
| ST-02 | **No public ingestion path for Edge gateways.** The API is private (not on the `edge` network). The web servers proxy `/api/*` to the API, but a gateway signs the exact request path (`/v1/edge/telemetry`); a `/api` prefix changes the signed path and the signature fails. | `compose.staging.yml` (API on `backend` only); `packages/edge-protocol` `canonicalRequest` | Gateways cannot deliver to staging. |
| ST-03 | **Edge request limits are not set at the proxy.** The API enforces `MAX_BATCH_BYTES` (256 KB) and per-IP enrolment limits; the proxy should cap body size and rate before the API. | docs/80 has no Edge section | Avoidable load from a misbehaving gateway. |
| ST-04 | **Sizing assumptions predate Edge telemetry.** docs/93 sizes the database for Energy intervals and documents; `edge_observations` grows with gateways × parameters × poll rate. | docs/93 §4 | Storage and backup size may be underestimated. |
| ST-05 | **Monitoring has no Edge signals.** Gateway last-seen, data-loss reports and rejected batches are recorded but not alerted. | docs/58 | A silent gateway is noticed only in the Energy screen. |
| ST-06 | **Staging acceptance scenarios predate Field and Edge.** | docs/80 §8, docs/qa/c9r-release-acceptance.md | Acceptance would not exercise the new products. |

## 3. Proposed amendments (not applied)

**ST-01 Field Mobile.**
- Dockerfile build: add `-w @tropos/field` to the `npm run build` list; copy `apps/field/package.json`, `server.mjs` and
  `dist`. `tools/bff.mjs` is already copied for the other servers.
- Compose: a `field` service like `energy` (`node apps/field/server.mjs`, `PORT: "5177"`, `<<: *web-env`, `mem_limit`
  as for Energy, `networks: [backend, edge]`, health check on `/healthz`).
- Caddy and DNS: `field.<staging domain>` → `field:5177` (DNS is an owner action; OA-09).
- OIDC: register the Field redirect URI with the identity provider (OA-13). Field Mobile uses the same BFF sign-in.
- `WEB_URL_FIELD` in the API environment if invitation or notification links to Field are added (none today).

**ST-02 Edge ingestion.**
- A dedicated host, for example `edge.<staging domain>`, reverse-proxied by Caddy **only** for the machine paths
  `/v1/edge/enrol`, `/v1/edge/config`, `/v1/edge/telemetry` and `/v1/edge/health`, to `api-lb:4000`, **path unchanged**.
  Every other path on that host returns 404. People's Edge screens stay inside Energy.
- Keep the API off the public network; only this narrow route reaches it.
- Gateways are configured with `--api https://edge.<staging domain>`.

**ST-03 Limits at the proxy.** Request body limit 512 KB on the Edge host (twice the protocol maximum); a rate limit
per source address for `/v1/edge/enrol`; TLS only.

**ST-04 Sizing.** Before any laboratory gateway delivers to staging, record the expected rows per day
(gateways × mapped parameters × 86 400 / poll seconds) in docs/93 and set the database plan accordingly. No figure is
assumed here: it depends on the laboratory set-up (docs/100).

**ST-05 Monitoring.** Alert when an active gateway has not been seen for longer than three poll intervals, when a
data-loss report arrives, and when batches are rejected for version or clock reasons. Implementation: a small job on the
existing worker reading `edge_gateways.last_seen_at` and `edge_data_loss`. Not built in C.9I.

**ST-06 Acceptance scenarios to add (staging, synthetic organisations only).**
1. Field Mobile installs from the staging host, signs in through the identity provider, downloads a work package,
   records offline, syncs once, submits; a different supervisor verifies.
2. An offline change after the visit was reassigned is quarantined and visible to the supervisor; nothing applied.
3. A laboratory gateway (docs/100) enrols through the Edge host, is approved by fingerprint, delivers readings from
   the simulator; a 1-hour outage is buffered and delivered once.
4. A diagnostic session in a visit, closure, verification, and a controlled diagnostic summary approved by a second
   person.
5. Revoking the gateway stops its delivery; the recorded window stays readable.
6. Backup and restore include the 0069–0081 tables (row counts compared).

## 4. Resource considerations

- **Field Mobile:** one small Node web server (static files plus proxy), comparable to Transition.
- **Edge ingestion:** handled by the existing API replicas; request rate is gateways ÷ poll seconds. One laboratory
  gateway at 15–60 s polling is negligible. Growth is in database storage (ST-04), not compute.
- **No new paid service** is required by Field or Edge. Costs follow the existing staging scenario in docs/93 once
  the owner selects providers.

## 5. Owner decisions needed after GitHub Actions capacity returns

| # | Decision | Depends on |
|---|---|---|
| 1 | Restore Actions capacity (billing or spending limit) so PR #33 and the C.9I branch can be verified by CI | — |
| 2 | Add "Core API tests (PGlite)" to the `main` ruleset (S10) | — |
| 3 | Review and merge the C.9I pull request (prepared text in the C.9I report) | 1 |
| 4 | Approve the staging amendments ST-01 to ST-03 as a separate infrastructure PR | 3 |
| 5 | The existing staging choices: domain and DNS (OA-09), host (OA-10), managed PostgreSQL (OA-11), object storage (OA-12), identity provider (OA-13), budget (OA-14) | — |
| 6 | Whether staging includes the Edge host before the laboratory phase exists (recommended: not until docs/100 is approved) | OA-C9H-02 |
| 7 | Staging acceptance of the ClamAV digest (Gate C) and the runtime login (OA-C9V-06) | 5 |
