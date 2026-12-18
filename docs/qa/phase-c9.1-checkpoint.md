# Phase C.9.1 checkpoint: gates, baseline and plan

**Baseline:** `release/1.0` at `e9a5723` (end of C.9.0). CI run 48249626695 passed all six jobs. Draft PR #26 → `main`.
**Version:** 1.0.0-rc.1. **Nothing is merged, tagged, published or deployed.**

## Gates

| Gate | Scope | Who decides | State at the end of C.9.1 |
|---|---|---|---|
| **A: independent engineering** | Code, tests, local rehearsal, documentation | Development (autonomous) | **Done**, see [report](phase-c9.1-report.md) |
| **B: release approval** | Merge PR #26, tag, activate image publication, close superseded PRs, repository visibility and protection, publish artifacts, vulnerability exceptions | REAP (explicit, per action) | **Prepared, awaiting REAP.** Exact sequence in [79 §10](../79-release-manifest-and-consolidation.md); decisions OA-01, OA-02, OA-03, OA-06, OA-07, OA-24, OA-25, OA-32 |
| **C: live staging** | Purchases, DNS, external accounts, managed DB, e-mail, any internet-reachable deployment, any spend | REAP (approval and accounts) | **Blocked: no approval or accounts.** Owner execution package: [93](../93-infrastructure-schedule-and-budget.md), [94](../94-identity-and-email-activation.md), [95](../95-integration-activation-register.md), [owner register](owner-action-register.md) |

## Prioritised plan (as executed)

The plan follows the brief's effort split:

| Share | Area | Work |
|---|---|---|
| 30% | Release and deployment | Pinned workflow, CI-check verification, dry run, SBOM; staging configuration hardening; DB TLS negative tests; full local rehearsal including rollback |
| 25% | Ecosystem polish | Energy new-customer journey; console account reactivation; website privacy page and headers; keyboard journeys |
| 20% | Security and reliability | DEP-04, DEP-05, REL-C91-01, RB-01, the vulnerability proposal |
| 15% | Integration and pilots | Activation register, identity and e-mail activation, pilot readiness |
| 5% | AI | Preflight ordering, fail-closed cost, free-text rule, circuit breaker |
| 5% | Commercial and docs | Budgets and registers |

No new stacked branches: all work is on `release/1.0` (PR #26), in incremental commits.
