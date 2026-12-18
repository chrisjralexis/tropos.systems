# Repository history scan (procedure)

`npm run check:secrets` checks the files tracked **now**. A public repository also exposes every earlier version of every file. This procedure checks the whole history.

## When

- before any change of repository visibility;
- before a release candidate is handed to a reviewer;
- after any suspected leak;
- at least once a quarter while the repository is public.

## How

```sh
git fetch --all --tags      # make sure every branch and tag is local
npm run check:secrets:history
```

**What it scans.** Every line **added** in any commit reachable from any branch, remote branch or tag, with the same rules as the normal scan:
- credentials: private keys, cloud and payment keys, tokens, JWTs, database URLs with passwords, secret assignments;
- e-mail addresses on real domains;
- telephone numbers on real Caribbean exchanges.

**Output.** For each finding: commit, path, line, rule and a 10-character SHA-256 fingerprint. **Values are never printed**, so the output is safe to share with the team. Inspect a value locally with `git show <commit>:<path>`, never in a public place.

**Accepted findings.** Findings already reviewed are listed by rule and fingerprint under `historyAccepted` in [scan-allowlist.json](scan-allowlist.json), each with its reason. The scan exits 0 only when every finding is accepted. Add an entry only after review; never accept a credential.

## What else to review by hand

These are not covered by the script:

| Item | How |
|---|---|
| Image metadata (PNG text chunks, EXIF) | Inspect `tEXt`/`iTXt`/`eXIf` chunks. At Phase 6.4: one icon carries XMP resolution fields only; no author, location or software |
| GitHub Actions logs and artifacts | Logs: the scanners print no values. Artifacts: the SBOM (dependency list) and, on failure, the Playwright report (synthetic data). Both expire (30 and 14 days) |
| Pull-request and issue text | Read new PR bodies before publishing. Sensitive findings go to the owner privately, never into a PR, issue, commit message or test output |
| Repository settings | Owner only (this session cannot read them); see the checklist below |

## If a real credential is found

1. **Stop.** Revoke or rotate the credential with its provider first.
2. Remove it from the code, and add a regression rule to `scripts/check-secrets.mjs` if one is missing.
3. Decide, with REAP, whether to rewrite history. A rewrite needs approval: it changes every later commit and breaks the stacked pull requests, and the value must be treated as public anyway.

## Results

| Date | Commits | Credentials | Personal data | Notes |
|---|---|---|---|---|
| 5 Dec 2026 (Phase 6.4) | 126 (all branches) | **None real.** One fabricated test token, accepted | Invented contacts on real domains, and two telephone numbers on real exchanges, in early design prototypes and demo data. All removed from tracked files (Phase 6.3 and 6.4). Remaining in history; rewrite is a REAP decision (D-11) | Details were given to the owner privately |

## Owner checklist: GitHub settings (cannot be verified from the development session)

- [ ] **Code security → Private vulnerability reporting:** on (SECURITY.md relies on it).
- [ ] **Secret scanning and push protection:** on (free for public repositories).
- [ ] **Dependabot alerts:** on. They were reported as **disabled** on 5 Dec 2026. Dependabot *security updates* are optional.
- [ ] **Code scanning (CodeQL default setup):** consider turning it on; it is free for public repositories.
- [ ] **Branch protection or a ruleset on `main`:** require pull requests, the four CI checks and one review; block force-pushes and deletion. No ruleset existed on 5 Dec 2026.
- [ ] **Actions → General:**
  - require approval for workflows from first-time and outside contributors' forks;
  - keep the default workflow token read-only.
