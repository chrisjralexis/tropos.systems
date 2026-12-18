# Phase C.9.3 checkpoint: private cloud deployment readiness, reliability, refinement and owner acceptance

**Baseline:** `release/1.0` at `26c31bd` (end of C.9.2), CI run 48359967555, with all 6 jobs passed. Migrations 0001–0053. Version 1.0.0-rc.1, draft PR #26.

**Nothing is merged, tagged, published, deployed or bought.**

## Gates at the end of C.9.3

| Gate | State |
|---|---|
| **A: independent engineering** | **Done.** See the [report](phase-c9.3-report.md) |
| **B: release approval** | **Approval-ready, awaiting REAP.** The release blocker is resolved (patched runtime, 0 findings). Sequence: [79 §12–13](../79-release-manifest-and-consolidation.md#13-c93-changes-to-the-release-process) |
| **C: private cloud deployment** | **Blocked on accounts and approval.** Executable configuration and plan: [C.9.3 plan](c9.3-deployment-execution-plan.md), including §5. **Staging is not accepted**, and will not be until REAP signs the acceptance record (OA-37) |

## Effort as executed (approximate)

| Share | Area |
|---|---|
| 30% | Release blockers and deployment engineering: A14 patch stage; release workflow IP fix; ClamAV and third-party image pins; readiness integrity; compatibility matrix |
| 20% | Reliability and authentication: two replicas, HAProxy, rolling restart, kill drill, REL-C92-04 root cause |
| 25% | Product: Driver charging summary (API and UI); AI access revocation; decision packages; Transition designs; product report |
| 10% | Owner testing: demo isolation, fresh-clone verification, Experience Centre testing box, guide, checklist, screenshots |
| 10% | Integration and pilot preparation: activation register §4–5, C.9A plan, cost scenarios |
| 5% | Intelligence: in-flight access revocation; claim-validation assessment |

All work is on `release/1.0` (PR #26). No stacked branches.
