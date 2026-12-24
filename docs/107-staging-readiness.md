# 107 · What stands between 1.0.0-rc.5 and a private staging system

23 December 2026. One list, from the [owner register](qa/owner-action-register.md), the [staging runbook](qa/c9r-staging-runbook.md#5-private-staging-deployment-procedure-c3) and the
[Dokploy package](80-dokploy-staging-package.md). **The way itself, on one page for a developer who does not know Tropos: [110](110-private-staging-one-page.md).** This page says what is done and what is missing. **Nothing of the platform is provisioned, published or deployed.** (The corporate website is online since 24 December 2026. It is a separate thing and proves nothing here.) `1.0.0-rc.5` is set and has no tag yet ([nomination](qa/c10.2-release-readiness.md#17-nomination-of-100-rc5)); the last tag is `v1.0.0-rc.4` at `a1ce372` ([evidence](qa/c10.2-release-readiness.md#16-nomination-of-100-rc4)).

| Part | Done | Open |
|---|---:|---:|
| [1. Software](#1-software-done) | 17 | 0 |
| [2. Decisions of the owner](#2-decisions-of-the-owner) | 2 | 7 |
| [3. Accounts](#3-accounts-and-access) | 1 | 7 |
| [4. Infrastructure](#4-infrastructure) | 0 | 10 |
| [5. Checks on the staging system](#5-checks-on-the-staging-system-itself) | 0 | 9 |
| [6. Outside validation](#6-validation-by-others) | 0 | 7 |

No amount is spent without the owner's approval. The only estimate is in [93](93-infrastructure-schedule-and-budget.md).

## 1. Software: done

Done means: built, and tested with synthetic data by the developer. The evidence for the exact commit is in the pull request that sets the version.

| # | What | Evidence |
|---|---|---|
| 1 | Version, manifest, API document, `/v1/meta` and notes agree | `scripts/check-versions.mjs`, in every CI run |
| 2 | Eight required checks | [Inventory](../release/required-checks.json) |
| 3 | Android and iOS compile, unsigned | Workflow "Native build" |
| 4 | Start on Windows; developer commands on Windows and macOS | Workflows "Windows start-up", "Developer tasks on Windows and macOS" |
| 5 | Image: no shell, no package manager, not run as administrator; started with worker, web servers and the way in for gateways | CI, container jobs |
| 6 | Upgrade from rc.4 with data that rc.4 made; 82 migrations. Earlier: from rc.3 and rc.2 | [114](114-upgrade-from-rc4.md); [Readiness §16](qa/c10.2-release-readiness.md#16-nomination-of-100-rc4), [§15](qa/c10.2-release-readiness.md#15-nomination-of-100-rc3) |
| 7 | Backup and restore on a **new** server and bucket: every table compared by content, every file by its hash | `scripts/staging-rehearsal.mjs recover`, in CI; [58 §3](58-operations-runbook.md) |
| 8 | Sign-in through an identity provider (a simulated one), invitations | CI, container and browser jobs |
| 9 | Uploads stay locked until the scanner answers; the scanner stopped | CI, scanner job |
| 10 | Separate database roles; encrypted connection to the database is required | CI; `deploy/managed-db-setup.sql` |
| 11 | A check of the staging settings before the start: missing, contradictory, unsafe, or replaced by a variable of the shell | `scripts/check-deploy.mjs` |
| 12 | Field and the way in for gateways, off unless chosen | [103](103-field-edge-staging-package.md) |
| 13 | The way back, with its limits; an image that would show a closed facility as operating is refused by the database | [42](42-deployment.md#from-100-rc3-back-to-100-rc2-only-after-a-decision) |
| 14 | Two API copies, restarted one after the other without a failed request | Repeated with the exact rc.3 on 23 December 2026: 1,314 requests, none failed. Since C.10.8 part of CI |
| 15 | The staging files with their **real settings** on one machine: encrypted database, storage and sign-in, reverse proxy, scanner, gateway | `scripts/staging-rehearsal.mjs`, in CI since C.10.8 |
| 16 | One command for the acceptance tests S1 to S19 and their evidence | `scripts/staging-acceptance.mjs`, [80 §10](80-dokploy-staging-package.md#10-staging-acceptance-tests) |
| 17 | Twelve failures, from the database to a half-finished migration: what people notice and what comes back by itself | `scripts/staging-rehearsal.mjs faults`; [58 §7](58-operations-runbook.md) |

**Off on purpose:** payments, external AI, manufacturer connections, equipment control, reports across customers, deletion of stored files.

## 2. Decisions of the owner

| | Decision | Reference |
|---|---|---|
| ☑ | A next candidate, `1.0.0-rc.4`: the Node.js of rc.3 is behind a security release ([review](security/c10.8-container-review.md)), and rc.3 has errors in figures and imports ([notes](../release/notes/v1.0.0-rc.4.md#why-not-rc3)) | OA-C108-01 |
| ☑ | The tag `v1.0.0-rc.4`, on `a1ce372` | OA-C108A-02 |
| ☐ | The tag `v1.0.0-rc.5`, on the exact commit | OA-C11A-01 |
| ☐ | `libc6`: wait for Debian, or an exception with an end date. **An exception has to be in the tagged source.** Debian plans no update of its own for it, so waiting can take weeks ([review §5](security/c10.8-container-review.md#5-looked-at-again-23-december-2026-evening-c109)) | OA-C105-01 |
| ☐ | HAProxy, ClamAV, Traefik: wait, or images of our own with Alpine's correction | OA-42, OA-C9R-01 |
| ☐ | Publish the image, in a private package | OA-24, OA-40 |
| ☐ | The staging budget | OA-14 |
| ☐ | Who may reach staging: a list of addresses, or a sign-in in front | OA-39 |
| ☐ | Who answers an incident, and who is the deputy | OA-27 |

## 3. Accounts and access

REAP owns every account, with two-step sign-in and a second person who can get in.

| | Account | Reference |
|---|---|---|
| ☑ | GitHub, with protected `main` and release tags | OA-C9V-01 |
| ☐ | A second administrator for GitHub | OA-C9V-02 |
| ☐ | Domain and DNS | OA-09 |
| ☐ | Server | OA-10, OA-33 |
| ☐ | Managed PostgreSQL 16 | OA-11 |
| ☐ | Object storage | OA-12 |
| ☐ | Identity provider with two-step sign-in | OA-13 |
| ☐ | GitHub environments `release` and `staging`, with the people who approve | OA-08, OA-24 |

E-mail is not needed for the first private staging: `MAIL_PROVIDER=off` (OA-19 later).

## 4. Infrastructure

Prepared by engineering with the accounts of part 3; the steps are in the [runbook](qa/c9r-staging-runbook.md#5-private-staging-deployment-procedure-c3).

| | What | Depends on |
|---|---|---|
| ☐ | Server of its own, updated, sign-in with keys only, 80 and 443 open | Server |
| ☐ | Dokploy, private network | Server |
| ☐ | Database roles, encrypted connection checked | PostgreSQL |
| ☐ | Private bucket with versions that accepts the request for encryption ([78 §1](78-staging-setup-guide.md#1-infrastructure-requirements)); whether it refuses a deletion with an old mark (OA-C961-02) | Storage |
| ☐ | Application at the identity provider, addresses to return to | Identity provider, domain |
| ☐ | Names and certificates for Operations, Energy, Transition; Field and gateways only if chosen | Domain |
| ☐ | Secrets in the server's store, never in the repository | All |
| ☐ | Published image, named by its digest | `libc6`, the publication (part 2) |
| ☐ | Migration, start, first administrator | All above |
| ☐ | Watch from outside, alerts, daily copies to a second place | OA-27 |

## 5. Checks on the staging system itself

These can only be done there. Most of them were rehearsed with containers and simulated services; that does not replace them.

| | Check | Reference |
|---|---|---|
| ☐ | Acceptance tests S1 to S19, with synthetic organisations | [80 §10](80-dokploy-staging-package.md#10-staging-acceptance-tests) |
| ☐ | Restore the provider's copy into a second database and verify it | [80 §8](80-dokploy-staging-package.md#8-backup-restore-and-rollback) |
| ☐ | The way back: a restore. There is no earlier deployed version, and rc.2 is not one to go back to | [42](42-deployment.md#from-100-rc3-back-to-100-rc2-only-after-a-decision) |
| ☐ | Sign-in and two-step sign-in with the real identity provider | [94](94-identity-and-email-activation.md) |
| ☐ | The scanner's image on the server: scanned again, test file refused | OA-C9R-01 |
| ☐ | Restart of one API copy after the other, without interruption | `scripts/rolling-restart.sh` |
| ☐ | Alert received by a person | OA-27 |
| ☐ | Load on the real server | [93 §2](93-infrastructure-schedule-and-budget.md) |
| ☐ | Signed acceptance | OA-37 |

## 6. Validation by others

Not needed to start a private staging with synthetic data. Needed before customers, and staging is where most of it is done.

| | What | Reference |
|---|---|---|
| ☐ | A developer who has never seen Tropos does the first day | OA-C104-01, [109 §1](109-independent-assessment-packages.md#1--a-new-developer) |
| ☐ | Independent review and penetration test | OA-21, [109 §2](109-independent-assessment-packages.md#2--penetration-test) |
| ☐ | Screen reader and keyboard, by a person | OA-28, [109 §3](109-independent-assessment-packages.md#3--accessibility-review) |
| ☐ | Driver and Field on real phones | OA-35, [104](104-mobile-readiness.md) |
| ☐ | Engineering review of what the Energy Copilot may say | OA-C10-01 |
| ☐ | Gateway with real equipment on a bench | OA-C9H-02 |
| ☐ | Contracts, privacy notice, retention periods | OA-15, OA-C963-02, [108](108-first-pilot-review-package.md) |

## 7. Order

Every step with who does it, what it needs first and when it is done: [111 §6](111-developer-takeover-package.md#6-the-way-to-private-staging-in-order). In short:

1. The tag (part 2): done.
2. Accounts and the budget (parts 2 and 3). They take the longest and need no software.
3. When the server is ready: scan all images again. If Debian has not corrected `libc6` by then, decide on it.
4. Publish the image.
5. Parts 4 and 5.
6. Part 6, then the [prerequisites of a pilot](handbook/13-launch-prerequisites.md).
