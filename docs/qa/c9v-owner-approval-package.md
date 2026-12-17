# C.9V · Owner approval package (development-stage governance)

**Revised 17 Dec 2026 after the owner's decisions.** Proportionate governance on the existing account `chrisjralexis`
and the existing repository. No organisation, transfer, paid plan or purchase is involved.

Approving a row does not approve the next row. Credentials never go in issues, PR descriptions or these documents.

## 1. Decisions already taken (not asked again)

| Decision | Owner's choice |
|---|---|
| Account and repository | Keep `chrisjralexis/troposEVapp`. No organisation, transfer or paid GitHub plan for the development release |
| Product owner and administrator | @chrisjralexis |
| Independent human reviewer and second administrator | Deferred. Their absence is a recorded development-stage limitation (§4) |
| Code owners | @chrisjralexis only (`.github/CODEOWNERS`); code-owner review **not** enforced |
| Merge method | **One-time squash merge** of PR #26. History is kept on all existing branches; no rewrite, deletion or force-push |
| Firefox residual risk (B42) | **Accepted for the internal release candidate**. Cross-browser CI stays required; failures are investigated, not restarted to obtain green |
| Container publication | Deferred until approved private staging or distribution. The workflow stays inactive |
| Release version | `v1.0.0-rc.1`, a development release candidate, not production |
| Long-term visibility | Private preferred, without new subscription cost (§5 sets out the trade-off) |

## 2. Requirements by milestone

Each milestone needs everything in the rows above it. ✓ = met now; ○ = owner action listed in §6; — = not needed yet.

| Requirement | 1 Source consolidation | 2 Development RC (`v1.0.0-rc.1`) | 3 Private staging | 4 Customer pilot | 5 Commercial production |
|---|---|---|---|---|---|
| 7/7 CI on the exact candidate and on the resulting `main` | ✓ / ○ | ✓ | ✓ | ✓ | ✓ |
| Exposure assessment ([report](c9v-exposure-assessment.md)) | ✓ | ✓ | repeat | repeat | repeat |
| `main` ruleset (PR, 7 checks, no force-push, no deletion) | ○ (recommended before the merge) | ○ | ✓ required | ✓ | ✓ |
| Version tags immutable | — | ○ | ✓ | ✓ | ✓ |
| CODEOWNERS (owner only) | ✓ in the candidate | ✓ | ✓ | named reviewer added | ✓ |
| Independent human review of security-sensitive changes | — (limitation recorded) | — | recommended | **required** | **required** |
| Second administrator and account recovery plan | — | 2FA recovery codes stored offline | **required** | ✓ | organisation ownership |
| Private repository | — | owner choice (§5) | **required** before staging credentials, real IdP or customer configuration exist | ✓ | ✓ |
| Runtime database login (OA-C9V-06) | — | — | **required** | ✓ | ✓ |
| Private image publication | — | — | **required** | ✓ | ✓ |
| Independent security assurance and penetration test | — | — | — | **required** | ✓ |
| Professional report, evidence-retention and employee policies | — | — | — | **required** | ✓ |
| Company-controlled GitHub organisation, paid security features | — | — | — | — | recommended |

## 3. Controls: available, unavailable and compensating

Availability comes from GitHub's published plan rules as known to this session. docs.github.com was not reachable for
re-verification, so **GitHub's own settings pages are authoritative.** If a page shows "upgrade" or "not enforced",
the control is unavailable.

| Control | Public repo, personal Free | Private repo, personal Free | If unavailable: risk → temporary procedure → when it must exist |
|---|---|---|---|
| Rulesets / branch protection on `main` (PR required, required checks, no force-push or deletion) | **Available, enforced** | **Not enforced** (needs Pro or an organisation plan) | A direct push or force-push to `main` would succeed silently → owner rule: never push to `main`; merge only through a PR after 7/7; after every merge, check the `main` SHA against the PR and rerun `release-checks` (§7) → enforced before private staging |
| Tag ruleset (`v*` cannot move or be deleted) | Available | Not enforced | A tag could be moved → tags created only by the owner, recorded in CHANGELOG with their SHA; `check-versions --tag` before publication → before staging |
| Required code-owner review | Available, but **not usable by a sole author** (you cannot approve your own PR) | Same | No independent review → automated checks plus recorded owner review; never described as independent → when a reviewer is appointed (pilot at the latest) |
| Required approvals (≥ 1) | Available, but would block owner-only work | Same | Set to 0 now; raise to 1 when a reviewer exists |
| Secret scanning and push protection | Available, free | Not available on personal accounts (needs an organisation and the paid secret-protection product) | Committed secret undetected by GitHub → `check:secrets` runs in CI on every PR; `--history` before visibility changes and releases → before staging if the repository is private |
| Dependabot alerts and security updates | Available | Available | — |
| Actions permissions (allow-list, read-only token) | Available | Available | — |
| Actions minutes | Unlimited for public repositories | A monthly quota (2,000 minutes on Free, at the time of writing). One full CI run uses **about 59 job-minutes**, so the quota covers about 30 pull-request updates a month | CI stops running when the quota runs out, unless a spending limit is set (cost) → batch pushes to PRs; run CI from the Actions tab only when needed → a budget decision before heavy Field and Edge development on a private repository |
| Environments with required reviewers (publication approval) | Available | Not available on Free for private repositories | Publication deferred anyway → decide at private staging |
| GHCR private package | Available (free storage limits apply) | Available | — |

