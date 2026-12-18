# C.8 readiness and risk registers

## 1. Readiness

"Ready" means ready for the next gated step. It does **not** mean production or commercial readiness; both need the real-world validation named in each row.

| Area | State | Evidence | Next gate |
|---|---|---|---|
| Release consolidation | Plan ready | [79](../79-release-manifest-and-consolidation.md) | OA-01 |
| Disclosure (cross-product reporting) | Remediated; off by default | C8-01 tests | Approved methodology (OA-22) |
| Outbox and jobs | Fenced and concurrency-tested | C8-02…05 tests on PostgreSQL | Real provider with idempotency (OA-19) |
| Identity | Controls reviewed; mock IdP only | C.7 evidence; C.8 review | Real IdP (OA-13), pen test (OA-21) |
| Staging deployment | Template hardened and validated offline | `check-deploy` tests; CI container smoke | Provisioning (OA-10…14), S1–S12 |
| Live Energy pilot | Package ready; no live data | [87](../87-live-energy-pilot-package.md) | OA-15, OA-20 |
| Tropos Intelligence | Gateway and controls built; AI off; mock only | `c8-intelligence` tests | OA-16, OA-17 |
| Commercial | Assumptions only | [88](../88-commercial-guide-and-cost-model.md) | OA-18 |
| Website | Outline only | [81 §4](../81-domains-dns-and-website.md#4-corporate-website-implementation-ready-outline) | OA-09, OA-15 |
| UAV and digital twin | Plan only | [86](../86-uav-and-digital-twin-roadmap.md) | Commissioning |

## 2. Risks

| Id | Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|---|
| R1 | Public repository exposes design and history to attackers and copiers | High | Medium | OA-03 (private), OA-04 (licence) | REAP |
| R2 | Disclosure methodology not approved; institutional reporting could reveal an organisation's data | Medium | High | Off by default; frozen model; fail closed; OA-22 | REAP / institution |
| R3 | Huawei northbound access delayed or the API differs from public descriptions | High | Medium | CSV fallback; parallel run before relying on data | REAP / client |
| R4 | Staging misconfiguration (for example, exposing the API with two trusted hops) | Medium | Medium | Validator; acceptance tests S2, S4 | DevOps |
| R5 | AI cost overrun once a paid provider is added | Low | Medium | Hard budgets, worst-case reservation, alerts, emergency switch | AI lead |
| R6 | AI output trusted as engineering advice | Medium | High | Evidence-only explanations, hypothesis labels, advisory notice, no actions | AI lead |
| R7 | Long-running stacked branches diverge further from `main` | High | Medium | Consolidate in C.9 | REAP |
| R8 | Message outcome `unknown` left unreviewed (invitation never received) | Medium | Low | Console shows `unknown`; renewal flow | Platform admin |
| R9 | Single staging host is a single point of failure | Medium | Low (staging) | Backups, rebuild runbook; HA for production | DevOps |
| R10 | Expo docs (v57) unreachable from the build environment; Driver changes unverified on devices | Medium | Medium | Driver untouched in C.8; device testing per docs/70 | Mobile lead |
| R11 | Pricing assumptions wrong | Medium | High | Pilot interviews before setting prices (OA-18) | REAP |
