# Approval package for `v1.0.0-rc.5`

31 December 2026, Stage 5.1 and 6A. **Prepared for the owner's decision; nothing is approved, tagged or published by this page.** It was put together by an AI and is no independent human assurance.

> **Recommendation: do not tag yet.** The software is ready for a private staging. A tag has no use before a server is ordered, the image cannot be published while `libc6` is open, and an exception, if REAP wants one, has to be in the tagged source.
> Tag when points 1 to 4 of [part 7](#7--what-the-owner-decides) are done, on the commit that `main` has then.

## 1 · Is `1.0.0-rc.5` still the right number?

Yes. It was set on 24 December 2026 and never tagged, published or deployed, so no build with this number exists that could be confused with another one. The rule for numbers ([97](../docs/97-versioning-and-release-policy.md)) asks for a new one after a tag, not before.
rc.4 stays where it is. It must not be deployed: [why](notes/v1.0.0-rc.5.md#why-not-rc4).

## 2 · The commit

The candidate is **the commit on `main` that brought this page there** (the last pull request of Stage 6A), or a later one after the same checks. A file cannot name the commit that contains it. The number is found with:

```sh
git fetch origin main && git log -1 --format=%H --diff-filter=A origin/main -- release/approval-v1.0.0-rc.5.md
```

A later change to `main` makes another candidate. Then only parts 3 and 4 have to be looked at again.

## 3 · Checks that must be green on exactly this commit

| Check | What it shows |
|---|---|
| Secrets, types, unit & API tests (PGlite) | Secrets, types, documents, versions, tests of the applications |
| Core API tests (PGlite) | The whole API on the embedded database |
| API tests on PostgreSQL 16 (RLS as non-superuser) | The same on the real database, with the rights it has in operation |
| Docker image build + container smoke test (staging profile, mock IdP) | The image, its contents, update, restore, twelve faults, recovery |
| Malware scanner rehearsal | ClamAV finds, refuses and comes back |
| Docker container smoke with Tropos Transition enabled | The optional product |
| Browser end-to-end (Driver web, Energy, Operations) | Every application in Chromium |
| Cross-browser smoke (Firefox, WebKit, mobile emulation) | The most important ways in the other browsers |

The list with authority is [required-checks.json](required-checks.json). The publication asks GitHub for these results itself (`scripts/release-checks.mjs`) and refuses when one is missing. Besides them: Android and iOS compile, Tropos starts on Windows.

```sh
gh api "repos/chrisjralexis/tropos.systems/commits/<commit>/check-runs?per_page=100" --jq '.check_runs[] | "\(.conclusion)  \(.name)"'
```

## 4 · What an image contains, and its known weaknesses

| | State on 31 December 2026 |
|---|---|
| Tropos image | **1 high:** `CVE-2026-146838` in `libc6` 2.41-12+deb13u6. The image has every update that Debian offers; there is none for this. Remains applicable to the package; the faulty path is, by engineering assessment, not reachable. [Page for the decision](../docs/security/c11a-release-security-decision.md) |
| HAProxy, ClamAV, Traefik (not made by Tropos) | `CVE-2026-124747` in BusyBox 1.38.0-r9. The newest images of their makers still have it (OA-42) |
| Packages of the server | None known (`npm audit`) |
| Tools that build the Driver | 14 moderate, no high: Expo's use of `minimatch` and `glob`. In no image. npm offers only a change of Expo's main version |
| Contents of the image | Every publication writes a software bill of materials (CycloneDX) for the image and for the packages, a scan and a release record (`scripts/release-dry-run.sh`). CI keeps the one for the packages 30 days |
| Exceptions | None. `deploy/trivyignore.yaml` is empty, and no limit was changed |

## 5 · Update and way back

| | |
|---|---|
| Database | 86 migrations, head `0101`. Five are new since rc.4; they only add |
| Tried on 31 December 2026 | Records made by rc.4 itself, 16,416 readings: updated, compared, back to rc.4, compared ([114 §1a](../docs/114-upgrade-from-rc4.md#1a--again-with-the-whole-candidate-31-december-2026)). No reading and no issued report differs; rc.4 gives every answer as before |
| Before an update | `npm run db:preflight`, `npm run db:energy-preflight`, a backup, and a restore of it that was compared |
| Must be set | `OIDC_AUDIENCE`, or staging does not start |
| Way back | rc.4 runs on the new database. Not on a restored copy that was not accepted: rc.4 does not know the recovery mode. For the first staging the way back is a restore, because nothing was deployed before |

## 6 · What this candidate does not prove

- **No person outside the development has examined it.** All reviews were made by AI in different roles, and each found something the ones before had missed.
- It has never run on a hosted server, with a provider's database or storage, or with a real sign-in service. It was rehearsed with stand-ins on one computer and in CI.
- No real phone, screen reader, gateway, inverter, charger or file of a portal was used.
- Limitations of the software: [notes](notes/v1.0.0-rc.5.md#known-limitations). Open items: [register](../docs/qa/remaining-developer-work.md).

## 7 · What the owner decides

| # | Decision | Recommended |
|---|---|---|
| 1 | Is a server ordered? (OA-10 to OA-14) | First of all; without it a tag has no use |
| 2 | `libc6`: wait, or an exception for at most 90 days (OA-C105-01) | Wait. When the server stands and Debian has nothing: the exception, after a security professional has confirmed the assessment |
| 3 | BusyBox in the images of others: wait, or build own ones (OA-42) | Wait, and scan again on the day |
| 4 | Private package and one person who approves each publication (OA-24, OA-40) | Yes |
| 5 | **Tag `v1.0.0-rc.5` on one named commit (OA-C11A-01)** | **After 1 to 4** |
| 6 | Publish the image, then deploy: two more approvals | After 5 |

## 8 · After the approval

```sh
git fetch origin main && git checkout <commit>
npm ci && npm run check && node scripts/check-versions.mjs --tag v1.0.0-rc.5
git tag -a v1.0.0-rc.5 <commit> -m "Tropos 1.0.0-rc.5" && git push origin v1.0.0-rc.5
```

A tag is never moved. If something is wrong afterwards, the correction is `1.0.0-rc.6`. Publication: [79 §7](../docs/79-release-manifest-and-consolidation.md). First deployment: [110](../docs/110-private-staging-one-page.md).
