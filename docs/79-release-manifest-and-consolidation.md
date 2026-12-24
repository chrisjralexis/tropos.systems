# Release manifest and consolidation plan (C.8.1, updated C.9.0.12)

> **Historical — superseded by [docs/96 release governance and procedure](96-release-governance-and-procedure.md) (C.9V).** Kept as evidence of earlier decisions; do not follow its merge or release steps. Sections §3, §10, §12 and §14 contain the earlier merge sequences; the manifest tables (§2, §16) remain accurate for their dates.

Status: **plan**. Nothing here has been merged, tagged or protected. Each step that changes `main`, tags, repository settings or visibility needs the owner's explicit approval (owner actions OA-01 to OA-08 in the [owner action register](qa/owner-action-register.md)).

## 1. Branch and pull-request inventory

All Tropos work lives in **25 stacked draft pull requests**. Each targets the previous phase's branch, so `main` still holds only the pre-Tropos baseline.

| PR | Branch | Base | Phase |
|---|---|---|---|
| #1 | `feature/tropos-ecosystem-foundation` | `main` | Foundation |
| #2–#10 | `feature/tropos-ecosystem-beta-readiness` … `feature/tropos-phase5.5-ecosystem-acceptance` | previous | Phases 2–5.5 |
| #11–#18 | `feature/tropos-phase6-pilot-transition` … `feature/tropos-phase6.7-public-data` | previous | Phases 6–6.7 |
| #19–#24 | `feature/tropos-c2.2-core-remediation` … `feature/tropos-c7-pilot-assurance` | previous | C.2.2–C.7 |
| #25 | `feature/tropos-c8-release-staging` | #24 | C.8 |
| #26 | `release/1.0` | **`main`** | C.9.0: the consolidation PR (draft) |

**C.9.0 step 2 is done:** `release/1.0` was created from the C.8 head (`71a0f07`) and carries the C.9.0 commits. Draft PR #26 targets `main`, so it shows the whole ecosystem as one reviewable diff (over 230 commits). It is **not merged**: merging needs the owner's approval (OA-01). Every phase branch is an ancestor of the next one; nothing was rebased or force-pushed.

## 2. Release-candidate manifest (RC `1.0.0-rc.1`)

| Component | Version source | Value at C.8 |
|---|---|---|
| Source | git commit | head of `release/1.0` (the final SHA is in the [C.9.0 report](qa/phase-c9-report.md)) |
| Platform and Core API | root and `services/core-api/package.json`; `/v1/meta` `version` | **1.0.0-rc.1** (set in C.9.0; the git tag `v1.0.0-rc.1` waits for OA-07) |
| Database schema | `database/migrations` | 0001–0052, append-only (C.9.0 added none); checksums recorded by the migration runner. Generated reference: `docs/handbook/reference/schema.md` |
| Container image | `deploy/Dockerfile`, built by CI with `GIT_SHA` | `tropos:<12-char SHA>` (`/readyz` reports the build) |
| Web apps | Operations, Energy, Transition (inside the same image) | same SHA |
| Driver | Expo app (`apps/driver`) | built separately with EAS; not part of the server release |
| OpenAPI | `docs/api/openapi.yaml` | 272 operations (C.9.0 added the AI budget removal and usage resolution); contract test enforces coverage; generated reference `docs/handbook/reference/api.md` |
| Commit manifest | `git log --oneline origin/main..release/1.0` | every phase commit; the PR #26 commit list is the readable form |
| SBOM | `npm sbom --omit dev --sbom-format cyclonedx` (run in CI) | CycloneDX 1.5, 535 production components at C.9.0 |
| Licences | `docs/sbom/licences.md`, checked in CI (`license-inventory.mjs --check`) | 0 flagged for review |
| Corporate website | `apps/website` (static, separate from the image) | online on `tropos.systems` since 24 December 2026; every other build is `noindex` |

### Migration checksum continuity

