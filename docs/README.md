# Tropos documentation

**Three pages lead to everything else:**

| Question | Page |
|---|---|
| I am a developer and new. Where do I begin? | [First day and first week](handbook/12-onboarding.md) |
| How is it built, and how do I change it? | [Developer handbook](handbook/README.md) |
| Where does it stand today? | [00 · Current status](00-current-status.md) (how it got there: [history](00-history.md)) |

**Four kinds of document:**

| Kind | Rule |
|---|---|
| **Current** | Kept up to date. Follow it |
| **Generated** | Written by `npm run docs:generate`, compared by `npm run check`. Never edit it by hand |
| **Plan or draft** | Prepared for a decision that has not been taken. Nothing in it is approved or done |
| **Historical** | Evidence of what was decided and tested at the time. **Never an instruction,** even without a banner |

`npm run check` fails when a document in this folder is missing from this page.

## Current

| Topic | Documents |
|---|---|
| Release and versions | [96](96-release-governance-and-procedure.md) procedure, [97](97-versioning-and-release-policy.md) versions; notes in [`release/notes`](../release/notes/v1.0.0-rc.5.md) |
| Environments and capabilities | [20](20-environments.md), [52](52-capabilities.md) |
| Deployment | **[110](110-private-staging-one-page.md) private staging on one page**, [67](67-deployment-runbook.md) runbook, [78](78-staging-setup-guide.md) staging step by step, [80](80-dokploy-staging-package.md) Dokploy, [42](42-deployment.md) container and rollback, [103](103-field-edge-staging-package.md) Field and Edge, [107](107-staging-readiness.md) what is missing for staging |
| Operation: backup, recovery, monitoring, incidents | [58](58-operations-runbook.md); [an alert arrived](58-operations-runbook.md#9--for-reaps-administrator-an-alert-arrived): what the administrator of REAP does |
| Architecture of staging and the pilot | **[59](59-hosting-architecture.md)** one server and four rented services: diagram, and what each part is today |
| Identity, e-mail, messages | [94](94-identity-and-email-activation.md), [77](77-transactional-communications.md) |
| Integrations | [82](82-api-guide-and-integration-register.md) register, [95](95-integration-activation-register.md) activation, [06](06-integrations.md) test plan before any live connection; designs: [21](21-payments.md) payments, [22](22-vendor-integrations.md) solar vendors, [23](23-telematics.md) vehicles, [24](24-ocpp-csms.md) and [48](48-csms-integration.md) charging, [45](45-huawei-fusionsolar.md) and [56](56-huawei-pilot-plan.md) Huawei, [46](46-energy-vendor-roadmap.md) other brands |
| Energy data | [53](53-energy-data.md), [73](73-energy-pilot-onboarding.md) onboarding by file, [samples](samples/energy/README.md) |
| Public demonstration | [115](115-public-demonstration.md) what it is, how it is built, publishing, costs |
| Corporate website | [106](106-website-publication-runbook.md) publishing on `tropos.systems`; [81](81-domains-dns-and-website.md) domains; [guide](handbook/products/website.md) |
| Driver | [55](55-driver-maps-offline.md) maps and offline, [70](70-driver-native-testing.md) and [104](104-mobile-readiness.md) phones |
| Transition | [69](69-tropos-transition.md), [71](71-transition-submission-workshop.md) submissions, [72](72-transition-reporting.md) reports, [75](75-cross-product-reporting.md) contributions from other products (off), [116](116-programme-mrv.md) MRV of programmes: a proposal, nothing built |
| What is whose | [117](117-intellectual-property-inventory.md) inventory for counsel (draft), [licences](sbom/licences.md) |
| Partners and investors | [118](118-partner-information-room.md) what is public, a room for the rest (proposal, nothing switched on), decisions |
| Field and Edge | [98](98-field-edge-contracts-and-plan.md) contracts and migration numbers |
| Intelligence | [83](83-tropos-intelligence.md) architecture, [84](84-ai-governance.md) governance, [85](85-energy-copilot.md) Copilot, [105](105-intelligence-evaluation.md) evaluation, [119](119-shared-intelligence.md) one finding shared by Energy and Field, [120](120-intelligence-of-every-product.md) one question for each product |
| Public data | [public-data](public-data/README.md): [sources](public-data/source-register.md), [licences](public-data/licensing-matrix.md), [dictionary](public-data/data-dictionary.md), [permission requests](public-data/permission-requests.md) |
| Website and domains | [81](81-domains-dns-and-website.md) |
| Demonstrations | [102](102-c9i-demonstration-journeys.md) journeys, [guide](demo-guide.md) |
| Performance, regions, subscriptions | [50](50-performance.md), [47](47-caribbean-expansion.md), [49](49-saas-commercial.md) |
| Risks, privacy, licences | [64](64-risk-register.md), [19](19-privacy.md) (draft for counsel), [07](07-dependencies-licensing.md), [sbom](sbom/licences.md) |
| Open work, owner decisions, quality evidence | [qa](qa/README.md) |
| Decisions and their reasons | [adr](adr/) |
| Security inventories, data standard | [security](security/), [standards](standards/DATA-STANDARDS.md) |

## Generated

| Document | Generator |
|---|---|
| [57 · Roles, capabilities, integrations, settings](57-reference.md) | `scripts/gen-reference.ts` |
| [Data dictionary](handbook/reference/schema.md) | `scripts/gen-schema-docs.ts` |
| [API reference](handbook/reference/api.md), from [openapi.yaml](api/openapi.yaml) | `scripts/gen-api-docs.ts` |
| [Client → API map](handbook/reference/client-api-map.md) | `scripts/gen-client-map.ts` |
| [Codebase map](handbook/reference/codebase-map.md) | `scripts/gen-codebase-map.ts` |

## Plans and drafts

| Topic | Documents |
|---|---|
| Order of the remaining phases | [89](89-roadmap-c9-to-e.md) |
| **Takeover by a professional developer:** the job, the way to staging in order, hours, contract results, first 30 days (parts 8 and 11: draft) | [111](111-developer-takeover-package.md) |
| **The copy of an organisation's records, and what happens when a customer leaves** (what a customer receives: draft) | [112](112-organisation-copy-and-leaving.md) |
| **From rc.4 to the next candidate, and back:** what was compared, readings whose origin cannot be proved, when not to go back | [114](114-upgrade-from-rc4.md) |
| **The first customer from the contract to the farewell:** seventeen steps, who does each and where, what stood in the way | [113](113-first-customer-journey.md) |
| **What only the owner can decide**, on one page | [122](122-owner-decisions.md) |
| **First pilot: scope, decisions, agreement, forms** (draft, not approved) | [108](108-first-pilot-review-package.md), [kit for two facilities](pilot/two-facility-kit.md) (checklists, mapping of a file, lessons), [three simulated months of it](pilot/simulation-outcome.md), [first steps for a customer and a technician](pilot/first-steps.md), [121](121-pilot-review-rehearsal.md) fourteen days rehearsed, with a loss and a recovery |
| **Independent assessments: what to hand over** (none has taken place) | [109](109-independent-assessment-packages.md) |
| Pilots | [91](91-pilot-packages.md) all products, [87](87-live-energy-pilot-package.md), [68](68-energy-pilot-programme.md) and [74](74-energy-pilot-acceptance.md) Energy, [76](76-pilot-pathways.md) pathways, [60](60-beta-programme.md) beta programme |
| Cost of hosting | [43](43-infrastructure-costs.md), [93](93-infrastructure-schedule-and-budget.md), [90](90-owner-domain-and-hosting-guide.md) guide for the owner |
| Commercial | [88](88-commercial-guide-and-cost-model.md) (assumptions, no prices) |
| Field trial, Edge laboratory, gateway specification | [99](99-c9h-field-employee-trial.md), [100](100-c9h-edge-laboratory-plan.md), [101](101-c9h-edge-procurement-specification.md) |
| Drones and digital twin | [86](86-uav-and-digital-twin-roadmap.md) |
| Brand and domains | [branding](branding/domain-architecture.md) |

## Historical

| Group | Documents |
|---|---|
| Phase 1 | [01](01-overview.md), [02](02-architecture.md), [03](03-data-model.md), [04](04-api.md), [05](05-security-privacy.md), [08](08-setup.md), [09](09-testing.md), [10](10-readiness-matrix.md), [11](11-backlog.md), [12](12-plan.md) |
| Phase 2 | [13](13-operations-parity.md), [14](14-energy.md), [15](15-driver.md), [16](16-interoperability.md), [17](17-release-gates.md), [18](18-merge-sequence.md) |
| Phase 3 | [25](25-security-review.md), [26](26-feature-status.md), [27](27-beta-handbook.md), [28](28-launch-checklist.md), [29](29-developer-onboarding.md), [30](30-phase3-report.md) |
| Phases 4 and 5 | [40](40-phase4-report.md), [41](41-engineering-audit.md), [51](51-beta-package.md), [54](54-integration-register.md), [62](62-developer-handover.md) |
| Phase 6 | [63](63-feature-readiness.md), [65](65-phase6-roadmap.md), [66](66-release-candidate.md) |
| Consolidation; notes of the first candidate | [79](79-release-manifest-and-consolidation.md), [92](92-release-notes-1.0.0-rc.1.md) |
| Reports and notes of each phase | 5: [report](phase5-completion-report.md) · 5.1: [notes](phase5.1-progress.md) · 5.2: [report](phase5.2-completion-report.md), [notes](phase5.2-progress.md) · 5.3: [report](phase5.3-completion-report.md), [notes](phase5.3-progress.md) · 5.4: [report](phase5.4-completion-report.md), [notes](phase5.4-progress.md) · 5.5: [report](phase5.5-completion-report.md), [notes](phase5.5-progress.md) · 6: [report](phase6-completion-report.md), [notes](phase6-progress.md) · 6.1: [report](phase6.1-completion-report.md), [notes](phase6.1-progress.md) · 6.2: [report](phase6.2-completion-report.md), [notes](phase6.2-progress.md) · 6.3: [report](phase6.3-completion-report.md), [notes](phase6.3-progress.md) · 6.4: [report](phase6.4-completion-report.md), [notes](phase6.4-progress.md) · 6.5: [report](phase6.5-completion-report.md), [notes](phase6.5-progress.md) · 6.6: [report](phase6.6-completion-report.md), [notes](phase6.6-progress.md) · 6.7: [notes](phase6.7-progress.md) · 6.7.3: [report](phase6.7.3-completion-report.md) |
| Phases C.1 to C.10 | [qa](qa/README.md#historical-reports-and-evidence) |
| Evidence and pictures | [evidence](evidence/), [screenshots](screenshots/), [pilot templates](pilot/) |
| The first Operations prototype | [`apps/operations/docs`](../apps/operations/docs/) |
