# Decision needed: known weaknesses in the images (24 December 2026, C.11A; looked at again on 31 December 2026)

**DRAFT for REAP. Nothing is accepted, suppressed or published.** `deploy/trivyignore.yaml` is empty and the publication refuses the image. Only REAP can
change that. This page gives what is needed to decide; the history is in [c10.8-container-review](c10.8-container-review.md).

## 1. Fresh evidence

**Again on 31 December 2026: nothing has changed for the decision.** CI built the image from `main` (`daf0d5e`) and scanned it: `CVE-2026-146838` in `libc6` 2.41-12+deb13u6 is there, "affected", without a corrected version, and it is the only high finding. No critical one.
The build asked Debian for updates newer than the base and found none. Debian's tracker calls it minor and plans no security update of its own for Debian 13. So the finding is **not resolved and still applies**. The images of HAProxy, ClamAV and Traefik still have
BusyBox 1.38.0-r9; HAProxy has a newer image with the same finding. New: `npm audit` names 14 moderate findings (3 before) in the tools that build the Driver, all from `minimatch` and `glob` in Expo; none in the server's packages, none high.

The table is from 24 December. Trivy 0.76.2 with the list of 24 December 2026, 01:36 UTC, on the pinned images; `npm audit` on the lock file; `scripts/base-image-digests.mjs` against upstream.

| What | Finding | Correction available |
|---|---|---|
| **Tropos image** | 1 high: `CVE-2026-146838` in `libc6` 2.41-12+deb13u6 | **None for Debian 13.** Upstream corrected it after glibc 2.44; Debian calls it a minor issue and plans no security update of its own |
| **HAProxy, ClamAV** | 1 high in three packages each: `CVE-2026-124747` in BusyBox 1.38.0-r9 | Alpine package 1.38.0-r12; no newer upstream image has it |
| Base images | Node.js, distroless, Debian, HAProxy and ClamAV are the newest upstream | — |
| Server packages (npm) | None | — |
| Build tools (npm) | 3 moderate, one cause: `minimatch` in Expo | None that helps. They run on the developer's machine and are in no image |

## 2. `CVE-2026-146838`: how far it reaches here

**Published:** two functions that turn characters into bytes write past their buffer when the program works in the character set **CP1255**. Of the usual locales only
Yiddish (`yi_US`) uses it. Rated high (7.4), for an attacker who is on the machine already, and difficult to use.

**In our image, looked at and now checked at every build** (`scripts/verify-image.mjs`): no system locale is installed and none is chosen, so every program works in the plain
"C" set and cannot be switched to CP1255. There is no shell and no second user. Node.js converts text with its own library, not with these functions.

**Engineering assessment, not a decision:** the faulty path cannot be reached as the image is built and used. The scanner will go on reporting it, because it compares versions. This assessment was made with the
help of an AI from published descriptions; [Debian's own page](https://security-tracker.debian.org/tracker/CVE-2026-146838) could not be opened from here. **A security professional has to confirm it.**

| Choice | What it means | Fits when |
|---|---|---|
| **A. Wait for Debian** | Nothing to do; `base-image-digests` reports a new base. No date is known; it can take weeks | There is no server yet, which is the case today |
| **B. Exception with an end date** | REAP signs that the risk is accepted, for this finding only, for at most 90 days. The next candidate carries it in its source | The server is ready before Debian is |
| C. Another base system | Alpine has other code in this place, and its own open finding above. Everything would have to be tested again | Not advised |

**Recommendation:** A now. When everything else for the staging is ready, B, after a professional has confirmed §2. Do not lower the limit of the scanner for this: that would let the next finding pass too.

If REAP chooses B, this is the entry. It is **not** in the file, and only the person who signs may have it put there:

```yaml
- id: CVE-2026-146838
  statement: "Justification: needs a CP1255 locale; the image has no locale (checked by verify-image). Risk owner: <role at REAP>; approval: OA-C105-01 (<date>); confirmed by: <professional>"
  expired_at: <at most 90 days later>
```

## 3. `CVE-2026-124747`: BusyBox in the two images of others

Reported for `wget` when it continues a download over FTP. Tropos uses that `wget` once, over HTTP, inside the container. The corrected images can be built and are tested at every CI run (`scripts/patched-third-party.sh`).
**Choice (OA-42):** wait for new upstream images, or keep two corrected images in REAP's private registry and build them again whenever upstream changes. **Recommendation:** wait, and look again on the day of the deployment.

## 4. What stays closed until REAP decides

| Decision | Owner action | Blocks |
|---|---|---|
| `libc6`: wait or exception | OA-C105-01 | Publication of any image, and so a private staging |
| BusyBox: wait or own images | OA-42 | Nothing by itself: the check of the staging configuration accepts the pinned images. REAP should know about it |
| Publication of an image | OA-24 | Private staging |
| Independent security test | C.11 plan, [109](../109-independent-assessment-packages.md) | A customer pilot |

Sources: [Debian security tracker](https://security-tracker.debian.org/tracker/CVE-2026-146838), [announcement of the glibc project](https://www.openwall.com/lists/oss-security/2026/12/08/8), [Red Hat](https://bugzilla.redhat.com/show_bug.cgi?id=2594346), [Alpine image, issue 502](https://github.com/alpinelinux/docker-alpine/issues/502). All were read as search engines quote them.
