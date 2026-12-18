# C.9V VG-03 · Repository protection package (historical proposal, 17 Dec 2026)

> **Superseded on 18 Dec 2026.** The repository is now private on GitHub Pro, and the three rulesets are applied and enforced. The current state, the Pro capability analysis and the owner checklist are in the [owner approval package](c9v-owner-approval-package.md) §3 and §6. This page is kept as the record of the original proposal.

**No repository setting was changed.** Every item below needs REAP's approval. Apply it in GitHub Settings, as the
owner, in the order given in [docs/96 §3](../96-release-governance-and-procedure.md).

## 1. Current settings (read 17 Dec 2026 from this session's GitHub access)

| Setting | Observed | Source |
|---|---|---|
| Visibility | **public** | `GET /repos/…` |
| Default branch | `main` (at `e4e9e09`, 20 Sep 2026) | `GET /repos/…`, git |
| `main` protected | **no** (`protected: false`) | `GET /branches/main` |
| Rulesets | **none** | `GET /rulesets` → `[]` |
| Tags | **none** | `GET /tags` → 0 |
| Merge methods allowed | merge commit, squash and rebase all on; auto-delete head branches off | `GET /repos/…` |
| Private vulnerability reporting | **disabled** | `GET /private-vulnerability-reporting` |
| CODEOWNERS | **none** in the repository | file tree |
| Forks, stars, watchers | 0 forks, 1 star, 1 watcher | `GET /repos/…` |
| Not readable from this session | Branch-protection detail (403), Actions permissions, Dependabot alerts status, secret-scanning status, collaborators, environments, the account's GitHub plan | proxy refused these paths |

**Plan availability was not verified.** This session cannot reach docs.github.com, and the account's plan is not
visible to it. Before step 1, **the owner confirms in GitHub** (Settings → Billing and plans, and each Settings page
below) which of these are offered for a **private** repository on REAP's plan. Rows marked "plan-dependent" are commonly
restricted on free personal plans for private repositories. Do not assume they are available; GitHub shows them as
unavailable or "upgrade" when they are not.

| Control | Needed for | Public repo | Private repo |
|---|---|---|---|
| Branch protection or rulesets on `main` | Required PR, reviews, checks, no force-push | Available | **Plan-dependent: confirm** |
| CODEOWNERS with "require review from code owners" | Named review of sensitive paths | Available | **Plan-dependent** (the file works everywhere; *enforcement* needs protection) |
| Tag rulesets (protect `v*`) | Immutable release tags | Available | **Plan-dependent** |
| Environment `release` with required reviewers | Manual approval before publication (publish workflow) | Available | **Plan-dependent: confirm** (may need a higher tier for private repos) |
| Secret scanning and push protection | Detect committed credentials | Available | **Plan-dependent** (personal-account private repositories may not have it) |
| Dependabot alerts and security updates | Vulnerable dependencies | Available | Confirm on Settings → Code security |
| Actions permissions (allow-list, read-only token default) | Supply-chain control | Available | Available |
| GHCR package visibility private | Private images | Per package | Per package |

**If a control is unavailable on the chosen plan,** REAP chooses one of:
- (a) a plan that offers it;
- (b) an organisation account;
- (c) a recorded compensating control.

For example, without enforced protection the compensating control could be: the owner is the only person with write
access, and `scripts/release-checks.mjs` plus the inventory remain the publication gate. Option (c) is weaker and must
be written into the owner decision register.

## 2. Proposed settings

**Visibility: private before any customer data, credential reference or commercial material arrives (owner).**
Making the repository private **does not erase public copies.** Anyone may already have cloned it while it was public,
including the full history and every branch. GitHub's API reports 0 forks, but clones are not counted.

**Historical exposure review**, to do before or with the visibility change:
1. Secrets: `node scripts/check-secrets.mjs --history` scans every added line in every commit. The C.9.4 run found no
   credentials, and the procedure is in docs/security/history-scan.md. Re-run it and record the result against the
   final SHA.
2. If any real credential was ever committed: **rotate it**. Making the repository private does not make an exposed
   secret safe again.
3. Sensitive information: the repository contains synthetic data only (`example.invalid` addresses, fictional sites).
   The planned REAP Conference facility appears as a *planned* project. The confidential business case was never
   committed (AGENTS.md). Confirm no customer documents or real energy data are present (OA-C9V-03).
4. The source code itself has been public. Treat any security-relevant design as known: the controls do not rely on
   secrecy.

**`main` protection (branch ruleset, or classic protection):**
- require a pull request;
- 1 approval, with review from code owners required;
- dismiss stale approvals on new commits;
- require approval of the most recent push by someone other than its author;
- require the seven status checks from `release/required-checks.json`, using the **exact job names**, with the branch
  up to date;
- block force-push;
- block deletion;
- **no bypass** for anyone (administrators included), with an emergency path documented below;
- allowed merge method: the one chosen in docs/96 §2;
- disable rebase merges.

**`release/*`:** same rules; deletion blocked. This preserves `release/1.0` and the development history.

**Phase branches `feature/tropos-*`, `handoff/*`, `tropos-operations-handoff`:** deletion blocked by a ruleset. They are
not closed or deleted (VG-08).

**Tags `v*`:**
- creation restricted to the owner;
- update and deletion blocked, so published tags are immutable.

**Actions:**
- Settings → Actions → General: allow only actions from GitHub and an explicit allow-list (the pinned SHAs in `ci.yml`
  and the publish workflow);
- default `GITHUB_TOKEN` permission read-only;
- do not allow Actions to create or approve pull requests;
- require approval for workflows from first-time contributors.

**Security:**
- enable Dependabot alerts and security updates;
- enable secret scanning and push protection where the plan offers them;
- enable private vulnerability reporting (SECURITY.md already describes reporting).

**Packages:** GHCR package `tropos` private; write only by the publish workflow (docs/79 §9).

**Recovery access:**
- the owner account has 2FA with recovery codes stored offline;
- a second trusted administrator (owner decision) or an organisation owner, so that loss of one account does not lock
  REAP out;
- the emergency bypass is used only by the owner, recorded in the owner action register with the reason, and followed
  by a reviewed PR.

## 3. CODEOWNERS proposal

**Not committed as `.github/CODEOWNERS`.** Enforcing named owners is an owner decision, and the names are REAP's to
choose. The proposed content is below; `@reap-owner` and `@reap-reviewer` stand for the GitHub accounts REAP names.

```
# Default: the owner reviews everything
*                                   @reap-owner
# Release governance: changing the required checks, versions or gate needs the owner
/release/                           @reap-owner
/.github/                           @reap-owner
/deploy/                            @reap-owner
/scripts/release-checks.mjs         @reap-owner
/scripts/check-release-governance.mjs @reap-owner
/scripts/check-versions.mjs         @reap-owner
# Security-sensitive code and schema: owner plus independent reviewer
/database/migrations/               @reap-owner @reap-reviewer
/services/core-api/src/auth/        @reap-owner @reap-reviewer
/services/core-api/src/db/          @reap-owner @reap-reviewer
/packages/shared/src/rbac.ts        @reap-owner @reap-reviewer
/docs/security/                     @reap-owner @reap-reviewer
```

With a single person holding write access, "independent review" is not achievable inside GitHub. REAP names a second
reviewer (internal or contracted), or records that limitation as a residual risk (OA-C9V-02).
