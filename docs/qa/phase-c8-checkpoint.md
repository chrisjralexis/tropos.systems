# Phase C.8 checkpoint and implementation plan

Release engineering, cloud deployment readiness, artificial intelligence and commercialisation preparation.

## Baseline (verified 2026-12-09)

| Item | Value |
|---|---|
| Starting commit | `89e7b3f` (`feature/tropos-c7-pilot-assurance`, PR #24, CI run 47878777784 green, 6/6 jobs) |
| Branch | `feature/tropos-c8-release-staging`, draft PR #25 against #24 |
| Commits ahead of `main` at start | 221 |
| Latest migration at start | 0050 (`outbound_messages`) |
| Core suite at start | 732 passed, 8 skipped (PGlite) |

## Plan and status

| Microphase | Priority | Scope in this phase | Status |
|---|---|---|---|
| C.8.1 Release engineering | P1 | Inventory, manifest, consolidation plan, versioning, rollback, licensing and public-repository governance ([79](../79-release-manifest-and-consolidation.md)) | Done (documents; owner decisions listed) |
| C.8.2A Disclosure | P1 | Reproduce and fix C8-01; regression tests | Done (`1fd086f`) |
| C.8.2B Outbox and jobs | P1 | Concurrency, fencing, ambiguous outcomes (C8-02..05) | Done (`d8c4eec`, migration 0051) |
| C.8.2C Identity and application security | P1 | Review, penetration-test scope ([security report](c8-security-disclosure-assurance.md)) | Done (review; no external test performed) |
| C.8.3 Domains and publishing | P3 | DNS template, host plan, website structure ([81](../81-domains-dns-and-website.md)) | Done (documents; no domain registered) |
| C.8.4 Cloud hosting and Dokploy | P1 | Compose hardening, validator, Dokploy package ([80](../80-dokploy-staging-package.md)) | Done (`0deea66`; nothing provisioned) |
| C.8.5 API guide and integration register | P2 | ([82](../82-api-guide-and-integration-register.md)) | Done |
| C.8.6 Tropos Intelligence | P2 | Gateway, mock provider, off by default ([83](../83-tropos-intelligence.md)) | Done (`0deea66`, migration 0052) |
| C.8.7 AI financial controls | P2 | Budgets, reservation, alerts, emergency switch, console panel | Done |
| C.8.8 Copilot | P3 | Specification and a synthetic demonstration endpoint ([85](../85-energy-copilot.md)) | Done (mock only) |
| C.8.9 UAV and digital twin | P3 | Feasibility roadmap ([86](../86-uav-and-digital-twin-roadmap.md)) | Done (plan only) |
| C.8.10 AI governance | P2 | ([84](../84-ai-governance.md)) | Done |
| C.8.11 Live Energy pilot package | P1 | ([87](../87-live-energy-pilot-package.md)) | Done |
| C.8.12 Commercial guide | P2 | ([88](../88-commercial-guide-and-cost-model.md)) | Done (assumptions only) |
| C.8.13 Documentation and handover | P3 | Roadmap ([89](../89-roadmap-c9-to-e.md)), registers, owner actions, report | Done |

Nothing in this phase registered a domain, bought infrastructure, deployed a service, activated a paid AI API, connected equipment or payments, or sent real data anywhere.
