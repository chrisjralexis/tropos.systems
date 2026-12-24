# Release governance and procedure (authoritative, C.9V VG-05)

**This is the one current release procedure.** It supersedes every earlier merge or release sequence, which is kept
only as historical evidence:
- docs/18;
- docs/66 §6;
- docs/79 §3, §10, §12 and §14;
- docs/qa/c9.4-repository-governance.md §3;
- docs/qa/c9r-release-acceptance.md §12.

Versions and compatibility: [docs/97](97-versioning-and-release-policy.md). Field and Edge plan:
[docs/98](98-field-edge-contracts-and-plan.md).

**Development-stage governance (owner decisions, 17–18 Dec 2026):** single owner @chrisjralexis on GitHub Pro, enforced rulesets with 0 required approvals and the required checks (eight since the CI split, `release/required-checks.json`); the repository was private then and is public since 21 December 2026 (OA-03); the milestone table and the compensating procedures are in the approval package §2–§3. **Preparing this procedure authorises nothing.** Every owner step (marked **OWNER**) needs REAP's explicit, separate
approval for that exact action. The detailed approval package with commands is
[docs/qa/c9v-owner-approval-package.md](qa/c9v-owner-approval-package.md).

## 1. Release verification (every release)

A commit is releasable only when all of the following hold:
1. Every job in `release/required-checks.json` succeeded in the newest run, latest attempt, of `.github/workflows/ci.yml`
   **for that exact commit**. There are eight jobs, including the malware scanner rehearsal. `scripts/release-checks.mjs`
   enforces this.
2. `scripts/check-versions.mjs --tag v<version>` passes: tag equals version, manifest and changelog are current.
3. The required-check inventory is not weaker than on protected `main`. The publication gate also enforces the union of
   both copies.
4. The image is built once from that commit, scanned, tested and recorded (`release-record.json`), then promoted by
   digest. It is never rebuilt under the same version.

## 2. Consolidation method: recommendation

Two methods were rehearsed locally with `scripts/consolidation-rehearsal.sh`; results are in
[docs/qa/c9v-release-governance-report.md](qa/c9v-release-governance-report.md) §5. Both produce a tree identical to
`release/1.0`.

| Consideration | Squash merge (one commit on `main`) | Merge commit (`--no-ff`) |
|---|---|---|
| Resulting source | Identical tree | Identical tree |
| History on `main` | One commit naming the source SHA and tree hash; development history stays on `release/1.0` and the phase branches | All 333+ commits reachable from `main`; `--first-parent` still shows one consolidation point |
| Auditability | Complete **only while `release/1.0` is retained and protected** (the commit names it) | Complete from `main` alone; `git blame` and bisect work across phases |
| Authorship | Squash author is whoever merges; original authorship stays on the source commits | Original commits keep their authors and trailers |
| Historical attribution trailers (C.9.4 inventory) | Not carried onto `main` | Carried onto `main` (already public on the branches either way) |
| First signed commit | Possible: the squash commit can be signed | The merge commit can be signed; older commits stay unsigned |
| CI | One fresh run on the squash SHA | One fresh run on the merge SHA |

**Owner decision (17 Dec 2026): squash merge.** Recommendation was: squash merge, as proposed in this programme and by C.9.4 (decision OA-41). Conditions:
- the commit message names the source SHA and source tree hash;
- `release/1.0` and every phase branch are **retained and protected**, never deleted.

**The merge commit is a sound alternative** when REAP wants `main` to be self-contained for audit, because it needs no
dependency on keeping the branch. Neither method rewrites existing commits, and neither misrepresents authorship.

## 3. Owner approval sequence (consolidation and first release candidate)

Steps 1–6 come **before** any merge. Each step is separately approved, and none is executed because it appears in this
list.

1. **OWNER — visibility and access** (VG-03): decide private or public. Removing collaborators, and recovery access,
   are covered in docs/qa/c9v-repository-protection.md.
2. **OWNER — CODEOWNERS:** name the code owners and an independent reviewer. The proposal is in the protection package.
3. **OWNER — branch and tag protection** for `main`:
   - required PR;
   - 1 approval and code-owner review;
   - dismiss stale approvals;
   - the eight required checks (`release/required-checks.json`);
   - no force-push or deletion;
   - no bypass.

   Also protect the `release/*` branches and the `v*` tag pattern.
