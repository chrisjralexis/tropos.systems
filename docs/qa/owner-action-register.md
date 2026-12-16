# Owner action register

Actions that only the owner (REAP) can take or approve. This is the single register: OA-01 to OA-23 were raised in C.8, OA-24 to OA-31 in C.9.0, OA-32 to OA-34 in C.9.1, OA-35 to OA-37 in C.9.2, OA-38 to OA-40 in C.9.3, and OA-41 onwards in C.9.4. **None of them has been done**: the software work never takes these steps on the owner's behalf.

The order to take them in is in the [dependency-based roadmap](../89-roadmap-c9-to-e.md). The plain-language hosting steps are in the [owner's guide](../90-owner-domain-and-hosting-guide.md).

| Id | Action | Why | Blocks | Suggested by |
|---|---|---|---|---|
| OA-01 | Approve the consolidation strategy ([79 §3](../79-release-manifest-and-consolidation.md#3-consolidation-and-merge-strategy-recommended)) | Merging into `main` | Release 1.0 | Start of C.9 |
| OA-02 | Approve closing stacked PRs #1–#25 after the merge (branches kept) | Housekeeping | — | After OA-01 |
| OA-03 | Decide repository visibility (recommend private) and enable secret scanning, push protection, Dependabot, private vulnerability reporting | Public repository exposure ([79 §8](../79-release-manifest-and-consolidation.md#8-public-repository-implications-and-governance)) | Commercial pilots | Before any pilot |
| OA-04 | Choose a licence or a proprietary notice | No licence today | Public release | Before C.9 |
| OA-05 | Trade-mark search and registration decision for "Tropos" | IP protection | Website, marketing | C.9 |
| OA-06 | Apply branch protection and required checks ([79 §5](../79-release-manifest-and-consolidation.md#5-required-checks-and-branch-protection-proposed-settings)) | Integration cannot read or set it | Release process | With OA-01 |
| OA-07 | Approve semantic versioning and tag `v1.0.0-rc.1` | Immutable release | Staging deploy | After OA-01 |
| OA-08 | Create GitHub Environments `staging` and `production` with reviewers | Manual deploys only | Deploys | C.9 |
| OA-09 | Choose and register the domain; choose the DNS provider | Hosts ([81](../81-domains-dns-and-website.md)) | Staging | C.9 |
| OA-10 | Choose the hosting provider and server for Dokploy | [80](../80-dokploy-staging-package.md) | Staging | C.9 |
| OA-11 | Choose the managed PostgreSQL provider; run `deploy/managed-db-setup.sql` | RLS-safe roles | Staging | C.9 |
| OA-12 | Choose object storage (private bucket, versioning) | Documents | Staging | C.9 |
| OA-13 | Choose the identity provider (OIDC, MFA) and register redirect URIs | Sign-in | Staging | C.9 |
| OA-14 | Approve the staging budget (C.9.1 reference scenario ≈ USD 93 per month, infrastructure only, [93 §4](../93-infrastructure-schedule-and-budget.md)) | Cost | Staging | C.9 |
| OA-15 | Counsel review: pilot agreement, privacy notice, terms, data consent wording | Legal | Live Energy pilot, website | C.9A |
| OA-16 | Decide whether to approve an AI pilot budget (illustrative USD 25–50 per month) and which provider | AI is off | AI pilot | C.10 |
| OA-17 | Name the AI governance lead ([84](../84-ai-governance.md)) | Approvals | AI features | C.10 |
| OA-18 | Approve prices and the billing approach ([88](../88-commercial-guide-and-cost-model.md)) | No prices are set | Paid customers | C.11 |
| OA-19 | Choose the transactional e-mail provider and sending domain (DEC-C6-01) | E-mail off | Invitations by e-mail | C.9 |
| OA-20 | Select pilot Energy clients and obtain Huawei northbound access ([87](../87-live-energy-pilot-package.md)) | Live data | Live Energy pilot | C.9A |
| OA-21 | Commission an independent penetration test ([security report §5](c8-security-disclosure-assurance.md#5-penetration-test-scope-and-checklist-for-an-independent-tester)) | Independent assurance | Production | Before production |
| OA-22 | Approve a disclosure methodology and thresholds with a statistics authority (DEC-C5-01) | Institutional reporting | Cross-product reporting | D |
| OA-23 | Decide on drone inspection services (licensed operator, permissions) ([86](../86-uav-and-digital-twin-roadmap.md)) | UAV roadmap | U1 | After commissioning |
| OA-24 | Approve the image publication workflow (C.9.1: actions now pinned to reviewed SHAs, scanner pinned by digest, dry run by default): create the `release` environment with reviewers, keep the GHCR package private ([79 §7](../79-release-manifest-and-consolidation.md)) | Immutable, scanned images (C9-DEP-04) | Staging deploy from a registry | With OA-07 |
| OA-25 | Approve CODEOWNERS (proposed in [79](../79-release-manifest-and-consolidation.md)) and name the reviewers for `deploy/`, `database/migrations/`, security and AI code | Review of sensitive changes | Branch protection | With OA-06 |
| OA-26 | Decide on publishing the corporate website: approved text (counsel), domain, `SITE_PUBLISH=yes` build, enquiry route (none today) | Website is built not for publication | Public presence | After OA-09, OA-15 |
| OA-27 | Name the incident owner and deputy, the alert destination and out-of-hours contact ([90](../90-owner-domain-and-hosting-guide.md#incident-response-minimum-before-any-pilot)) | Incident response | Any pilot | Before staging acceptance |
| OA-28 | Commission a manual accessibility review (screen reader, keyboard only) of the pilot screens (C9-A11Y-01) | Automated checks are not conformance | Pilot sign-off | Before pilot |
| OA-29 | If the pilot portfolio includes Solis, Sungrow, Growatt or Sigenergy equipment, obtain the vendor's official API documentation and account terms | These integrations are only planned | Those sites in a live pilot | C.9A |
| OA-30 | Validate the commercial scenario assumptions ([88](../88-commercial-guide-and-cost-model.md)) with REAP's own cost data, kept **outside** the public repository | Planning figures only | Pricing decision (OA-18) | Before OA-18 |
| OA-31 | Record approval (or refusal) to switch on the Anthropic adapter for a named pilot: model, monthly budget, data classes; then set `AI_EXTERNAL_APPROVED=yes` only in that environment | Adapter built, off | AI pilot | With OA-16, OA-17 |
| ~~OA-32~~ | **Superseded in C.9.2.** Option B was implemented (a distroless base), and none of the 9 findings remains. No exception decision is needed. The one remaining HIGH (glibc) has an upstream fix; the digest refresh is engineering work (A14), not an exception | — | — | — |
| OA-33 | Run Tropos on a **dedicated** Dokploy host (no other projects on its Docker network) | Forged forwarding headers from neighbouring containers (C91-DEP-06) | Staging acceptance | With OA-10 |
| OA-34 | Approve the e-mail DNS records (SPF, DKIM, DMARC) and the single test invitation to a REAP mailbox ([94 §5](../94-identity-and-email-activation.md)) | No live e-mail without approval | E-mail invitations | With OA-19 |
| OA-35 | Supply the Driver build inputs: the Expo (EAS) account, Apple Developer and Google Play accounts, the App Store Connect app id, and the staging API host for `eas.json` (`validate-native-config.mjs --release` must pass) | No native build or device test yet (DRV-C92-01) | Driver beta (D.2) | Parallel with C.9.3 |
| OA-36 | Decide the host revenue-share policy (DEC-C92-01): basis, settlement period, disputed sessions, tax, agreement template | Settlement must not encode a guess | Host revenue-share onboarding (B1) | Before D.1 commercial use |
| OA-37 | Sign off staging acceptance (S1–S12, recovery and rollback drills, open findings) ([C.9.3 plan](c9.3-deployment-execution-plan.md)) | Evidence-based acceptance | Pilot onboarding (C.9A) | End of C.9.3 |
| OA-38 | Work through the **owner acceptance checklist** in the browser and sign it ([guide](c9.3-owner-browser-testing-guide.md), [checklist](c9.3-owner-acceptance-checklist.md)) | Owner validation of the software before any cloud spend | Confidence to approve Gate B | Now (no cost) |
| OA-39 | Choose the **staging access control** in front of sign-in: an IP allow-list for REAP's addresses, or an identity-aware proxy ([C.9.3 plan §5](c9.3-deployment-execution-plan.md#5-c93-additions-two-replicas-patched-image-access-control)) | Staging is private | Staging go-live | With OA-10 |
| OA-40 | At the first image publication, confirm the GHCR package `tropos` is **private** (the workflow refuses a public package and checks again after the push) ([evidence §4](c9.3-runtime-and-release-evidence.md#4-release-publication-and-intellectual-property-protection-c932)) | IP protection | Publication | With OA-24 |
| OA-41 | Choose the release-history option: keep history, squash-merge the approved release into `main` (recommended, after OA-03 and OA-01), or a separate clean repository ([governance §3–5](c9.4-repository-governance.md#5-owner-approval-package-oa-41)) | Owner-controlled history; no rewrite without approval | OA-01 merge method | Now |
| OA-42 | Decide whether Tropos maintains derived ClamAV and Traefik images (Alpine package upgrades) or waits for upstream and rescans at VM build ([C.9.4 security §2](c9.4-security-and-infrastructure.md#2-third-party-images-scanned-10-december-2026-trivy-high-and-critical-only)) | Remaining fixable HIGH findings in third-party images | Staging acceptance (OA-37) | Before Gate C |
| OA-C96-01 | Approve REAP's legacy-attestation policy: minimum gap between in-service date and registration, which documents count as "records on file", whether *incomplete* attestations may appear in customer reports ([C.9.6 assurance §1](c9.6-assurance.md)) | Defaults are conservative (two people, before registration, no planned facilities) | Energy pilot with REAP's existing facilities | Before pilot |
| OA-C96-02 | Approve (or not) a procedure for orphaned-object deletion and whether a scheduled **dry run** may alert platform administrators; destructive automation stays off ([C.9.6 assurance §2](c9.6-assurance.md)) | Storage hygiene in staging | Staging operations | Before Gate C |
| OA-C96-03 | Allow `metris.energy` and other competitor sites in the development environment's network policy if primary-source benchmarking is wanted ([benchmark §1](c9.6-competitive-benchmark.md)) | Metris findings rest on secondary sources | Commercial positioning | Can wait |
| OA-C961-01 | Approve the correction procedure for a facility wrongly recorded as *registered as planned*: the flag is permanent by design (0062), so a mistake is corrected by a reviewed database change with a written reason, not in the interface ([C.9.6.1 report §2](c9.6.1-report.md#2-findings-c961-01-to-c961-12)) | Without it, a wrongly flagged facility can only be commissioned through a full record | Energy pilot | Before pilot |
| OA-C961-02 | Verify that the chosen S3-compatible provider refuses a DELETE whose `If-Match` ETag does not match (HTTP 412), then set `S3_CONDITIONAL_DELETE=if-match`; until then orphan deletion on S3 stays refused (dry runs and reviews work) | Deletion bound to object identity (C961-05) | Storage hygiene in staging | Before Gate C |
| OA-C961-03 | Confirm REAP's commissioning acceptance policy: whether any checklist item may be accepted as *not tested* with a justification (0062 refuses acceptance with failed or untested items), and which evidence documents a reviewer must see | Defaults are strict; no REAP policy is invented | Energy pilot | Before pilot |

## Prioritised checklist (C.9.4)

The checklist gives no prices: the costs are in [93](../93-infrastructure-schedule-and-budget.md). The merge and release sequence is in [79 §12](../79-release-manifest-and-consolidation.md#12-exact-merge-and-release-sequence-c92-supersedes-10), and the deployment steps are in the [C.9.3 plan](c9.3-deployment-execution-plan.md).

| Priority | Actions | Unblocks |
|---|---|---|
| **0. Now, no cost** | OA-38 owner browser acceptance ([C.9.4 package](c9.4-owner-acceptance-package.md)) · **OA-03 make the repository private** · OA-41 release-history option | Owner confidence; IP protection; a clean `main` |
| **1. Immediate (Gate B)** | In this order:<br>1. OA-25 CODEOWNERS and OA-06 branch protection;<br>2. review of PR #26;<br>3. OA-01 merge (method per OA-41);<br>4. OA-07 tag `v1.0.0-rc.1`;<br>5. OA-24 image publication (A14 resolved: patched build), with OA-40;<br>6. OA-02 close superseded PRs.<br><br>Also: OA-03 repository visibility and scanning | An immutable, scanned image that staging can run |
| **2. Before staging (Gate C)** | OA-42 third-party image approach · OA-09 domain and DNS · OA-10, OA-33 VM provider and a dedicated Dokploy host · OA-11 managed PostgreSQL (with its CA certificate) · OA-12 bucket · OA-13 identity provider · OA-14 budget · OA-27 incident owner · OA-08 GitHub environments · OA-39 staging access control · then OA-37 acceptance sign-off | Staging deployment and acceptance |
| **3. Before any pilot** | OA-35 Driver build inputs (parallel) · OA-15 counsel review · OA-19, OA-34 e-mail · OA-20 pilot clients and Huawei access · OA-28 manual accessibility review · OA-29 other vendors' documentation (if needed) | Live Energy pilot (C.9A) |
| **4. Before commercial use** | OA-36 host revenue-share policy · OA-04 licence · OA-05 trade mark · OA-18, OA-30 pricing · OA-21 penetration test · OA-26 website publication | Paid customers and production |
| **5. Can wait** | OA-16, OA-17, OA-31 AI pilot · OA-22 disclosure methodology · OA-23 drones | C.10, Phase D |
