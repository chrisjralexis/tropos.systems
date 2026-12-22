# Tropos documentation

> **Where things stand now: [00-current-status.md](00-current-status.md)** (authoritative; supersedes older readiness pages).
>
> **Start with the [developer handbook](handbook/README.md).** It is the authoritative, current reference: overview, architecture and diagrams, setup, development, security, database, integrations, deployment, troubleshooting, technical debt, onboarding, launch prerequisites, product guides and generated references.

Documents in this folder fall into three groups. **Current** documents are kept up to date and are linked from the handbook. **Historical** documents carry a banner and record decisions and evidence at the time; they are not instructions. **Generated** documents are rebuilt by `npm run docs:generate` and checked by `npm run check`.

## Current references

| Topic | Document |
|---|---|
| Developer handbook (start here) | [handbook/README.md](handbook/README.md) |
| **Current status, readiness gates and external dependencies** | [00-current-status.md](00-current-status.md) |
| Feature readiness, with evidence (Phase 6, historical) | [63-feature-readiness.md](63-feature-readiness.md) |
| Release readiness of the current `main` (a possible second candidate) | [qa/c10.2-release-readiness.md](qa/c10.2-release-readiness.md) |
| Risk register | [64-risk-register.md](64-risk-register.md) |
| Roadmap and estimates | [65-phase6-roadmap.md](65-phase6-roadmap.md) |
| Release candidate, stacked pull requests, consolidation plan, dependency review | [66-release-candidate.md](66-release-candidate.md) |
| Deployment runbook | [67-deployment-runbook.md](67-deployment-runbook.md), with [42-deployment.md](42-deployment.md) (container, rollback) and [59-hosting-architecture.md](59-hosting-architecture.md) (hosting options) |
| Operations runbook: backup, recovery, monitoring, incidents | [58-operations-runbook.md](58-operations-runbook.md) |
| Environments, profiles and capabilities | [20-environments.md](20-environments.md), [52-capabilities.md](52-capabilities.md) |
| Integration rules and per-integration designs | [06-integrations.md](06-integrations.md) (authorised test plans), [21-payments.md](21-payments.md), [22-vendor-integrations.md](22-vendor-integrations.md), [23-telematics.md](23-telematics.md), [24-ocpp-csms.md](24-ocpp-csms.md), [45-huawei-fusionsolar.md](45-huawei-fusionsolar.md), [46-energy-vendor-roadmap.md](46-energy-vendor-roadmap.md), [48-csms-integration.md](48-csms-integration.md), [54-integration-register.md](54-integration-register.md), [56-huawei-pilot-plan.md](56-huawei-pilot-plan.md) |
| Energy data and the pilot | [53-energy-data.md](53-energy-data.md), [68-energy-pilot-programme.md](68-energy-pilot-programme.md), [73-energy-pilot-onboarding.md](73-energy-pilot-onboarding.md), [74-energy-pilot-acceptance.md](74-energy-pilot-acceptance.md), [samples/energy](samples/energy/README.md) |
| Public data (Phase 6.7): sources, licensing, ingestion | [public-data/README.md](public-data/README.md), [source register](public-data/source-register.md), [licensing matrix](public-data/licensing-matrix.md), [data dictionary](public-data/data-dictionary.md), [permission requests](public-data/permission-requests.md), [NASA POWER](public-data/nasa-power.md), [Open Charge Map](public-data/open-charge-map.md), [phase6.7-progress.md](phase6.7-progress.md) |
| Driver maps and native testing | [55-driver-maps-offline.md](55-driver-maps-offline.md), [70-driver-native-testing.md](70-driver-native-testing.md) |
| Tropos Transition | [69-tropos-transition.md](69-tropos-transition.md), [71-transition-submission-workshop.md](71-transition-submission-workshop.md), [72-transition-reporting.md](72-transition-reporting.md), [75-cross-product-reporting.md](75-cross-product-reporting.md) (disabled by default) |
| Privacy pack (for counsel) | [19-privacy.md](19-privacy.md) |
| Regional configuration, SaaS structure, performance, infrastructure costs, pilot and beta programme | [47-caribbean-expansion.md](47-caribbean-expansion.md), [49-saas-commercial.md](49-saas-commercial.md), [50-performance.md](50-performance.md), [43-infrastructure-costs.md](43-infrastructure-costs.md), [60-beta-programme.md](60-beta-programme.md), [76-pilot-pathways.md](76-pilot-pathways.md) (C.6.4: five pilot pathways, decision points, administrator checklist) |
| Dependencies and licences | [07-dependencies-licensing.md](07-dependencies-licensing.md), [sbom/](sbom/) |
| Architecture decision records | [adr/](adr/) |
| API contract | [api/openapi.yaml](api/openapi.yaml) |
| Security inventories | [security/](security/) (privileged database paths, etc.) |
| Data standards | [standards/](standards/) |
| Demonstration script | [demo-guide.md](demo-guide.md) |
| Current phase checkpoint | [phase6.3-progress.md](phase6.3-progress.md) |

