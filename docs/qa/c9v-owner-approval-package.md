# C.9V · Owner approval package (development-stage governance)

**Revised 18 Dec 2026.** The repository `chrisjralexis/troposEVapp` is now **private**, and the personal account
`chrisjralexis` is on **GitHub Pro**. This replaces the earlier GitHub Free analysis. No further subscription upgrade or
organisation migration is recommended at this stage.

**Update, 21 Dec 2026.** The owner made the repository **public** again and granted a
[standing development mandate](owner-standing-development-mandate.md) for routine work and merges. Rows about visibility
and Actions minutes below describe 18 December. S10 is still open (OA-C9I-04).

Approving a row does not approve the next row. Credentials never go in issues, PR descriptions or these documents.

## 1. Decisions taken (not asked again)

| Decision | Owner's choice |
|---|---|
| Account and repository | Keep `chrisjralexis/troposEVapp` on the personal account, now GitHub Pro. No organisation or transfer at this stage |
| Visibility | **Private** (done 18 Dec 2026). Earlier public history may persist in clones made while it was public |
| Product owner and administrator | @chrisjralexis |
| Independent human reviewer and second administrator | Deferred; recorded limitation (§4) |
| Code owners | @chrisjralexis only (`.github/CODEOWNERS`); code-owner review **not** enforced while the owner is the sole author |
| Required approvals on `main` | **0**, while the owner is the sole developer. Raise to 1 when a reviewer is appointed |
| Merge method | **One-time squash merge** of PR #26. History is kept on all branches; no rewrite, deletion or force-push |
| Firefox residual risk (B42) | Accepted for the internal release candidate; cross-browser CI stays required |
| Container publication | Deferred until approved private staging or distribution |
| Release version | `v1.0.0-rc.1`, a development release candidate, not production |

## 2. Requirements by milestone

Each milestone needs everything in the rows above it. ✓ = met now; ○ = owner action in §7; — = not needed yet.

| Requirement | 1 Source consolidation | 2 Development RC (`v1.0.0-rc.1`) | 3 Private staging | 4 Customer pilot | 5 Commercial production |
|---|---|---|---|---|---|
| 7/7 CI on the exact candidate and on the resulting `main` | ✓ / ○ | ✓ | ✓ | ✓ | ✓ |
| Exposure assessment ([report](c9v-exposure-assessment.md)) | ✓ | ✓ | repeat | repeat | repeat |
| Private repository | ✓ | ✓ | ✓ | ✓ | ✓ |
| Enforced `main` ruleset (PR only, 7 checks, no force-push or deletion, no bypass) | ✓ (verified 18 Dec) | ✓ | ✓ | ✓ | ✓ |
| Historical branches preserved; `v*` tags immutable (enforced) | ✓ | ✓ | ✓ | ✓ | ✓ |
| CODEOWNERS (owner only) | ✓ in the candidate | ✓ | ✓ | named reviewer added; code-owner review on | ✓ |
| Independent human review of security-sensitive changes | — (limitation recorded) | — | recommended | **required** (≥ 1 approval) | **required** |
| Second administrator and recovery plan | — | 2FA and offline recovery codes | **required** | ✓ | company ownership |
| Runtime database login (OA-C9V-06) | — | — | **required** | ✓ | ✓ |
| Private image publication | — | — | **required** | ✓ | ✓ |
| Independent security assurance and penetration test | — | — | — | **required** | ✓ |
| Professional report, evidence-retention and employee policies | — | — | — | **required** | ✓ |

## 3. GitHub Pro: what is enforced and what is not

Verified against the repository on 18 Dec 2026 where the API allows it (✓ verified). Plan entitlements are as GitHub
publishes them for Pro; GitHub's Settings and Billing pages remain authoritative. docs.github.com was not reachable
from this session.

| Capability | GitHub Pro, private repository | Use in Tropos |
|---|---|---|
| Branch rulesets and protection | **Available and enforced** (✓ `main` reports protected; rules active) | `ruleset-main.json` |
| Required status checks | **Enforced** (✓ 7 named checks, branch up to date) | The 7 jobs in `release/required-checks.json` |
| Pull-request-only changes, no force-push or deletion, no bypass | **Enforced** (✓) | `main`; historical branches |
| Tag rulesets | **Enforced** (✓ `v*`: update and deletion blocked) | Immutable release tags |
| Required approvals and code-owner review | Available | Deliberately **0** and **off** while sole owner (an author cannot approve their own PR) |
| Merge method restriction | Available (✓ squash only at repository level and in the ruleset) | One-time squash, then squash for feature PRs |
| GitHub Actions minutes | **3,000 minutes a month** for private repositories (Pro) | One full CI run uses about **59 job-minutes**: about **50 full runs a month**. Keep CI on PR updates and `main` (current triggers); watch usage under Settings → Billing |
| Dependabot alerts and security updates | Available | On |
| GitHub Packages (GHCR), private | Available, with the plan's storage allowance | Deferred to staging |
| Environments | Available for private repositories, but **required reviewers on environments are not** (Enterprise only) | Publication approval (deferred; see compensating control) |
| **Secret scanning and push protection** for a private repository | **Not provided by Pro** (an organisation product, GitHub Secret Protection) | Compensating: `check:secrets` in CI on every PR (required check 1); `--history` before each release and visibility change |
| **Code scanning (CodeQL)** for a private repository | **Not provided by Pro** (an organisation product, GitHub Code Security) | Compensating: TypeScript strict typecheck, `npm audit --audit-level=high` in CI, Trivy image scans, PostgreSQL RLS and tenant-isolation tests; independent assurance before the pilot |
| Dependency review action on pull requests (private) | **Not provided by Pro** | Compensating: lockfile reviewed in the PR diff; `npm audit` and the licence check in CI |
| Organisation features: audit log streaming, team-based ownership, enforced 2FA for members | Not applicable to a personal account | Compensating: single administrator with 2FA and offline recovery codes; revisit with company ownership |

