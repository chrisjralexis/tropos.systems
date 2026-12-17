# C.9V VG-08 · Historical branch and pull-request register (nothing closed or deleted)

Read on 17 Dec 2026 from git (`git fetch --prune`) and the GitHub REST API. **No branch was deleted and no PR was
closed.** Every proposed action needs REAP's approval (docs/96 §3 step 13), and closing waits until the consolidation
has been merged and verified.

**Result:** every one of the 25 stacked phase branches, the two hand-off branches and `main` is an **ancestor of
`release/1.0`** (`git merge-base --is-ancestor`): 0 commits not contained. Consolidating `release/1.0` therefore
includes all historical development. Nothing outside it would be lost.

## 1. Open pull requests (26, all draft)

The stack: #1 targets `main`; each later PR targets the previous phase branch; #26 (`release/1.0` → `main`) carries
the whole ecosystem.

| PR | Head branch | Base | Head SHA | Head date | Contained in release/1.0 | Proposed action (needs approval) |
|---|---|---|---|---|---|---|
| #1 | `feature/tropos-ecosystem-foundation` | `main` | `380a2c9` | 2026-11-29 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #2 | `feature/tropos-ecosystem-beta-readiness` | `feature/tropos-ecosystem-foundation` | `d8d1a97` | 2026-11-30 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #3 | `feature/tropos-closed-beta-readiness` | `feature/tropos-ecosystem-beta-readiness` | `641fccb` | 2026-11-30 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #4 | `feature/tropos-phase4-production-engineering` | `feature/tropos-closed-beta-readiness` | `6ab5aa7` | 2026-11-30 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #5 | `feature/tropos-phase5-pilot-commercial-readiness` | `feature/tropos-phase4-production-engineering` | `2e6df24` | 2026-12-02 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #6 | `feature/tropos-phase5.1-product-polish` | `feature/tropos-phase5-pilot-commercial-readiness` | `1f3b458` | 2026-12-02 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #7 | `feature/tropos-phase5.2-integrity-polish` | `feature/tropos-phase5.1-product-polish` | `a3169ad` | 2026-12-02 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #8 | `feature/tropos-phase5.3-enterprise-experience` | `feature/tropos-phase5.2-integrity-polish` | `8e847c2` | 2026-12-02 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #9 | `feature/tropos-phase5.4-driver-experience` | `feature/tropos-phase5.3-enterprise-experience` | `e3576ae` | 2026-12-02 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #10 | `feature/tropos-phase5.5-ecosystem-acceptance` | `feature/tropos-phase5.4-driver-experience` | `15e89c5` | 2026-12-03 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #11 | `feature/tropos-phase6-pilot-transition` | `feature/tropos-phase5.5-ecosystem-acceptance` | `f627591` | 2026-12-03 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #12 | `feature/tropos-phase6.1-integrity` | `feature/tropos-phase6-pilot-transition` | `1366353` | 2026-12-03 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #13 | `feature/tropos-phase6.2-intelligence` | `feature/tropos-phase6.1-integrity` | `0a34f32` | 2026-12-03 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #14 | `feature/tropos-phase6.3-handover` | `feature/tropos-phase6.2-intelligence` | `79629ad` | 2026-12-05 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #15 | `feature/tropos-phase6.4-release-hardening` | `feature/tropos-phase6.3-handover` | `adc7d21` | 2026-12-05 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #16 | `feature/tropos-phase6.5-pilot-safety` | `feature/tropos-phase6.4-release-hardening` | `faaeb99` | 2026-12-05 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #17 | `feature/tropos-phase6.6-quality-ux` | `feature/tropos-phase6.5-pilot-safety` | `635f386` | 2026-12-06 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #18 | `feature/tropos-phase6.7-public-data` | `feature/tropos-phase6.6-quality-ux` | `6c85ae9` | 2026-12-06 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #19 | `feature/tropos-c2.2-core-remediation` | `feature/tropos-phase6.7-public-data` | `137d762` | 2026-12-06 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #20 | `feature/tropos-c3-driver` | `feature/tropos-c2.2-core-remediation` | `f49beb5` | 2026-12-06 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #21 | `feature/tropos-c4-transition-assurance` | `feature/tropos-c3-driver` | `472ee2b` | 2026-12-07 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #22 | `feature/tropos-c5-ecosystem` | `feature/tropos-c4-transition-assurance` | `7678b33` | 2026-12-07 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #23 | `feature/tropos-c6-correctness` | `feature/tropos-c5-ecosystem` | `ff438bf` | 2026-12-07 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #24 | `feature/tropos-c7-pilot-assurance` | `feature/tropos-c6-correctness` | `89e7b3f` | 2026-12-07 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #25 | `feature/tropos-c8-release-staging` | `feature/tropos-c7-pilot-assurance` | `71a0f07` | 2026-12-09 | yes (ancestor) | Close as superseded after the merge and verification, comment linking the consolidation commit; keep the branch |
| #26 | `release/1.0` | `main` | `4c7c0f3` | 2026-12-17 | yes (ancestor) | Merge by the approved method (docs/96 §3); then keep the branch, protected |

## 2. Branches without an open PR

| Branch | Head | Contained in release/1.0 | Proposed action |
|---|---|---|---|
| `handoff/tropos-replit-qa-consolidated` | `4144e5e` (2026-12-06) | yes | Keep (record of the Replit QA hand-off); protect from deletion |
| `tropos-operations-handoff` | `ff605d5` (2026-11-29) | yes | Keep (original Operations hand-off); protect from deletion |
| `main` | `e4e9e09` (2026-09-20) | yes (0 commits ahead of the release) | Becomes the protected trunk after the approved merge |

## 3. Retention

- **Branches:** keep every branch listed above, protected from deletion by a ruleset. They are the original development
  history and the evidence the release manifests cite. Deletion, if ever wanted, is a separate owner decision after the
  repository's archival policy exists.
- **PRs:** closing does not delete their discussion or commits. Close only with a comment naming the consolidation
  commit, the source SHA and this register.
- **Re-verify before closing:** run this register's check again against the final merged `main`:
  `git merge-base --is-ancestor <head> main` for every head.
