# C.10.5 · Operational reliability, maintainability and staging preparation: report

22 December 2026. For REAP and for developers. A record of its date: the present state is in [00 · Current status](../00-current-status.md).

**In one paragraph.** The two open faults of the Edge are closed. A chart that made a share of 38 % look complete is honest. Every developer
task that was tried on Windows and macOS works, after corrections; two of them concerned commands that did nothing and reported success. The answers of the Edge
interface are described and tested. An rc.2 database with data was upgraded, and both ways back were tried. **Nothing was deployed, published, tagged or connected.** An image
cannot be published at present: one high finding in a Debian package has no correction yet ([§7](#7-security-and-container-images)).

## 1. Where it started

`main` at `c0d04b0` (#61): all checks passed, no open pull request, 75 migrations, 361 API operations, eight required checks. Release candidate `v1.0.0-rc.2` on `609fed3`, not deployed. This agrees with the brief.

## 2. Defects reproduced and corrected

Each was reproduced first and is held by a test that failed before the correction (for the advisories, the dependency check itself).

| Found | Effect | Corrected in |
|---|---|---|
| **B50.** A gateway whose queue was damaged again before Core had acknowledged the first damage reported only the second | A loss of readings that nobody heard of | #62 |
| Two damages within a second: the second damaged file replaced the first. A power cut while a file was set aside: no incident at all | The same | #62 |
| Energy showed a gateway with a damaged queue as "0, none reported" | A false statement about data quality | #62 |
| **B49.** Why Core refused a health report was visible on the gateway only; old facts looked present | Nobody could act on it | #62 |
| Transition: the highest value filled the whole bar | A share of 38 % looked complete | #64 |
| Transition: "verified" beside invented data | Could be taken for a real validation | #64 |
| Transition: for a moment after a new country or period, the earlier figures stood under the new heading. Found because a test of this milestone failed in CI | Figures under the wrong heading, too short to read | #64 |
| `domutils` and others: advisories published during this work | The dependency check stopped every pull request | #63 |
| Too large a file: the server answered and closed while the browser was still sending. The answer was lost (macOS; on Linux in 1 of 12 attempts) | "Could not be reached" instead of "larger than 8 MB" | #65 |
| Two scripts did **nothing and reported success** on Windows, in a folder with a space in its name, or behind a symbolic link: the tests of the workspaces, and the check of the Driver's native settings. Ten more did so behind a symbolic link, the release checks among them | A green result without a test. CI on Linux was not affected | #65 |
| On Windows: the document checks, the client map and `npm run e2e:prepare` failed | A developer could not follow the handbook | #65 |

## 3. Edge

- Each damage is an incident of its own, written beside the queue before the damaged file is moved. It survives restarts, a power cut at any step and the next damage, and is forgotten only when Core's receipt names it (the rule of C.10.2 is unchanged).
- How many readings were lost with a queue stays **unknown**; Energy and the monitor say so. Counted losses are counted.
- Energy keeps four states apart: refused by Core with one of three fixed reasons, not arrived although the gateway is in contact, no contact, never reported. Core records a refusal only after the signature was verified, and stores nothing the gateway wrote.
- Migration `0091`: two nullable columns and an index. Protocol 1 is unchanged.
- **Tested** with the simulator: repeated damages, power cuts, a full disk, an outage with two damages between the real agent and the real Core; another organisation gets 404; a wrong key, a changed body, an old time and a replay leave nothing. The same tests pass on Windows and macOS.
- **Limits:** nobody is alerted when reports are refused or stop arriving ([B59](remaining-developer-work.md#c105-changes)). A report without a valid signature cannot be shown for a gateway: anybody could have sent it. No real equipment was used.

## 4. Transition

| Before | After |
|---|---|
| ![Before: the highest share fills its bar](../screenshots/c105/transition-before-desktop.png) | ![After: a share fills its part of 0 to 100 %](../screenshots/c105/transition-after-desktop.png) |

On a phone: [before](../screenshots/c105/transition-before-phone.png), [after](../screenshots/c105/transition-after-phone.png). Shares run from 0 to 100 %. Every other measure says "Bars run from 0 to X, the highest value shown". Zero has no
bar, a missing value is "—", and example data that passed the input checks says "example: verified inputs". Numbers, units, colours, the table and the rules of comparison are unchanged. Checked with two, three and four countries at 1280, 820 and 390 pixels.
Consent, publication and access rules were not touched; the data are invented.

## 5. Windows and macOS

Hosted computers of GitHub, started by hand, six to eight minutes each ([workflow](../../.github/workflows/developer-tasks.yml), [run 51171210101](https://github.com/chrisjralexis/troposEVapp/actions/runs/51171210101) of `5e2d44d`, the content of this milestone; only texts and the way it is started changed afterwards). It is not a required check and costs nothing for a public repository.

| Tried from a clean copy | Windows (PowerShell) | macOS |
|---|---|---|
| Prerequisites, installation, build | Works | Works |
| Secrets, versions, documents, generated references, types | Works, after corrections | Works |
| Tests of the scripts and of ten workspaces, with the gateway against the real Core | Works, after corrections | Works, after corrections |
| Core: charging, isolation, Edge, API document | Works | Works |
| Each application alone, the Driver included; the whole demonstration with every link | Works | Works |
| Stop with Ctrl+C | **Not tested** | Works |
| Two browser test files, one of them with a gateway | Works, after corrections | Works, after corrections |

**Not tested:** the other Core and browser tests there, the PostgreSQL scripts, a desktop edition of Windows, and a person at either ([table](../handbook/04-local-setup.md#what-has-been-tried-on-which-system)).

## 6. Maintainability

The API document said what 14 of 361 operations answer. It now also does for the 14 operations of Tropos Edge: fields, units, what null means, closed lists. The test calls every one of them against real data and **refuses a field that the document does not describe**; three deliberate faults were
each caught. No behaviour changed. 333 operations remain. The [five steps](../handbook/05-development.md#describing-the-answers-of-an-area) are written down; next is `/v1/field`, then `/v1/energy`, one area for each pull request.

## 7. Security and container images

Scanned on 22 December 2026 with Trivy 0.76.2, high and critical findings. [First scan](https://github.com/chrisjralexis/troposEVapp/actions/runs/51167932944), [trial of an update](https://github.com/chrisjralexis/troposEVapp/actions/runs/51168508044), [look into the Tropos image](https://github.com/chrisjralexis/troposEVapp/actions/runs/51168935963).

| Image | Finding | Correction available | Needed before a change |
|---|---|---|---|
| **Tropos** (built from `main`) | 1 high: `CVE-2026-146838` in `libc6` 2.41-12+deb13u6 | **None from Debian.** It appeared in the scans on 22 December; rc.2 has it too | A Debian update, or an exception that REAP approves |
| HAProxy `haproxy:3.2-alpine@sha256:7c37838c41c055e5105217cd118c26274a698c00d4a68c0b26271277f25c6b61` | 3 high, all `CVE-2026-124747` in BusyBox 1.38.0-r9 (`busybox`, `busybox-binsh`, `ssl_client`) | In Alpine's packages (from r12), **in no published image**: the newest `3.2`, `3.3` and `3.4` Alpine images have it, and the Debian image has 52 high | Container smoke test, Edge entrance, rolling restart |
| ClamAV `clamav/clamav:stable@sha256:46eb6eaa5c37f92e472b9347090a5bb09f6d2ed57a0fce36af0843ddea98eddd` | The same 3 | The same: `1.5`, `1.4` and `stable_base` have it; the Debian image has 71 high and one critical | Scanner rehearsal: clean, infected, stopped, restarted |
| Traefik `traefik:v3.8@sha256:1b619d8d1a5b81c0669c88bb131d09e8fbf578f5105e6d4bc516121ef7db0a09` | The same 3 | The same | The version that the server really runs; TLS and routing on that server |

PostgreSQL `16-alpine` (32 high, 1 critical) is used in rehearsals only and never deployed.

- **BusyBox:** the flaw is in resuming an FTP download with `wget`. The start scripts of the HAProxy and ClamAV images do not call `wget`; Traefik was not looked at. In a trial, updating the three packages left **no** high or critical finding in any of the three images, and the programs still started. Nothing was adopted or published.
- **`libc6`:** the flaw is in converting characters for a language setting that uses the character set CP1255. The Tropos image contains that converter but no language settings at all, and Tropos selects none. This is an engineering assessment, **not an acceptance of the risk**.
- **npm:** after #63, no high or critical finding; three moderate ones remain in Expo's build tools. A clean npm audit says nothing about the images above.

The readiness record of rc.2 said that the Tropos image had no high finding. That was true of the scan of the morning, not of rc.2's own run; it is [corrected](c10.2-release-readiness.md#11-nomination-22-december-2026).

## 8. Staging: migration, rollback, rehearsal

The whole assessment is in the [release-readiness record, §12](c10.2-release-readiness.md#12-after-rc2-the-next-candidate). In short, on PostgreSQL 16 with synthetic data:

| Rehearsed | Result |
|---|---|
| rc.2 database with 144 tables and about 16,200 rows, then migrations `0090` and `0091` | Half a second; every earlier value unchanged |
| **Back without restoring:** rc.2 on the new database | Ready; its requests are answered |
| **Back with the backup** from before the migration | Identical; rc.2 runs on it |
| 30 reports (five sites) by rc.2 and by the new version, on the same database | Identical, apart from the time of the download and the digest over it |
| Start-up, pretend identity provider, restricted database logins, configuration, Field and Edge acceptance, scanner stopped (evidence stays locked), backup and restore | In CI, on every pull request of this milestone |

**Not rehearsed:** REAP's own provider, bucket, identity service, domain, certificates and e-mail. They do not exist yet.

## 9. What kind of evidence this is

| Kind | What there is |
|---|---|
| Automated tests | API, agent, applications and browser, in CI on every pull request ([§11](#11-pull-requests-commits-and-runs)) |
| Developer verification | Screens looked at on desktop and phone; rehearsals above. Done by the same automated process that wrote the change |
| Independent assurance | **None** for this milestone |
| Validation in the real world | **None:** no real gateway, vehicle, payment, country, customer or phone |

## 10. What only people can do

**Decisions of REAP** ([register](owner-action-register.md)):

1. **OA-C105-01:** the finding in `libc6`: wait for Debian, or approve an exception with an end date. No image can be published before.
2. **OA-42:** HAProxy, ClamAV and Traefik: wait for the publishers, let Tropos build images with the updated packages, or accept with an end date.
3. **OA-C105-02:** nominate `1.0.0-rc.3` ([recommendation](c10.2-release-readiness.md#12-after-rc2-the-next-candidate)).
4. Unchanged: a second administrator (OA-C9V-02), secret scanning (OA-03), publication of images (OA-24), and what staging needs (OA-09 to OA-14).

**Specialists:** a penetration test (OA-21); accessibility with real assistive technology (A20); phones (A21); an electrical engineer and real equipment in a laboratory for the Edge ([docs/100](../100-c9h-edge-laboratory-plan.md)); counsel for notices and
contracts; a developer from outside who tries the first day (OA-C104-01); a person on a Windows and a Mac desktop.

## 11. Pull requests, commits and runs

| Pull request | Checked commit, run | On `main`, run |
|---|---|---|
| #63 Dependencies: advisories of 22 December | `36d9055`, [51167401822](https://github.com/chrisjralexis/troposEVapp/actions/runs/51167401822): 11 of 11 | `853db2b`, [51171457731](https://github.com/chrisjralexis/troposEVapp/actions/runs/51171457731): 11 of 11 |
| #62 Edge | `34bc823`, [51171485439](https://github.com/chrisjralexis/troposEVapp/actions/runs/51171485439): 8 of 8 | `fe0d3a4`, [51176135773](https://github.com/chrisjralexis/troposEVapp/actions/runs/51176135773): 8 of 8 |
| #64 Transition; API document | `be88acc`, [51181271735](https://github.com/chrisjralexis/troposEVapp/actions/runs/51181271735): 8 of 8 | `18ee99a`, [51185758100](https://github.com/chrisjralexis/troposEVapp/actions/runs/51185758100). Awaited before #65 is merged |
| #65 Windows and macOS, staging assessment, this report | In the pull request | The prospective commit. See [00](../00-current-status.md) and the closing message |

In the run of #64: 1,273 API tests on PostgreSQL 16 and 1,243 in the embedded database, 313 browser tests in Chromium, 44 in Firefox, WebKit and phone emulation. No test passed only on a repeat. Two first runs failed, and neither was simply repeated: #62 on the advisories (corrected with #63), #64 on the figures that stayed for a moment
(reproduced, corrected, new test).
No test was removed or weakened, and no screenshot baseline was changed.