4. **OWNER — review the exact release candidate:** PR #26 at a named SHA with its CI run.
5. **Designated reviewer approval** on PR #26.
6. **OWNER — explicit merge authorisation** naming the SHA and the method (§2).
7. Merge PR #26 by the approved method.
8. Verify that `main`'s tree equals the approved source tree (`git rev-parse main^{tree}`).
9. All seven required checks pass on the **resulting `main` SHA**.
10. **OWNER — approve the annotated tag** `v1.0.0-rc.1` on that SHA.
11. Create the tag (immutable from then on).
12. **OWNER — approve private artifact publication:** activate the publish workflow (OA-24); the GHCR package is private.
13. **OWNER — close superseded PRs #1–#25** only after their inclusion is verified (docs/qa/c9v-branch-inventory.md)
    and approval is given. Branches are kept.

### Later release candidates (from rc.2)

1. One small pull request sets the version, the contract version, the manifest, the CHANGELOG heading and
   `release/notes/v<version>.md`. The eight checks pass on it, and it is merged like any other.
2. The eight checks pass on the resulting `main` commit.
3. **OWNER — approve the annotated tag**, naming that commit.
4. Create the tag. It is immutable from then on.
5. **OWNER — approve publishing an image** (OA-24) and, separately, a deployment.

## 4. Branching model after consolidation (trunk-based)

**`main`** is the integrated baseline:
- protected;
- changes only by reviewed PR, with the required CI;
- no direct pushes, force-pushes or administrative bypass.

`main` is not "what is deployed": deployment records (§7) say that.

**Short-lived branches from `main`**, merged within days and deleted after merge (with approval while history-sensitive):
- `feature/<area>`, for example `feature/field-foundation`, `feature/edge-agent`, `feature/field-edge-integration`;
- `fix/<topic>`.

**`release/x.y`** branches are created only to maintain a supported release line (hotfixes). No other long-running
development branch is created. Concretely, the 329-commit unmerged pattern is not repeated.

## 5. Parallel development (Field and Edge)

- Shared contracts are agreed first, in docs/98:
  - the equipment identity;
  - the delegation model;
  - the telemetry and sync protocols;
  - the RBAC roles.
- The small shared foundation (`feature/field-edge-shared`) merges to `main` before dependent work.
- Migration numbers come from the **allocation register** (docs/98 §1). Applied migrations are never renumbered or
  amended.
- Changes to `packages/shared`, `packages/api-client`, RBAC or the site and equipment model are coordinated: one PR at a
  time, reviewed by both workstreams.
- Feature branches are rebased (or merged from `main`) before review.
- Integration tests run on the combined candidate before the second of two dependent PRs merges.

## 6. Channels and environments

**Channels:** development → alpha → beta → release candidate → stable (hotfix for supported lines).

**Environments:** development → private staging → pilot → production. One immutable digest is promoted through them.
The illustrative sequence is:
- `v1.0.0-rc.1`;
- `v1.0.0-rc.2` (corrections and the work since rc.1, with Field and Edge as alpha; decided 22 Dec 2026, OA-C102-01);
- `v1.0.0-rc.3` (corrections and C.10.3B to C.10.7; decided 23 Dec 2026, OA-C105-02);
- `v1.0.0-rc.4` (corrections, C.10.8 and C.10.8A; decided 23 Dec 2026, OA-C108-01, OA-C108A-02);
- `v1.0.0-rc.5` (corrections of an independent audit, C.10.9 to C.11C; the version is set, the tag waits for the owner, OA-C11A-01);
- `v1.0.0` (after owner and operational acceptance);
- `v1.0.1`;
- `v1.1.0`.

## 7. Deployment record (every environment, every deployment)

Each deployment records the following. The release record supplies most of it; the operator adds the rest.
- ecosystem version and component versions;
- commit and source tree;
- image digest;
- database schema head;
- configuration revision;
- enabled integrations;
- deployment time;
- **approving authority**.

Production rollback follows docs/97 §11: database compatibility first, and operational data is preserved.

## 8. CI

- The eight required jobs stay as they are.
- Field and Edge unit and API tests join the existing jobs.
- A dedicated Field-sync or Edge-integration job is added only when needed, and then joins the inventory.
- Path filters may skip a job's expensive steps, but never the required job itself, and never the shared security,
  compatibility or integration checks.
- Assertions are not weakened to obtain a green run, and unexplained failures are not re-run until they pass
  (CI-C9R-01 is handled in the C.9V report §3).

## 9. Professional report authority (VG-07)

**Consolidating or tagging the source code does not authorise issuing professional engineering reports to real
customers.** The operational gate stays closed until REAP approves all of the following:
- the report approval matrix;
- professional authorisation and competence;
- independence;
- the policies in docs/qa/c9r-owner-policies-draft.md.

The same applies to:
- evidence retention (docs/security/evidence-retention.md);
- customer authorisation;
- manufacturer activation.
