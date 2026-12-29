> **Historical — superseded by [docs/96 release governance and procedure](96-release-governance-and-procedure.md) (C.9V).** Kept as evidence of earlier decisions; do not follow its merge or release steps.

# 66 · Release candidate RC-1 and review checklist (Phase 6 WS1, 3 Dec 2026)

**RC-1 = `15e89c5`**, the head of `feature/tropos-phase5.5-ecosystem-acceptance` (draft PR #10). It is the independently reviewable baseline. Phase 6 work continues on `feature/tropos-phase6-pilot-transition`, which starts from RC-1 and adds to it. Nothing has been merged or retargeted, and `main` is untouched.

## 1 · Verified facts (3 Dec 2026)

| Check | Result |
|---|---|
| Ancestry | `main` (`e4e9e09`) ⊂ #1 ⊂ #2 ⊂ … ⊂ #10 (`15e89c5`): one linear stack, verified with `git merge-base --is-ancestor` |
| Pull requests | #1–#10 open, draft, not merged |
| CI on `15e89c5` | All four jobs green: checks; API on PostgreSQL 16 (with backup drill, production-profile and staging smoke); Docker image and container smoke; browser e2e |
| Local baseline on the Phase 6 branch | Core **366/366** on PostgreSQL 16 with RLS |
| Migrations | 0001–0025, forward-only, each recorded with a checksum in `schema_migrations` (an edited applied migration is refused at start-up) |
| Dependencies | `npm audit`: 0 critical, 0 high, 3 moderate (see §4) |

## 2 · Release strategy (recommended; needs REAP approval)

1. **Senior engineer review of RC-1** using `docs/62-developer-handover.md` and this checklist (§5).
2. Retarget #10 to `main` and merge with a **merge commit**. One linear stack means one merge brings in all ten phases with their history (docs/18 option A). Do not squash: later branches, including Phase 6, would then need rebasing.
3. Tag `v0.5.5-rc1` (or the name REAP prefers) on the merge commit. Build the image `tropos:<sha>` from the tag.
4. Rebase nothing. The Phase 6 branch already contains RC-1 and can be retargeted to `main` after that merge.

## 3 · Database upgrade and recovery

**Before migrating any existing database:**

```
scripts/db-backup.sh                                      # record the backup id with the release
npm run db:preflight -- postgres://…                      # read-only; exit 1 = stop
```

`scripts/upgrade-preflight.mjs` checks the constraints that migration 0021 adds:
- one active session per driver;
- one payment per session;
- one charge debit per session;
- one top-up credit per payment.

It skips a check once the migration is applied, because the constraint then guarantees it.

**Verified on 3 Dec 2026:** a Phase 5.4 database with data, given one driver with two active sessions:
- the preflight reported `FAIL … usr_drv_01×2` and exited 1;
- the migration then failed on `sessions_active_user_uq` and **rolled back completely**: still 20 migrations, no partial columns;
- after the duplicate was resolved, the preflight passed;
- the migration applied 0021–0025;
- the preflight then reported the check as enforced.

**Rollback compatibility of 0021–0025 with Phase 5.4 code (previous image on the new schema):**

| Migration | Effect on older code |
|---|---|
| 0021 | New `state` column defaults to `completed`. `response`/`status_code` become nullable. Older code still writes complete rows. The new unique indexes only reject what older code should not do |
| 0022 | Narrower vehicle RLS. Older API code already filtered personal vehicles |
| 0023 | Adds a read policy only |
| 0024 | New column with default `{}`. Older code ignores it |
| 0025 | New table. Older code ignores it |

**Rollback procedure:** docs/42 §Versions and rollback.
1. Redeploy the previous image.
2. Restore the pre-deploy backup only if the data itself must be reverted (`db-restore.sh` → `db-verify.sh`, into a new database, then switch `DATABASE_URL`).

Never hand-edit a production schema or an applied migration.

## 4 · Dependency review

| Advisory | Package path | Reachable? | Decision |
|---|---|---|---|
| Seven advisories of December 2026 for `node-forge` up to 1.4.6 (high since 28 December 2026), among them GHSA-4f24-j528-49r3 | `expo@57` → `@expo/cli` → `node-forge` | Build-time only: Expo's own signing of development code. Not in any server image, not in the applications | **Corrected:** 1.5.0 in the lock file (28 December 2026). The release was one day old, so it was compared with 1.4.4 first: same publisher, no dependencies, no install scripts, no new access to network, files or processes |
| GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 (moderate, minimatch < 11.0.8) | `expo@57` → `@expo/fingerprint@0.20.17` → `minimatch@10.2.6` | Build-time only: fingerprinting the project's own files with the project's own glob patterns. Never runs in the API or web servers or in the app at run time | **Accepted, monitored.** npm's suggested fix downgrades Expo 57 to 52 (a breaking major change). A forced override to minimatch 11 would violate `@expo/fingerprint`'s declared `^10.2.6`. Revisit with the next Expo 57 patch release |

CI fails on any high or critical advisory (`npm audit --omit=dev --audit-level=high`). That gate is unchanged.

## 5 · Review checklist for the independent reviewer

**Security and data**
- [ ] RLS:
  - every tenant table has a policy;
  - the application connects as a non-superuser (`docs/57` §1; `isolation-matrix`, `security-audit`).
- [ ] Every `db.sys(` (RLS bypass) is justified (`docs/security/privileged-paths.json` and its test).
- [ ] Money:
  - idempotency is claim-first;
  - uniqueness backstops exist;
  - receipts say "sandbox" (`concurrency`, `financial-integrity`).
- [ ] Charging:
  - nothing retries an ambiguous remote start or stop;
  - CSMS has an advisory lock per charger (`csms-multi-instance`).
- [ ] Production guards: start-up refuses simulation, seeding, unverified connectors, a missing upload scanner and a weak session secret (`config.test`, `profile-smoke.mjs`).
- [ ] Secrets: none in the repository (`npm run check:secrets`); fixture emails use `example.invalid`.

**Operability**
- [ ] `docker build` and the container smoke (CI) pass.
- [ ] `backup-drill.mjs` passes on the target provider (not yet: needs REAP's account).
- [ ] The preflight and migration run on a copy of the target database.
- [ ] Health checks:
  - `/healthz` is liveness;
  - `/readyz` covers the schema version and the database;
  - `/v1/meta` gives the build id.

**Honesty of data**
- [ ] Missing values are `null` and render as "—".
- [ ] Every reading carries its source.
- [ ] Synthetic data is labelled and excluded from official reports (Phase 6 WS3).

**Sign-off:** reviewer name, date, findings, decision. Recorded in the PR, not in this file.

## 6 · Phase 6.2 update: all stacked pull requests and the consolidation plan (3 Dec 2026)

**Verified 3 Dec 2026** with `git merge-base --is-ancestor`, after fetching:

```
main e4e9e09 ⊂ #1 380a2c9 ⊂ #2 d8d1a97 ⊂ #3 641fccb ⊂ #4 6ab5aa7 ⊂ #5 2e6df24 ⊂ #6 1f3b458 ⊂ #7 a3169ad
  ⊂ #8 8e847c2 ⊂ #9 e3576ae ⊂ #10 15e89c5 (RC-1) ⊂ #11 f627591 ⊂ #12 1366353 ⊂ #13 (Phase 6.2 head)
```

- All 13 PRs are open and in draft. None is merged. `main` is untouched.
- Each PR targets the branch before it.
- Release protections have not been changed.

| PR | Branch | Phase | Head |
|---|---|---|---|
| #1 | `feature/tropos-ecosystem-foundation` → `main` | Foundation | `380a2c9` |
| #2 | `feature/tropos-ecosystem-beta-readiness` | Phase 2 | `d8d1a97` |
| #3 | `feature/tropos-closed-beta-readiness` | Phase 3 | `641fccb` |
| #4 | `feature/tropos-phase4-production-engineering` | Phase 4 | `6ab5aa7` |
| #5 | `feature/tropos-phase5-pilot-commercial-readiness` | Phase 5 | `2e6df24` |
| #6 | `feature/tropos-phase5.1-product-polish` | Phase 5.1 | `1f3b458` |
| #7 | `feature/tropos-phase5.2-integrity-polish` | Phase 5.2 | `a3169ad` |
| #8 | `feature/tropos-phase5.3-enterprise-experience` | Phase 5.3 | `8e847c2` |
| #9 | `feature/tropos-phase5.4-driver-experience` | Phase 5.4 | `e3576ae` |
| #10 | `feature/tropos-phase5.5-ecosystem-acceptance` | Phase 5.5 (RC-1) | `15e89c5` |
| #11 | `feature/tropos-phase6-pilot-transition` | Phase 6 | `f627591` |
| #12 | `feature/tropos-phase6.1-integrity` | Phase 6.1 | `1366353` |
| #13 | `feature/tropos-phase6.2-intelligence` | Phase 6.2 | the tested commit in `docs/phase6.2-completion-report.md` §12 |

### Consolidation plan (recommended; REAP decides)

**Option A, recommended: one merge of the top of the stack.**
1. An independent review of RC-2, the tested Phase 6.2 commit, using §5 plus the Phase 6.2 items below.
2. Retarget #13 to `main` and merge it with a **merge commit**. That brings in every phase with its history.
3. Close #1–#12 as "included in #13", each with a link.
4. Tag the merge commit (for example `v0.6.2-rc2`) and build `tropos:<sha>` from the tag.

**Option B, if REAP wants phase-by-phase sign-off:**
- merge #1 into `main`, then retarget #2 to `main` and merge it, and so on up to #13;
- always use merge commits and never squash;
- because the stack is linear, each retarget shows exactly one phase's diff.

**Under either option:**
- never squash or rebase (later branches contain the earlier commits);
- run the database preflight (§3) and the backup drill on a copy of the target before migrating;
- migrations 0026–0033 are forward-only and additive. The rollback notes are in each phase's completion report, and the Phase 6.2 notes are below.

**Phase 6.2 migrations and older code (rollback compatibility):**

| Migration | Effect on Phase 6.1 code running against the new schema |
|---|---|
| 0030 | Older publish code writes no manifest, so the **commit-time check refuses the publication**. This is intended: there is no silent publication without a manifest. Roll back the code only together with a publishing freeze |
| 0031 | New nullable observation columns and new tables. Older code ignores them. Row hashes are unchanged for rows without the new fields |
| 0032 | Kind and status checks are widened, and a new table added. Older code ignores them |
| 0033 | New tables. Older code ignores them. Payments are unchanged unless a case is resolved |

**Additional review items for Phase 6.2:**
- [ ] Manifests can be inserted only in the publishing transaction: `transition-release`, as the app role on PostgreSQL.
- [ ] Method decisions are append-only and need two people: `transition-governance`.
- [ ] A reconciliation resolution requires provider evidence and a second person, is applied once, and the history is append-only: `recon-cases`.
- [ ] Every export is jurisdiction-scoped and audited: `transition-reports`.
- [ ] Every new `db.sys(` is in the inventory (`recon-cases.ts` 8, `transition.ts` 11).

**Dependency review, re-checked 3 Dec 2026:** unchanged from §4.
- `expo@57.0.34` is the latest SDK 57 release, and `@expo/fingerprint` latest still requires `minimatch ^10.2.6`, so no compatible fix exists.
- The 3 moderate advisories stay accepted as build-time only. There are no high or critical advisories.

## 7 · Phase 6.3 update (3 Dec 2026)

**New pull request:** #14, `feature/tropos-phase6.3-handover` → `feature/tropos-phase6.2-intelligence`. It is stacked on #13 and in draft; nothing is merged.

**Effect on the consolidation plan:** option A becomes "retarget #14 to `main` and merge it". The tested commit is named in `docs/phase6.3-completion-report.md` §9.

**Migration 0034:** comments only. Older code is unaffected, and rollback needs no action.

**Review aid:** the developer handbook (`docs/handbook`) gives the reviewer an index, diagrams and generated references. The security reviewer checklist is in `docs/handbook/06-security.md` §6.6.

## 8 · Phase 6.4 update (5 Dec 2026)

**New pull request:** #15, `feature/tropos-phase6.4-release-hardening` → `feature/tropos-phase6.3-handover`. Stacked on #14, draft; nothing is merged. Option A of the consolidation plan becomes "retarget #15 to `main` and merge it".

**Migrations:** none added. `tenants.timezone` and `territories.timezone` already existed.

**Behaviour changes a reviewer should check:**
1. Webhook `payment.captured` for a failed or declined payment: `needs_review` instead of `already_applied` (nothing is credited either way).
2. Reconciliation endpoints require `payments.reconcile` (charge operators keep it through their role).
3. Receipt numbering uses the organisation's local year.
4. Transition basis `annual_other`.
5. Operations pauses refunds, charger commands, tariff publishing and support replies while data is stale.

**Dependencies:** `minimatch` updated to 11.0.10 under `glob` (compatible). Three moderate advisories remain via `@expo/fingerprint` → `minimatch` 10.x, a build-time tool; the only fix npm offers is a downgrade of Expo to 52, which is not taken.

**Public repository:** see `SECURITY.md`, `docs/security/history-scan.md` and decision D-11.

## 9 · Phase 6.5: recommended consolidation and staging plan (REAP approval needed for every step)

**PR sequence.**
- #1 → #16 form one linear stack: each PR's base is the previous PR's branch, and #1's base is `main`.
- #16 (`feature/tropos-phase6.5-pilot-safety`) holds every change; it is 141 commits ahead of `main`.
- No PR has diverged from its base, so there are **no merge conflicts** inside the stack.

| Step | Action | Who | Gate |
|---|---|---|---|
| 1 | Owner settings: branch protection or ruleset on `main` (PRs, the four CI checks and one review required; no force-push or deletion); secret scanning and push protection; Dependabot alerts; private vulnerability reporting | REAP (owner) | Checklist in docs/security/history-scan.md |
| 2 | Independent code review of the stack, starting from the security checklist (handbook §6.6) and docs/phase6.5-completion-report.md | External reviewer | Review findings resolved or accepted |
| 3 | Consolidate: option A, retarget #16 to `main` and merge it once (squash or merge commit, per REAP's history preference); close #1–#15 as superseded, keeping their branches | REAP | CI green on the merge commit |
| 4 | Tag `v0.6.5-rc.1` on the merge commit; release notes from the completion reports | Eng | Tag signed if REAP uses signing |
| 5 | Staging environment (docs/67): managed PostgreSQL 16, object storage, IdP tenant with MFA, secrets in a secret manager, TLS, alerts | REAP, Eng | `cli.mjs verify` passes; staging smoke passes |
| 6 | Migrations on staging: run `npm run db:preflight` against a copy, then migrate 0001–0035 | Eng | Preflight "safe to migrate" |
| 7 | Backup and restore drill **on the provider** (database and documents) | Eng | `backup-drill.mjs` passes on the provider |
| 8 | Rollback rehearsal: deploy the previous image over the new schema (migrations are additive; 0035 rollback of the application is safe) | Eng | Previous image starts and serves |
| 9 | Security assessment: external penetration test of staging | External | Findings triaged |
| 10 | External integration validation, one at a time, each with an authorised plan (docs/06): Huawei read-only (Energy pilot) first | REAP, Eng | docs/74 §3 "Live integration validation" |
| 11 | Pilot acceptance (docs/74) | REAP, client | Every checklist row has its evidence |

**Database compatibility:**
- migrations 0001–0035 are forward-only;
- 0035 is additive (nullable actor plus a check constraint);
- application rollback over 0035 is safe;
- migration rollback is not supported once system-attributed rows exist; restore from backup instead.

**Not done here:** no merge, no tag, no environment, no purchase, no account registration.

## 10 · Phase 6.6 and 6.7 update (6 Dec 2026)

**Stack:**
- #17 (`feature/tropos-phase6.6-quality-ux`) is stacked on #16.
- The Phase 6.7 draft PR (`feature/tropos-phase6.7-public-data`) is stacked on #17.
- Phase 6.6 is merged into 6.7 with an ordinary merge commit.
- Nothing is merged to `main`.

**Migrations:**
- 0036 (payment under review) is additive;
- 0037–0041 (public data) are additive;
- application rollback over all three is safe.

**Public data in staging or production:** load snapshots with `npm run public-data:ingest -- <bundle> --expect-sha256 <hex>` (docs/public-data/README.md). Never commit the raw bundle unless `npm run check` accepts it.

The step plan in §9 applies unchanged, with the migration range extended to 0041.