## Generated (do not edit)

| Document | Generator |
|---|---|
| [57-reference.md](57-reference.md): roles × permissions, profiles × capabilities, integration register, settings | `scripts/gen-reference.ts` |
| [handbook/reference/schema.md](handbook/reference/schema.md): data dictionary | `scripts/gen-schema-docs.ts` |
| [handbook/reference/api.md](handbook/reference/api.md): API reference | `scripts/gen-api-docs.ts` |
| [handbook/reference/client-api-map.md](handbook/reference/client-api-map.md): client → API map | `scripts/gen-client-map.ts` |

## Historical (kept for the record; each carries a banner naming its current replacement)

| Group | Documents |
|---|---|
| Phase 1 onboarding package | [01](01-overview.md), [02](02-architecture.md), [03](03-data-model.md), [04](04-api.md), [05](05-security-privacy.md), [08](08-setup.md), [09](09-testing.md), [10](10-readiness-matrix.md), [11](11-backlog.md), [12](12-plan.md) |
| Phase 2 | [13](13-operations-parity.md), [14](14-energy.md), [15](15-driver.md), [16](16-interoperability.md), [17](17-release-gates.md), [18](18-merge-sequence.md) |
| Phase 3 | [25](25-security-review.md), [26](26-feature-status.md), [27](27-beta-handbook.md), [28](28-launch-checklist.md), [29](29-developer-onboarding.md), [30](30-phase3-report.md) |
| Phases 4–5.5 | [40](40-phase4-report.md), [41](41-engineering-audit.md), [51](51-beta-package.md), [62](62-developer-handover.md) |
| Phase reports and checkpoints | [phase5](phase5-completion-report.md), [5.1](phase5.1-progress.md), [5.2](phase5.2-completion-report.md), [5.3](phase5.3-completion-report.md), [5.4](phase5.4-completion-report.md), [5.5](phase5.5-completion-report.md), [6](phase6-completion-report.md), [6.1](phase6.1-completion-report.md), [6.2](phase6.2-completion-report.md) (each with its progress file) |
| Tropos Systems branding and proposed domains (Phase 6.8 planning) | [branding/domain-architecture.md](branding/domain-architecture.md) |
| Phase 6.7.3 (public intelligence, integrity, ecosystem foundations) | [phase6.7.3-completion-report.md](phase6.7.3-completion-report.md), [phase6.7-progress.md](phase6.7-progress.md) |
| QA and development programme (Phases C.2.2–D): brief, progress, defects, remaining work | [qa/development-programme.md](qa/development-programme.md), [qa/development-progress.md](qa/development-progress.md), [qa/consolidated-defect-register.md](qa/consolidated-defect-register.md), [qa/remaining-developer-work.md](qa/remaining-developer-work.md), [Replit handover](qa/claude-core-remediation-handover.md) |
| Evidence and screenshots | [evidence/](evidence/), [screenshots/](screenshots/) |

Operations-specific prototype documentation from the original design handoff remains in [`apps/operations/docs/`](../apps/operations/docs/).
