# C.9V · Owner approval package: consolidation, tag and publication

**Prepared for REAP. Nothing in this package has been executed.** Each row is a separate decision. Approving one row
does not approve the next. The procedure is [docs/96 §3](../96-release-governance-and-procedure.md); the candidate SHA
and its CI run are in [the C.9V report](c9v-release-governance-report.md) §1.

**Credentials:**
- Never paste passwords, tokens or keys into issues, PR descriptions or these documents.
- Database and registry credentials go into the deployment's secret store.
- GitHub settings are changed in the GitHub web interface, signed in as the owner.

| # | Decision (owner) | Exact action | Prerequisites | Consequences | Verification |
|---|---|---|---|---|---|
| A1 | Repository visibility | Settings → General → Danger zone → Change visibility → **Private** | Re-run `node scripts/check-secrets.mjs --history` and record the result. Rotate any credential ever committed (none known) | Existing public clones remain public. Plan-dependent features may become unavailable (protection package §1) | API shows `"visibility":"private"`; an anonymous request returns 404 |
| A2 | Collaborators and recovery | Settings → Collaborators: confirm the list; add a second administrator or reviewer if chosen. Store 2FA recovery codes offline | Decide who the independent reviewer is (OA-C9V-02) | Independent review becomes possible | Collaborator list recorded in the owner action register |
| A3 | Named code owners | Commit `.github/CODEOWNERS` from the proposal (protection package §3) with the real accounts, by PR | A2 | Changes to release, deploy, migrations, auth and RBAC need code-owner review once enforced | GitHub shows owners on a test PR |
| A4 | Protection for `main`, `release/*`, history branches and `v*` tags | Settings → Rules → Rulesets: create the rulesets in protection package §2. Required checks are the **seven names in `release/required-checks.json`**. No bypass | A1–A3; plan confirms availability | Direct pushes and force-pushes to `main` are refused, and so are merges without the seven checks | Push to `main` is refused; the ruleset page lists seven checks |
| A5 | Actions and security settings | Settings → Actions: allow-list, read-only token, no PR approval by Actions. Code security: Dependabot alerts; secret scanning and push protection where available; private vulnerability reporting | — | Third-party actions outside the allow-list are blocked | Settings pages; a test workflow with an unlisted action fails |
| A6 | Review the exact candidate | Open PR #26 at the SHA in the report §1; read CHANGELOG `[1.0.0-rc.1]` and docs/00 | CI 7/7 on that SHA | — | Reviewer comment naming the SHA |
| A7 | Reviewer approval | The designated reviewer approves PR #26 | A2, A6 | — | PR shows the approval |
| A8 | Merge authorisation | Written approval naming the SHA and the method: **squash (recommended)** or merge commit (docs/96 §2). Then "Ready for review" → merge by that method. A squash message names the source SHA and tree | A4, A7 | `main` becomes the release baseline. Field and Edge work may start on feature branches | `git rev-parse origin/main^{tree}` equals the source tree in the report §5 |
| A9 | CI on the resulting `main` | Automatic on push to `main`; must be 7/7 on the **merge SHA** | A8 | — | `node scripts/release-checks.mjs` (as in the publish workflow) passes for the merge SHA |
| A10 | Release tag | `git tag -a v1.0.0-rc.1 <merge SHA> -m "Tropos 1.0.0-rc.1"` (signed if adopted), then `git push origin v1.0.0-rc.1` | A9; `node scripts/check-versions.mjs --tag v1.0.0-rc.1` passes | The tag is permanent; a correction becomes `-rc.2` | Tag ruleset blocks moving it |
| A11 | Private image publication | Copy `deploy/publish-image-workflow.example.yml` to `.github/workflows/publish-image.yml` by PR. Create the `release` environment with required reviewers (if the plan allows). Dispatch from `main` with `dry_run: true` first | A10; the GHCR package will be private | An image exists in GHCR (private) | Release record and evidence artifact; the package shows Private |
| A12 | Close superseded PRs | Close #1–#25 with a comment linking the consolidation commit and docs/qa/c9v-branch-inventory.md. **Do not delete branches** | A8, and the inclusion re-check (branch register §3) | — | 26 → 1 open PRs; branches still listed |

Separate from this package, and unchanged by it:
- private staging (Gate C);
- the Energy pilot (Gate P);
- professional report approval (VG-07, docs/96 §9);
- evidence retention;
- manufacturer activation;
- penetration testing;
- accessibility review;
- physical Driver device testing.
