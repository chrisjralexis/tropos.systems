# Phase C.9.2 checkpoint: release hardening, product excellence and corporate brand

**Baseline:** `release/1.0` at `7889433` (end of C.9.1). CI run 48299993588 passed all six jobs. Draft PR #26 → `main`. Migrations 0001–0052.
**Version:** 1.0.0-rc.1. **Nothing is merged, tagged, published or deployed.**

## Gates at the end of C.9.2

| Gate | Scope | Who decides | State |
|---|---|---|---|
| **A: independent engineering** | Code, tests, local rehearsal, documentation | Development | **Done**, see [report](phase-c9.2-report.md) |
| **B: release approval** | CODEOWNERS and protection, then review, then merge PR #26, then tag, then image publication | REAP, per action, in the [79 §12](../79-release-manifest-and-consolidation.md#12-exact-merge-and-release-sequence-c92-supersedes-10) order | **Prepared, awaiting REAP.** OA-32 is no longer needed (superseded). The one HIGH finding needs only an engineering digest refresh (A14) |
| **C: first private staging (C.9.3)** | Accounts, DNS, managed services, deployment, acceptance, recovery drill | REAP (accounts), then engineering | **Blocked on accounts.** [Execution plan](c9.3-deployment-execution-plan.md) ready |

## Plan as executed

Effort shares are approximate. AI was kept to a supporting role, as briefed.

| Share | Area | Work |
|---|---|---|
| 30% | Release and deployment | Distroless image; promotion workflow; check identity; exceptions and SBOM checks; CA secret; edge-mode consistency; schema-compatibility policy (0053); coordinated DR; rollback rehearsal; graceful drain |
| 30% | Corporate website | 11 pages redesigned: homepage, 5 products, 7 industries, about, pilot, contact, privacy. Real synthetic-demo screenshots with provenance; self-hosted typeface; preview package |
| 15% | Product refinement | Admin concurrency; Driver build validation; Energy and Transition reviews; deferred items with reasons |
| 10% | Performance | 5-minute and 3-minute mixed runs with injected disruptions |
| 5% | AI assurance | Evidence figures, rate preflight, in-flight revocation |
| 10% | Documentation and registers | Report, evidence, plans, registers |

Single branch `release/1.0`. No stacked branches.
