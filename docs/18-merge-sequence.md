> **Historical — superseded by [docs/96 release governance and procedure](96-release-governance-and-procedure.md) (C.9V).** Kept as evidence of earlier decisions; do not follow its merge or release steps.

> **Historical (Phase 2).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [the consolidation plan (docs/66 §6)](66-release-candidate.md) in the [developer handbook](handbook/README.md).

# 18 · Branches and merge sequence (updated Phase 5.5, 3 Dec 2026)

**Nothing has been merged.** No branch is merged without REAP's explicit approval, and `main` has never been pushed to.

## The stack

All ten pull requests are drafts. They form **one linear stack**: each branch contains every commit of the branch below it. This was verified with `git merge-base --is-ancestor` on 3 Dec 2026. `main` is an ancestor of #1.

| Order | PR | Branch | Base | Head at time of writing | Migrations added |
|---|---|---|---|---|---|
| 1 | #1 | `feature/tropos-ecosystem-foundation` | `main` | `380a2c9` | 0001–0005 |
| 2 | #2 | `feature/tropos-ecosystem-beta-readiness` | #1 | `d8d1a97` | 0006 |
| 3 | #3 | `feature/tropos-closed-beta-readiness` | #2 | `641fccb` | 0007–0008 |
| 4 | #4 | `feature/tropos-phase4-production-engineering` | #3 | `6ab5aa7` | 0009–0015 |
| 5 | #5 | `feature/tropos-phase5-pilot-commercial-readiness` | #4 | `2e6df24` | 0016–0018 |
| 6 | #6 | `feature/tropos-phase5.1-product-polish` | #5 | `1f3b458` | — |
| 7 | #7 | `feature/tropos-phase5.2-integrity-polish` | #6 | `a3169ad` | 0019 |
| 8 | #8 | `feature/tropos-phase5.3-enterprise-experience` | #7 | `8e847c2` | — |
| 9 | #9 | `feature/tropos-phase5.4-driver-experience` | #8 | `e3576ae` | 0020 |
| 10 | #10 | `feature/tropos-phase5.5-ecosystem-acceptance` | #9 | see PR #10 | 0021–0025 |

Migrations are additive and numbered. Applied migrations are never edited. Phase 5.5 tested the upgrade from the Phase 5.4 schema with data (docs/phase5.5-progress.md §8).

## Option A (recommended): one reviewed merge of the top of the stack

Because the stack is linear, merging #10 into `main` brings in exactly the history of #1–#10.

1. Owner review, using the completion reports (`docs/phase5*-completion-report.md`) and the handover index (`docs/62-developer-handover.md`).
2. Retarget **PR #10** to `main`. Its diff then shows all ten phases.
3. Confirm the four CI jobs are green against `main`:
   - checks;
   - API tests on PostgreSQL;
   - Docker container smoke;
   - browser e2e.
4. Merge #10 with a **merge commit**, not a squash, so that each phase's commits and messages remain traceable.
5. Close #1–#9 as "merged via #10". GitHub normally marks them merged automatically, because their head commits are now in `main`.
6. Tag the result, for example `phase5.5-internal-acceptance-2026-12`.

## Option B: phase by phase

Use this if REAP wants a separate approval for each phase.

1. Merge #1 into `main` with a merge commit.
2. Retarget #2 to `main`. No rebase is needed after a merge commit, because the history is shared.
3. Wait for CI to pass, then review and merge.
4. Repeat for #3 to #10.

If any PR is **squashed** instead, the next branch must be rebased onto the new `main` before it can merge cleanly. A force-with-lease push is acceptable then, because the branch would contain only already-reviewed history plus its own phase. This is why merge commits are recommended.

## Before any merge to a shared or production database

- **Take a backup** (`scripts/db-backup.sh`). Rehearse the restore (`scripts/backup-drill.mjs`).
- **Migration 0021** adds unique indexes. Run the four duplicate checks in docs/phase5.5-progress.md §8 first. Any rows they return need a finance or support decision before upgrading. The migration fails safely (rolls back) if duplicates exist.
- **Migration 0007** adds triggers that block deletes on financial and audit tables. Maintenance scripts that must delete such rows set `tropos.allow_record_deletion=on` deliberately.
- **Configuration:** staging and production refuse to start without:
  - `AUTH_MODE=oidc`;
  - `SESSION_SECRET`;
  - `RATE_LIMIT_STORE=postgres`;
  - `DATABASE_URL`;
  - `UPLOAD_SCANNER=clamav` (production).

  Production also refuses simulation and auto-seeding. See `docs/57-reference.md` §4 and `deploy/energy-production.env.example`.
- **Bootstrap the first administrator:** `npm run db:bootstrap-admin -w @tropos/core-api -- <email>`.
- **Operations:** the original design prototype lives under `/prototype/`, which is hidden in staging and production.
