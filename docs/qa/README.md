# Registers and quality evidence

`npm run check` fails when a document in this folder is missing from this page.

## Current registers

| Register | Holds |
|---|---|
| [Beta test, C.11C](c11c-beta-register.md) | What was tried in every product, in thirteen roles; sixteen faults with cause, correction and test; what was not tested |
| [Regression of all products, Stage 5](stage5-regression.md) | Two testers against expectations written first: 31 defects of 30 December 2026, what was wrong and what it is now; what was left and why |
| [The screens as nine kinds of person, Stage 5](stage5-end-user-review.md) | What was looked at on 30 December 2026, at which sizes, with long names and without the service; twelve corrections; what was left; no physical device |
| [Figures that can be defended, Stage 1](stage1-defensible-figures.md) | Units, forecasts, batteries and missing readings: four findings of 29 December 2026, what an issued report said and says now, what an engineer still has to confirm |
| [Second independent audit, C.11I](c11i-audit-register.md) | Sixteen findings of 28 December 2026: reproduced, corrected or open |
| [Findings of the independent audit](c11a-audit-register.md) | Nine findings of December 2026, how each was reproduced and what became of it |
| [Remaining developer work](remaining-developer-work.md) | Every open engineering item (A, B, D numbers) |
| [Owner actions](owner-action-register.md) | Everything only the owner can decide or do (OA numbers) |
| [Risks and readiness, C.8](c8-readiness-and-risk-registers.md) | With [docs/64](../64-risk-register.md) |
| [Owner's standing mandate](owner-standing-development-mandate.md) | What development may and may not do without asking |
| [Schema compatibility](c9.3-schema-compatibility-matrix.md) | Which application runs on which database schema; policy for migrations |
| [Methodology of Transition](c4-methodology-verification-matrix.md) | How each indicator is checked |
| [Disclosure between products](c7-disclosure-assurance-matrix.md) | What each released field may reveal |
| [Design system adoption](c9.6-design-system-adoption.md) | How it is measured |
| [Capabilities, journeys and defects, C.10.6](c10.6-capability-and-defects.md) | What each product can do, with evidence; what the audit found; functions without a screen |
| [Trying Tropos yourself, C.10.6](c10.6-owner-testing-guide.md) | For the owner: twelve things to try in an hour, and what to expect |

## Current procedures and drafts waiting for a decision

| Topic | Documents |
|---|---|
| Checks without GitHub Actions | [local procedure](c9i-local-qa-procedure.md) |
| Staging | [preparation and gaps](c9i-staging-preparation.md), [execution plan](c9.3-deployment-execution-plan.md), [runbook](c9r-staging-runbook.md) |
| First live Energy pilot | **[package for the decision](../108-first-pilot-review-package.md)**, [plan](c9a-live-energy-pilot-plan.md), [pack](c9r-energy-pilot-pack.md), [rehearsal with synthetic customers](c10.8-synthetic-pilot.md), [the same review with a loss in the middle](../121-pilot-review-rehearsal.md) |
| Policies (proposed, not approved) | [drafts](c9r-owner-policies-draft.md) |
| Engineering review of the Copilot (not done) | [worksheet](c10-engineering-review-worksheet.md) |
| Bringing in a country | [checklist](c4-jurisdiction-onboarding-checklist.md) |
| Manual accessibility review (not done) | [test package](c9.1-accessibility-test-package.md) |
| Website and public demonstration: every upload | [checklist for the owner](c9.3-website-publication-checklist.md) |
| Owner's own acceptance (not done) | [latest package](c9.6-owner-acceptance-package.md), [set-up and testing guide](c9.6-owner-setup-and-testing-guide.md) |

## Historical: reports and evidence

What was found, changed and tested in each phase. Numbers and states belong to their date.

| Phase | Documents |
|---|---|
| C.11G | [report](phase-c11g-report.md): positioning, home page, partners and investors, information room (proposal) |
| C.11H | [report](phase-c11h-report.md): independent findings of 28 December 2026, what goes wrong over time, pilot readiness |
| C.11F | [report](phase-c11f-report.md): website and Experience Centre refined, open to enquiries |
| C.11E | [report](phase-c11e-report.md), [register](c11e-register.md): what is online, labels of origin, the way to staging, foundations for MRV of programmes |
| C.11D | [report](phase-c11d-report.md): website corrections, public demonstration |
| C.11C | [report](phase-c11c-report.md), [register of the beta test](c11c-beta-register.md) |
| C.11 | **[C.11B: the first customer, from the contract to the farewell](phase-c11b-report.md)**, **[C.11A: what an independent audit found, and what was done](phase-c11a-report.md)**, [register of its findings](c11a-audit-register.md) |
| C.10 | **[C.10.9: last refinement, preparation of private staging, takeover by a developer](phase-c10.9-report.md)**, [C.10.8A: findings of an independent assessment, readiness for rc.4](phase-c10.8a-report.md), [C.10.8: private staging assurance and the first pilot](phase-c10.8-report.md), [C.10.7: quality assurance and hardening](phase-c10.7-report.md), [C.10.6: functions, navigation and website](phase-c10.6-report.md), [C.10.5: reliability and staging preparation](phase-c10.5-report.md), [C.10.4: developer handover](phase-c10.4-report.md), [C.10.3C](phase-c10.3c-report.md), [C.10.3B](phase-c10.3b-report.md), [C.10.3A](phase-c10.3a-report.md), [release readiness of rc.2, and what follows it](c10.2-release-readiness.md), [C.10.1](phase-c10.1-report.md) |
| C.9 (Field, Edge, Experience Centre) | [C.9I](c9i-ecosystem-experience-report.md), [assurance](c9i-assurance-reconciliation.md), [description of #35](c9i-pr-description.md), [C.9EF](c9ef-field-edge-integration-report.md), [C.9E.1](c9e1-edge-foundation-report.md), [C.9F.1](c9f1-field-foundation-report.md) |
| C.9V, C.9R (release) | [governance](c9v-release-governance-report.md), [protection](c9v-repository-protection.md), [approval package](c9v-owner-approval-package.md), [branches](c9v-branch-inventory.md), [exposure](c9v-exposure-assessment.md), [release acceptance](c9r-release-acceptance.md) |
| C.9.6 | [report](phase-c9.6-report.md), [assurance](c9.6-assurance.md), [comparison with competitors](c9.6-competitive-benchmark.md), [C.9.6.1](c9.6.1-report.md), [its checklist](c9.6.1-owner-checklist.md), [migration 0060](c9.6.1-migration-0060-amendment.md), [C.9.6.3](c9.6.3-report.md) |
| C.9.5 | [report](phase-c9.5-report.md), [checkpoint](phase-c9.5-checkpoint.md), [commissioning](c9.5-commissioning-assurance.md), [interface audit](c9.5-ui-audit-and-plan.md), [acceptance package](c9.5-owner-acceptance-package.md) |
| C.9.4 | [report](phase-c9.4-report.md), [checkpoint](phase-c9.4-checkpoint.md), [improvements](c9.4-product-improvement-register.md), [commercial readiness](c9.4-commercial-readiness-register.md), [security](c9.4-security-and-infrastructure.md), [governance](c9.4-repository-governance.md), [acceptance package](c9.4-owner-acceptance-package.md) |
| C.9.3 | [report](phase-c9.3-report.md), [checkpoint](phase-c9.3-checkpoint.md), [redundancy](c9.3-redundancy-and-auth-evidence.md), [runtime](c9.3-runtime-and-release-evidence.md), [refinement](c9.3-product-refinement-report.md), [acceptance checklist](c9.3-owner-acceptance-checklist.md), [browser guide](c9.3-owner-browser-testing-guide.md) |
| C.9.2 | [report](phase-c9.2-report.md), [checkpoint](phase-c9.2-checkpoint.md), [deployment and recovery](c9.2-deployment-and-recovery-evidence.md), [performance](c9.2-performance-results.md), [refinement](c9.2-product-refinement-report.md), [runtime image](c9.2-runtime-image-and-release-evidence.md), [security](c9.2-security-assessment.md), [website](c9.2-website-preview.md) |
| C.9.1, C.9.0 | [C.9.1](phase-c9.1-report.md), [checkpoint](phase-c9.1-checkpoint.md), [rehearsal](c9.1-deployment-rehearsal.md), [C.9.0](phase-c9-report.md), [checkpoint](phase-c9-checkpoint.md), [calculations, with the review of missing information of 31 December 2026](c9-calculation-verification.md), [refinement](c9-refinement-register.md), [security and AI](c9-security-ai-assurance.md), [accessibility](c9-ux-accessibility-assessment.md) |
| C.8, C.7 | [C.8](phase-c8-report.md), [checkpoint](phase-c8-checkpoint.md), [security](c8-security-disclosure-assurance.md), [C.7](phase-c7-report.md), [checkpoint](phase-c7-checkpoint.md), [identity](c7-identity-invitation-evidence.md), [pilot readiness](c7-pilot-readiness-matrix.md) |
| C.6, C.5 | [C.6](phase-c6-report.md), [checkpoint](phase-c6-checkpoint.md), [C.5](phase-c5-report.md), [checkpoint](phase-c5-checkpoint.md), [workflows](c5-workflow-evidence-matrix.md) |
| C.4 to C.1 | [C.4](phase-c4-transition-report.md), [defects](phase-c4-defects.md), [C.3](phase-c3-driver-report.md), [defects](phase-c3-defects.md), [C.2](phase-c2-operations.md), [defects](phase-c2-defects.md), [C.1](phase-c1-core-energy.md), [defects](phase-c1-defects.md), [evidence](phase-c1-c2-evidence-summary.json), [handover from Replit](claude-core-remediation-handover.md), [Replit](replit-environment-assessment.md) |
| Programme until C.9 | [programme](development-programme.md), [progress](development-progress.md), [consolidation](qa-consolidation-inventory.md), [all defects](consolidated-defect-register.md) |
| Phase 6.6 | [defects](defect-register.md), [results](test-results.md), [screens](screen-coverage.md), [interface audit](ux-audit.md), [acceptance guide](owner-acceptance-testing.md) |