**No compensating procedure above is equivalent to the missing enforced feature.** Each is a substitute with a stated
review point. Secret scanning and code scanning are reconsidered at milestone 4 (customer pilot).

## 4. Development-stage limitations (recorded)

- **No independent human review.** Changes are reviewed by the owner, automated tests (unit, API, PostgreSQL with RLS,
  browser, cross-browser, Docker, malware scanner), the release gate, and AI-assisted implementation and assessment.
  None of these substitutes for independent human review, professional cybersecurity assurance or penetration testing,
  which remain required before live customer operation.
- **Single administrator.** Keep 2FA recovery codes offline; add a second administrator before staging.
- **CODEOWNERS shows ownership, not approval**, while the owner is also the author.
- **No GitHub secret scanning or code scanning** on the private repository (§3).

## 5. Visibility

Done: **private**, on 18 Dec 2026. The source code, documents and the Field and Edge designs are no longer publicly
readable from GitHub. History and documents that were public before then may exist in third-party clones; the exposure
assessment found no credentials or customer data in them.

## 6. Owner settings checklist (GitHub Pro, private)

| # | Setting | Where | State |
|---|---|---|---|
| S1 | Repository private | Settings → General | ✓ verified |
| S2 | Ruleset "main (C.9V development stage)": active; PR required with 0 approvals and stale approvals dismissed; squash only; 7 required checks by exact name, branch up to date; no force-push; no deletion; no bypass | Settings → Rules → Rulesets | ✓ verified |
| S3 | Ruleset "Preserve release and historical branches (C.9V)": active; no deletion; no force-push | Rulesets | ✓ verified |
| S4 | Ruleset "Immutable version tags (C.9V)": active; `v*` update and deletion blocked | Rulesets | ✓ verified |
| S5 | Merge methods: squash only; "Automatically delete head branches" off | Settings → General → Pull Requests | ✓ verified |
| S6 | Actions: allow GitHub-authored actions (and an explicit allow-list only if needed); workflow token **read-only**; Actions may **not** create or approve pull requests | Settings → Actions → General | Owner to confirm (not readable from this session) |
| S7 | Dependabot alerts and security updates on; private vulnerability reporting on | Settings → Code security | Owner to confirm (not readable from this session) |
| S8 | Actions usage: spending limit at the level you choose (0 = stop at the 3,000-minute allowance) | Settings → Billing and plans → Spending limits | Owner to confirm |
| S9 | Account: 2FA on; recovery codes stored offline | Account → Password and authentication | Owner to confirm |
| S10 | Ruleset "main": add the required check **Core API tests (PGlite)** (new CI job `core-api-pglite`, split from `checks` after the main run of #29 hit the 20-minute limit). `release/github/ruleset-main.json` already lists it; until it is added in GitHub, the release gate requires it but branch protection does not | Settings → Rules → Rulesets → main → Require status checks | Owner action (after the CI split PR merges) |

## 7. Consolidation, tag and follow-up (each row is a separate approval)

| # | Action | Prerequisite | Verification |
|---|---|---|---|
| M1 | **Squash-merge PR #26** at the final candidate SHA, with the commit message given in the PR #26 description. Click **Ready for review**, then **Squash and merge**, and paste the title and message | §6 S1–S5 verified; 7/7 on that SHA; your approval naming the SHA | `git rev-parse origin/main^{tree}` equals the candidate's tree (both in the PR description) |
| M2 | Verify `main` after the merge: tree, migrations (68), versions, generated docs, manifest, **7/7 CI on the new `main` SHA**. Claude Code does this on request | M1 | `node scripts/release-checks.mjs` passes for the `main` SHA |
| T1 | Create and push the annotated tag: `git tag -a v1.0.0-rc.1 <main SHA> -F <tag message>`, then `git push origin v1.0.0-rc.1` | M2 green; `node scripts/check-versions.mjs --tag v1.0.0-rc.1` passes | The tag ruleset blocks moving it; `git rev-parse v1.0.0-rc.1^{commit}` equals the `main` SHA |
| P1 | Close PRs #1–#25 with the prepared comment ([branch register](c9v-branch-inventory.md) §3). Branches are kept | M2; inclusion re-check against `main` | 1 open PR, or 0 after #26 is merged; all branches still listed |

Deferred, with their milestones:
- image publication (staging);
- the runtime login (staging);
- second administrator (staging);
- independent reviewer, and a decision on secret and code scanning (pilot).
