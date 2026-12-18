# Phase C.8 report

Release engineering, cloud deployment readiness, artificial intelligence and commercialisation preparation. Branch `feature/tropos-c8-release-staging`, draft PR #25 (stacked on #24). Plan and status: [checkpoint](phase-c8-checkpoint.md).

**Not done in this phase, by design:**

- no merge into `main`;
- no domain registered and nothing purchased or deployed;
- no paid AI;
- no live equipment or payments;
- no real data anywhere.

Production and commercial readiness are **not** declared. Both need the real-world validation in the [readiness register](c8-readiness-and-risk-registers.md).

## 1. What changed

| Area | Change | Commit |
|---|---|---|
| C.8.2A Disclosure | C8-01 fixed: revisions that change a month's presence or status are withheld (frozen) or assessed (assessed); earlier-hidden months never read as "no data" | `1fd086f` |
| C.8.2B Outbox and jobs | C8-02..05: serialised rate limits, concurrent duplicate keys, delivery lease and fencing (0051), ambiguous and permanent error handling, timeout, job completion fencing | `d8c4eec` |
| C.8.4 Deployment | C8-06: no public ports, managed DB, private backend, ClamAV always on, switches pinned off, env-name fix, Dokploy override, local/CI override, validator | `0deea66` |
| C.8.6–C.8.8 Intelligence | Gateway (off by default, mock only), budgets with concurrency-safe reservation, versioned prices, alerts, emergency switch, redaction, output validation, metadata-only metering (0052), platform console panel, Energy Copilot demonstration endpoint; C8-07 fixed | `0deea66` |
| Documentation | Deliverables below; docs 75 and 77 updated with the C.8 rules | final commit |

## 2. Deliverables

| # | Deliverable | Where |
|---|---|---|
| 1 | Report | this document |
| 2 | Release manifest and consolidation plan | [79](../79-release-manifest-and-consolidation.md) |
| 3 | Dokploy package | [80](../80-dokploy-staging-package.md), `deploy/compose.*.yml`, `deploy/managed-db-setup.sql`, `scripts/check-deploy.mjs` |
| 4 | DNS guide (and website outline) | [81](../81-domains-dns-and-website.md) |
| 5 | Integration register and API guide | [82](../82-api-guide-and-integration-register.md) |
| 6 | Security and disclosure report | [c8-security-disclosure-assurance](c8-security-disclosure-assurance.md) |
| 7 | Intelligence architecture | [83](../83-tropos-intelligence.md) |
| 8 | AI gateway and budget evidence | [83 §4](../83-tropos-intelligence.md#4-controls-built-in-c8-extended-in-c90c92), `services/core-api/test/c8-intelligence.test.ts` |
| 9 | AI governance framework | [84](../84-ai-governance.md) |
| 10 | Copilot specification and demonstration | [85](../85-energy-copilot.md), `POST /v1/energy/sites/{id}/copilot` (mock) |
| 11 | UAV and digital-twin roadmap | [86](../86-uav-and-digital-twin-roadmap.md) |
| 12 | Pilot acceptance package | [87](../87-live-energy-pilot-package.md) |
| 13 | Commercial guide and cost model | [88](../88-commercial-guide-and-cost-model.md) |
| 14 | Readiness and risk registers | [c8-readiness-and-risk-registers](c8-readiness-and-risk-registers.md) |
| 15 | C.9–E roadmap | [89](../89-roadmap-c9-to-e.md) |
| 16 | Owner action register | [owner-action-register](owner-action-register.md) |

## 3. Verification

| Check | Result |
|---|---|
| `npm run check` (secrets, script tests incl. deployment validator, generated docs, doc links, public data, typecheck, all workspace tests) | Pass; core 759 passed, 8 skipped (PGlite) |
| Core suite on PostgreSQL 16 (non-superuser, RLS) | Pass at `d8c4eec`: 751 passed, 1 skipped. C.8 outbox and intelligence suites also pass on PostgreSQL at the final code (27/27) |
| New regression suites | `c8-disclosure-revisions` 9; `c8-outbox-concurrency` 12; `c8-intelligence` 15; `check-deploy` 6 |
| Defects reproduced on C.7 code | C8-01: 6 of 9 tests fail on C.7. C8-02: 10/10 queued over a limit of 5, and a duplicate-key 500. C8-03..05: fail on C.7 |
| Upgrade rehearsal C.7 → C.8 (PostgreSQL) | Pass. 0001–0050 + seed + C.7-era outbox rows (queued with secret, sent); then 0051–0052 applied; rows valid under the new constraints; reference rows present; the C.7 migration set accepts the upgraded schema. A full C.7 *image* run against it was not performed |
| Backup drill (PostgreSQL, database + files) | Pass: 71 RLS tables, role privileges intact, 3/3 documents verified |
| Docker container smoke (CI, new compose layout with local override) | Pass, both the default and the Transition-enabled smoke |
| Browser e2e, cross-browser | CI (see PR #25 checks) |
| Licence inventory | 529 packages, 0 flagged |
| `npm audit --omit=dev` | 3 moderate (`minimatch` via Expo build tooling in the Driver). Present since before C.8; lockfile unchanged. Not changed here: the Expo v57 docs must be read before touching Driver dependencies |
| Local Docker rehearsal | Not repeated locally (no Docker daemon in this session); covered by the CI container jobs |

## 4. Blockers (owner or external)

All are listed with owners in the [owner action register](owner-action-register.md). The critical path:

1. Consolidation approval (OA-01), repository visibility and licence (OA-03, OA-04).
2. Hosting, managed DB, IdP, domain (OA-09…OA-14).
3. Pilot agreement and Huawei northbound access (OA-15, OA-20).
4. AI budget and governance lead (OA-16, OA-17), only if Intelligence is to be piloted.
5. Independent penetration test before production (OA-21).