- Migrations are append-only. Applied files are never edited; the runner stores each file's checksum and refuses to start if an applied file has changed.
- C.8 adds 0051 (outbox delivery lease) and 0052 (AI gateway). Both are additive: new columns, new constraints, new tables.
- 0051 replaces the outbox state and secret checks with wider ones. A row valid before is still valid after.
- **Upgrade rehearsal (C.7 → C.8):** apply 0001–0050, seed, then apply 0051–0052 on the same database. The core suite does this on every run (PGlite and PostgreSQL). It is also listed as a staging acceptance test in [80 §10](80-dokploy-staging-package.md#10-staging-acceptance-tests).

## 3. Consolidation and merge strategy (recommended)

1. **Freeze.** No new phase branch is stacked on #25 until consolidation is decided.
2. **Single release branch.** Create `release/1.0` from the C.8 head (the head contains every phase).
3. **One reviewed merge into `main`.** Merge `release/1.0` into `main` with a merge commit, not a squash. This keeps each phase's history and its commit trailers.
4. **Close the stacked PRs as superseded.** Only after the merge, and only with owner approval. Each closing comment points to the merge commit; the branches are kept, not deleted.
5. **Tag** `v1.0.0-rc.1` on the merge commit (signed annotated tag), then `v1.0.0` after staging acceptance.

Alternative (not recommended): merging each PR in sequence. It means 25 merges and repeated CI runs, and produces the same final tree.

## 4. Versioning and immutable tags

- **Semantic versioning** for the platform: MAJOR for breaking API or schema changes that need coordinated client updates, MINOR for additive features, PATCH for fixes.
- The API path version (`/v1`) changes only on a breaking API change.
- **Tags are immutable.** Protect `v*` tags with a tag ruleset: no deletion, no force-update.
- **Images** are tagged with the git SHA (immutable) and the release tag. Deployments always reference the SHA tag or the image digest, never `latest`.

## 5. Required checks and branch protection (proposed settings)

The integration could not read the current protection (HTTP 403). The owner applies these settings:

| Setting | Value |
|---|---|
| Protected branches | `main`, `release/*` |
| Required status checks | all six CI jobs: `checks`, `api-postgres`, `container`, `docker-transition`, `e2e`, `cross-browser` (`.github/workflows/ci.yml`) |
| Reviews | 1 approving review; dismiss stale approvals |
| History | Linear history off (merge commits allowed); force-push and deletion blocked |
| Signed commits | Recommended for release tags |
| Deployments | GitHub Environments `staging` and `production`, each with required reviewers; production never deploys automatically |

## 6. Rollback

| Layer | Method |
|---|---|
| Code and image | Redeploy the previous image SHA ([80 §8](80-dokploy-staging-package.md#8-backup-restore-and-rollback)). |
| Database | Migrations are forward-only. The default is roll-forward with a fix migration. If a migration damaged data, restore the pre-deploy backup taken by the deploy procedure. |
| Feature switches | AI (`AI_PROVIDER`, the emergency switch), cross-product reporting, Transition and connectors can each be turned off without a deploy. |

0051 and 0052 are backward-compatible for the previous image: the old code ignores the new columns and tables. **C.9.1 rehearsal (RB-01):** this was confirmed by running the C.8 image against the 0052 schema, but its `/readyz` reported 503 (exact schema match), so a health-routed proxy would keep it out of service. Images from C.9.1 onwards report `ready` with `schemaAhead: true`; for an older image, use the backup-restore path ([42](42-deployment.md)). A C.8 → C.7 image rollback works without a database restore. One exception: a C.7 worker would not recover messages left in the new `sending` or `unknown` states. An administrator reviews those in the console.

## 7. Licensing and IP review

| Item | Finding | Action |
|---|---|---|
| Repository licence | **None** (no `LICENSE` file; GitHub reports no licence). Default copyright applies, but a public repository without a licence invites confusion. | OA-04: the owner chooses a proprietary notice or a licence |
| Third-party dependencies | SBOM and licence inventory exist (`docs/sbom/`); public-data sources have licence guards (C.4.4, 6.7.3) | Re-run the SBOM at tagging |
| Brand and names | "Tropos" and product names are not registered trade marks as far as the repository shows | OA-05: trade-mark search and registration decision |
| Contributions | Commits are by the owner and AI-assisted sessions (trailers record this) | Contributor agreement before any external contributor |
| Confidential material | The business case and real data are excluded by policy; the secret scanner runs in `npm run check` | Keep |

## 8. Public repository: implications and governance

The repository is **public**. Consequences:

- **Code, architecture and security design are visible.** This includes the disclosure rules, the RLS design and the outbox fencing. That is acceptable for defensive designs, but it lowers the cost of targeted attacks.
- **Issues and PR text are public**, as is everything in commit history. History is never rewritten, so anything committed in the past stays visible.
- **Forks are possible.** Without a licence, nobody may legally reuse the code, but the code can still be copied.

Recommendations (owner decision OA-03; **visibility is not changed by this phase**):

1. **Make the repository private** before commercial pilots. Alternatively, keep a public mirror of selected packages only.
2. Enable secret scanning, push protection and Dependabot alerts, plus private vulnerability reporting (`SECURITY.md`).
3. Keep pilot configuration, customer names and commercial terms outside the repository (a private operations repository or the secret store).
4. Add CODEOWNERS (OA-25). Proposed file, to be created only when the owner names the reviewers:

```
# .github/CODEOWNERS (proposal; replace @owner-team with named reviewers)
/database/migrations/                         @owner-team
/deploy/                                      @owner-team
/.github/workflows/                           @owner-team
/services/core-api/src/services/disclosure.ts @owner-team
/services/core-api/src/services/intelligence.ts @owner-team
/services/core-api/src/services/ai-*.ts       @owner-team
/services/core-api/src/http/                  @owner-team
/docs/security/                               @owner-team
```

## 9. Immutable image publication (C.9.0.12, inactive)

`deploy/publish-image-workflow.example.yml` is a complete GitHub Actions workflow kept **outside** `.github/workflows/`, so it cannot run. Nothing has been published to GHCR. The owner activates it (OA-24) by:
- pinning the two actions marked `<PIN>` to reviewed commit SHAs;
- creating the `release` environment with required reviewers;
- moving the file into `.github/workflows/`.

| Property | How the workflow provides it |
|---|---|
| Trigger | Manual dispatch only, with an existing annotated release tag (`v1.0.0-rc.1` …) whose commit is on `main` or `release/1.0`; runs in the `release` environment (required reviewers = manual approval) |
| Immutable tags | `ghcr.io/<owner>/tropos:<full SHA>` plus the release tag; the digest is recorded in the run summary; never `latest` |
| Vulnerability scan | Trivy on the built image before push. **C.9.1:** every HIGH or CRITICAL finding blocks the push, fixable or not, unless REAP has approved a time-limited exception in `deploy/trivyignore.yaml` (§10) |
| SBOM | `npm sbom` CycloneDX attached as an artifact |
| Provenance | `actions/attest-build-provenance` on the pushed digest |
| Rollback | Redeploy the previous digest recorded in the earlier run (no rebuild) |
| Least privilege | `contents: read`, `packages: write`, `id-token: write`, `attestations: write` only in that job |

## 10. C.9.1 release assurance and the exact merge and release sequence

### What changed in the (still inactive) workflow
* **Pinned:**
  * every action by commit SHA (checkout v7.0.1, upload-artifact v7.0.2, attest-build-provenance v4.2.2);
  * the scanner by image digest (Trivy 0.76.2).
* **The verify job runs before anything is built.** It checks that:
  * the tag matches `v<semver>`, is **annotated**, and its commit is on `main` or `release/1.0`;
  * if REAP adopts signed tags, the signature is valid;
  * the six required CI jobs (§5) **completed successfully for that exact commit** (`scripts/release-checks.mjs`, unit tested).
* **The publish job:**
  * runs in the `release` environment, which needs reviewers;
  * defaults to `dry_run=true`;
  * never overwrites an existing tag;
  * runs `scripts/release-dry-run.sh`, which:
    * builds the image;
    * asserts the build SHA, the OS-patch marker and the non-root user;
    * runs Trivy (**all** HIGH and CRITICAL findings block, with exceptions only via approved `deploy/trivyignore.yaml`);
    * produces the **image SBOM** (CycloneDX from the image: the source of truth for shipped software) and the lockfile SBOM;
    * writes `release-out/release-record.json`;
  * then pushes, records the digest, attests provenance and uploads the evidence.
* **Staging runs only a digest:** `TROPOS_IMAGE` must be `…@sha256:…`, enforced by `scripts/check-deploy.mjs`. The local-build path is the separate `compose.staging.local.yml` override, and a rehearsal can never pass as staging.

### Dry-run evidence (independent, nothing published)
* **Local dry run** (clean worktree of `94223bd`): the build and SBOMs succeeded, and the scan **blocked** with 25 HIGH/CRITICAL findings. The sandbox cannot reach Debian security, so OS patches could not be applied. The dry run now **refuses** an image whose `/etc/tropos-os-patch` is not `applied`.
* **CI** (run 48291625224, `6b6d5d2`, OS patches applied): **9** HIGH/CRITICAL findings remain, all Debian OS packages with no fixed version, and **0** in application dependencies. A real dry run will therefore **block** until REAP decides OA-32 ([proposal](security/c9.1-vulnerability-exception-proposal.md)). That is the intended behaviour: nothing is waived silently.

### Exact sequence (each step needs REAP's explicit approval; none has been taken)
1. REAP reviews PR #26 at a named commit, and CI is green on that commit for all six jobs.
2. **OA-32:** decide on the vulnerability exceptions or the base-image change. If exceptions are approved, they are committed to `deploy/trivyignore.yaml` and CI is re-run.
3. **OA-01:** merge PR #26 into `main` at that commit, using a merge commit (not a squash) so the history is kept.
4. **OA-06 and OA-25:** apply branch protection and CODEOWNERS to `main`.
5. **OA-07:** create the **annotated** tag `v1.0.0-rc.1` on the merge commit (signed, if adopted).
6. **OA-24:** move the workflow into `.github/workflows/`, create the `release` environment with reviewers, and run it with `dry_run=true` on the tag. Review the scan, the SBOM and the record.
7. Run it again with `dry_run=false`. The digest is recorded and the GHCR package stays **private**.
8. **OA-02:** close the superseded PRs #1–#25. Their branches are kept.
9. Staging (Gate C) deploys only that digest ([93](93-infrastructure-schedule-and-budget.md) §6).


> **Superseded by §12 (C.9.2).** The sequence above is kept for the record. Its step 2 no longer applies: the runtime image was rebuilt on a distroless base (option B), and no exception is proposed. Its steps 3–4 are reordered, so that protection is in place **before** the merge.

## 11. C.9.2 promotion model, retention and recovery

**Promotion, not rebuild.** The workflow (still `deploy/publish-image-workflow.example.yml`, inactive) has three jobs:

1. **verify** checks:
   * the annotated tag and its commit;
   * the required CI checks for that exact commit, using `scripts/release-checks.mjs`: workflow id and path, this repository rather than a fork, the newest run and attempt, and every required job present once with `success`.
2. **candidate** builds the image **once**, then:
   * verifies it (`scripts/verify-image.mjs`), scans it, and checks that the SBOM is accurate;
   * smoke-tests and rehearses it;
   * saves it with `docker save`, recording the image ID and the archive's SHA-256.
3. **publish** runs in the `release` environment, after approval. It:
   * loads the archive and refuses if the image ID or hash differs;
   * re-resolves the tag;
   * re-checks the exceptions (`scripts/check-exceptions.mjs`);
   * treats any registry error other than `manifest unknown` as a refusal;
   * pushes the image, pulls it back by digest, compares the image ID and attests provenance.

**One concurrency group** serialises all publications, and none is cancelled. Detail and evidence: [c9.2 release evidence](qa/c9.2-runtime-image-and-release-evidence.md).

**Retention.**

| Item | Where | How long |
|---|---|---|
| Workflow evidence: scan, SBOMs, verification, smoke, record, uploaded `if: always()` | Actions artefact | 90 days |
| Release record, both SBOMs, scan summary | Attached by REAP to the GitHub Release (a manual step in the sequence) | Life of the release |
| Image | GHCR, private, by digest | Never deleted while any environment may roll back to it; at least the current and previous two releases |
| Provenance attestation | GitHub attestations | With the image |

**Recovery from a failed or partial publication.**

| Failure | State | Recovery |
|---|---|---|
| verify or candidate fails | Nothing pushed | Fix the cause on a new commit and tag; tags are never moved |
| The push succeeds but the pull-back or attestation fails | A digest exists without an attestation | Do **not** deploy it. Re-run only `publish`: it finds the tag present and refuses to overwrite. REAP then either attests that digest by hand, from the same run's evidence, or deletes the package version and re-runs. Record the decision |
| The registry is unavailable | Refused (fails closed) | Re-run later; the candidate archive is still within its retention |
| An exception expires between candidate and publish | `publish` refuses | Renew the exception with REAP approval, or rebuild on a patched base |
| A wrong image is published | Digest exists | Never re-tag. Publish a new patch version; staging pins digests, so nothing moves on its own |

## 12. Exact merge and release sequence (C.9.2; supersedes §10)

Each step needs REAP's explicit approval. **None has been taken.**

1. REAP names the commit on PR #26 to release. CI must be green for that exact commit on all six jobs (`node scripts/release-checks.mjs select …` then `verify …`).
2. **OA-25:** approve CODEOWNERS with named reviewers, and commit it to `release/1.0`. CI must be re-run and green.
3. **OA-06:** apply branch protection to `main`:
   * the six required checks (§5);
   * at least one CODEOWNERS approval;
   * dismissal of stale approvals;
   * no force-push;
   * linear history **off**, so the merge commit is allowed.
4. **Review:** a named reviewer approves PR #26 at that commit. Protection now enforces the checks and the review.
5. **OA-01:** merge PR #26 into `main` with a merge commit. The merge commit's own CI must be green (`release-checks` against the merge SHA).
6. **OA-07:** create the annotated tag `v1.0.0-rc.1` on the merge commit (signed, if adopted).
7. **OA-24:** move the workflow into `.github/workflows/` and create the `release` environment with reviewers. Run the workflow with `dry_run=true`, then review the scan, SBOMs and record.
   * Before this run, refresh `RUNTIME_IMAGE` to a distroless digest that contains glibc `2.41-12+deb13u6` (see the [vulnerability register](qa/c9.2-runtime-image-and-release-evidence.md#2-vulnerability-register-release-image)). Otherwise the dry run blocks, as it should.
8. Run the workflow with `dry_run=false`. Record the digest, and attach the evidence to the GitHub Release (§11). The GHCR package stays **private**.
9. **OA-02:** close the superseded PRs #1–#25. Their branches are kept.
10. Staging (C.9.3) deploys only that digest ([C.9.3 plan](qa/c9.3-deployment-execution-plan.md)).

## 13. C.9.3 changes to the release process

* **No image archive in artifact storage (REL-C93-01).** The repository is public, so the workflow was restructured.
  * `verify` (no approval) is followed by one `release` job in the `release` environment.
  * The `release` job re-verifies the tag and CI after the approval wait, then builds, tests and pushes the **same** image ID within that job.
  * Dry runs use `release-dry-run` and push nothing.
  * The evidence upload refuses archives.
  * The GHCR package must be private before and after the push (OA-40).
  * See [C.9.3 evidence §4](qa/c9.3-runtime-and-release-evidence.md#4-release-publication-and-intellectual-property-protection-c932).
* **Patched runtime (A14).** Release builds must carry `/etc/tropos-os-patch` = `applied: …`; `verify-image --release` (dry run and workflow) refuses a `skipped` build.
* **Sequence (§12) unchanged**, except that step 7's base-digest refresh is no longer a precondition. Add a **tag-protection ruleset** for `v*` to step 3 (OA-06), and make the repository private (OA-03) before the first publication.
* **Recovery additions:**
  * A failure between the SHA-tag push and the release-tag push leaves an unattested digest. Never deploy it; re-run after fixing the cause (the SHA tag already exists, so the run refuses). REAP deletes that package version, then re-runs.
  * If the package is found public after a push, make it private at once and record that this image was exposed. It contains no credentials.

## 14. C.9.4 changes to the release process

* **Attribution:** future commits and PR descriptions carry no optional tool attribution (`.claude/settings.json`). The
  AI-assisted development disclosure is in [`CONTRIBUTING.md`](../CONTRIBUTING.md) and this manifest instead.
* **Merge method:** decided by **OA-41**. Recommended: squash-merge `release/1.0` into a protected `main` after OA-03 and
  OA-01. A disposable demonstration produced a tree identical to `release/1.0` at `c1637b9`
  ([governance §3.1](qa/c9.4-repository-governance.md#31-demonstration-disposable-local-not-pushed)). The squash commit
  message records the source SHA and tree hash, and needs its own CI run and image rebuild (§3.2 there).
* **Image verification:** CI now runs `verify-image --release`, so every CI image must carry the OS-patch provenance
  manifest (`/etc/tropos-os-patch.manifest`, `.deb` SHA-256 per replaced package).
* **Migrations:** 0054–0058 are additive; each declares `min_app_schema = 0053`, so the 1.0.0-rc.1 image (C.9.3) stays
  compatible for rollback.


## 15. C.9.6.2 and C.9.6.3 changes to the release candidate

* **Schema:** migrations now run 0001–0065. 0064 (report lifecycle, commissioning evidence) is additive. **0065 is
  recorded as `breaking` in `schema_compat`**: approval must now carry the reviewed rendering digest and acknowledgement
  the stored artifact digest, which an older build does not send. An older image therefore reports not ready
  (`/readyz` fails closed) against a 0065 database, and rolling back below 0065 needs the backup-restore path
  ([42](42-deployment.md)). A populated 0063 → 0065 upgrade is tested on PGlite and PostgreSQL 16.
* **API:** 316 operations in `docs/api/openapi.yaml` (report lifecycle, schedules and resume, portfolio maintenance);
  the contract test enforces coverage.
* **Headers:** report previews and documents return `x-report-state`, `x-report-stored` and
  `x-report-material-sha256`; the web servers forward them and CORS exposes them. A proxy in staging must not strip them.
* **Third-party image:** a ClamAV candidate digest with 0 HIGH/CRITICAL findings is identified; it replaces the pinned
  digest only after the malware-scan rehearsal passes (OA-42).
* **Not done:** no merge, tag, image publication or deployment. The release sequence in §12 is unchanged.

## 16. C.9R: authoritative release candidate manifest

| Field | Value |
|---|---|
| Release version | **1.0.0-rc.1** (no tag; OA-07) |
| Source branch | `release/1.0` (draft PR #26 → `main`) |
| Exact source commit | The head of `release/1.0` named in the [C.9R report §11](qa/c9r-release-acceptance.md#11-repository-checkpoint-and-ci); final functional build `ae1d699` |
| Database migrations | 0001–0067, append-only; checksums enforced by `/readyz` |
| Minimum compatible application schema | `0065_report_integrity_hardening.sql` (0065 breaking; 0066, 0067 additive with minimum 0065) |
| Application packages | Platform and Core API 1.0.0-rc.1; Energy 0.1.0; Operations 0.1.0; Transition 0.1.0; shared 0.2.0; api-client 0.2.0; Driver 1.0.0 (EAS, separate) |
| Runtime | Node 22; PostgreSQL 16 (managed, TLS); S3-compatible private bucket; ClamAV |
| Build artifacts | `tropos:<sha>` image from `deploy/Dockerfile` (distroless, OS-patch manifest verified in CI); web apps inside the image; website static (`apps/website/dist`, separate from every release) |
| Third-party images | HAProxy `haproxy:3.2-alpine@sha256:7c37838c41c055e5105217cd118c26274a698c00d4a68c0b26271277f25c6b61`; ClamAV `clamav/clamav:stable@sha256:46eb6eaa5c37f92e472b9347090a5bb09f6d2ed57a0fce36af0843ddea98eddd` (rehearsed C.9R); Traefik managed by Dokploy (record digest at VM build); PostgreSQL image for rehearsal only |
| Required configuration | `deploy/staging.env.example` (all names); secrets per [runbook §9](qa/c9r-staging-runbook.md#9-secrets-and-access-register-c6) |
| Integration activation | Energy connectors **off**; payments sandbox; AI off; e-mail off; equipment control disabled; commercial-to-institutional reporting refused in production; destructive orphan deletion off outside development |
| Known limitations | [C.9R report §4](qa/c9r-release-acceptance.md#4-security-and-deployment-blocker-register) |
| CI evidence | Seven jobs incl. the ClamAV rehearsal; run and results in the C.9R report §11 |
| Backup requirements | Provider PITR + nightly dump + bucket versioning; backup before every migration; roles created before a restore onto a new cluster |
| Recovery | [runbook §10](qa/c9r-staging-runbook.md#10-backup-and-disaster-recovery-d1-d2) |
| Owner approvals required | Gate B (merge, tag, publication), Gate C (staging), Gate P (pilot) — [C.9R §12](qa/c9r-release-acceptance.md#12-owner-decision-register-consolidated) |

The release workflow's `REQUIRED_CHECKS` must list the seventh job, "Malware scanner rehearsal (ClamAV candidate
digest, EICAR, fail closed, restart)".