**No manual procedure above is equivalent to an enforced protection.** Each is a temporary substitute, with the
milestone by which the enforced control must exist.

## 4. Development-stage limitations (recorded)

- **No independent human review.** Changes are reviewed by:
  - the owner;
  - automated tests (unit, API, PostgreSQL with RLS, browser, cross-browser, Docker, malware scanner);
  - the release gate;
  - AI-assisted implementation and assessment.

  None of these substitutes for independent human review, professional cybersecurity assurance or penetration testing.
  Those remain required before live customer operation.
- **Single administrator.** Loss of access to @chrisjralexis locks the repository. Keep 2FA recovery codes offline now;
  add a second administrator before staging.
- **CODEOWNERS shows ownership, not approval**, while the owner is also the author.

## 5. Visibility: consequences and recommendation

| | Stay public for now | Make private now |
|---|---|---|
| Intellectual property | Source, architecture, roadmap and the Field and Edge designs stay readable by anyone; new work is published as it is pushed | New work is protected from the switch onwards; **existing history stays in any public clone** |
| Branch and tag protection | Enforced (§3) | Not enforced on the Free plan; the manual procedure applies |
| CI | Unlimited minutes | About 30 full runs a month within the Free quota |
| Secret scanning and push protection | Free | Unavailable on a personal account |
| Cost | None | None, unless CI or protection needs force a plan or spending limit |

**Recommendation (no new cost):**
1. Apply the rulesets now, while public. They are free and enforced, and they cover the merge and the first tag.
2. Complete the consolidation and `v1.0.0-rc.1`.
3. **Make the repository private before the first Field or Edge feature branch is pushed**, so the new products are not
   published. From then on, use the §3 manual procedures, and keep CI to pull-request updates (about 30 a month).

When CI volume or enforced protection become necessary, move to the company organisation or a paid plan. That is
milestone 3 at the latest.

**Exact steps to make the repository private (separate approval):**
1. Settings → General → Danger Zone → **Change repository visibility** → **Make private**.
2. Type the repository name to confirm.
3. Check that an anonymous request to `https://api.github.com/repos/chrisjralexis/troposEVapp` returns 404.

## 6. Settings for you to apply (exact)

All in GitHub, signed in as @chrisjralexis.

**A. Rulesets (do these before the merge):** Settings → Rules → Rulesets → **New ruleset → Import a ruleset**, once for
each file:

| File (in `release/github/`) | Effect |
|---|---|
| `ruleset-main.json` | `main`: pull request required (0 approvals; stale approvals dismissed; conversations resolved; squash only); the **7 required checks** by exact name, branch up to date; no force-push; no deletion; **no bypass** |
| `ruleset-history-branches.json` | `release/*`, `feature/tropos-*`, `handoff/*`, `tropos-operations-handoff`: no deletion, no force-push |
| `ruleset-version-tags.json` | `v*` tags: cannot be updated or deleted |

The required-check names are checked against `release/required-checks.json` by `npm run check`, so they cannot drift.

If the import option is not offered, create each ruleset by hand with the settings above. The ruleset page shows
whether a ruleset is enforced; a private repository on Free shows it as not enforced.

**B. Actions.** Settings → Actions → General:
- Actions permissions: **Allow chrisjralexis, and select non-chrisjralexis, actions**, then:
  - tick **Allow actions created by GitHub**;
  - in the allow-list, add `aquasec/trivy-action@*` only if it is ever used. The current workflows use only GitHub's
    own actions and pinned Docker images;
- Workflow permissions: **Read repository contents** (read-only token);
- untick **Allow GitHub Actions to create and approve pull requests**;
- Fork pull request workflows: **Require approval for all external contributors**.

**C. Code security.** Settings → Code security:
- Dependabot alerts **On**;
- Dependabot security updates **On**;
- Secret scanning **On** and Push protection **On** (while public);
- Private vulnerability reporting **On**.

**D. Account:**
- 2FA enabled;
- recovery codes stored offline, not in the repository.

## 7. Consolidation, tag and follow-up (each row is a separate approval)

| # | Action | Prerequisite | Verification |
|---|---|---|---|
| M1 | **Squash-merge PR #26** at the final candidate SHA, with the commit message given in the PR #26 description. Click **Ready for review**, then **Squash and merge**, and paste the title and message | §6A applied (recommended); 7/7 on that SHA; your approval naming the SHA | `git rev-parse origin/main^{tree}` equals the candidate's tree (both in the PR description) |
| M2 | Verify `main` after the merge: tree, migrations (68), versions, generated docs, manifest, **7/7 CI on the new `main` SHA**. Claude Code does this on request | M1 | `node scripts/release-checks.mjs` passes for the `main` SHA |
| T1 | Create and push the annotated tag: `git tag -a v1.0.0-rc.1 <main SHA> -F <tag message>`, then `git push origin v1.0.0-rc.1` | M2 green; `node scripts/check-versions.mjs --tag v1.0.0-rc.1` passes | The tag ruleset blocks moving it; `git rev-parse v1.0.0-rc.1^{commit}` equals the `main` SHA |
| P1 | Close PRs #1–#25 with the prepared comment ([branch register](c9v-branch-inventory.md) §3). Branches are kept | M2; inclusion re-check against `main` | 1 open PR, or 0 after #26 is merged; all branches still listed |
| V1 | Make the repository private (§5) | T1 (recommended order) | Anonymous API request returns 404 |

Deferred, with their milestones:
- image publication (staging);
- the runtime login (staging);
- independent reviewer (pilot);
- organisation and paid plan (production).
