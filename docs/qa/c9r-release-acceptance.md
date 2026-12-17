# Phase C.9R · Release acceptance, security closure and private staging readiness

**Release candidate:** 1.0.0-rc.1 on `release/1.0` (draft PR #26 → `main`, **not merged**). **Started from:**
`b8fa2b0` (verified: 320 ahead of `main`, 0 behind, CI 6/6 green). **Final functional build:** `ae1d699` (visual
evidence and samples captured from it; `/v1/meta` build = `ae1d699`). Later commits are documentation and evidence.
**Migrations added:** 0066 (evidence disposal authority), 0067 (report customer notices); both additive.

Nothing was merged, tagged, published, deployed, bought or sent. No customer was contacted; no integration, payment,
AI or equipment control was activated; no security exception or policy was approved on REAP's behalf. All data is
synthetic.

## 1. Deliverables index

| # | Deliverable | Where |
|---|---|---|
| 1 | Verified repository baseline | §2 |
| 2 | RC-01 to RC-10 remediation register | §3 |
| 3 | Security and deployment blocker register | §4 |
| 4 | ClamAV candidate verification evidence | §5 |
| 5 | Report confidentiality assurance | §3 RC-02..04, §6 |
| 6 | Evidence-disposal privilege assurance | §3 RC-01; [evidence-retention.md](../security/evidence-retention.md) |
| 7 | Maintenance accuracy and recurrence assessment | §3 RC-05/06 |
| 8 | Portfolio scalability assessment | §7 |
| 9 | Storage recovery and residual-risk assessment | §3 RC-08 |
| 10 | Release candidate manifest | [79 §16](../79-release-manifest-and-consolidation.md#16-c9r-authoritative-release-candidate-manifest) |
| 11 | Repository protection and consolidation instructions | [runbook §1–3](c9r-staging-runbook.md) |
| 12 | Private staging deployment runbook | [runbook §4–6, §8](c9r-staging-runbook.md#5-private-staging-deployment-procedure-c3) |
| 13 | Infrastructure budget scenarios | [runbook §7](c9r-staging-runbook.md#7-infrastructure-budget-scenarios-c4--usd-per-month-infrastructure-only-before-tax) |
| 14 | Secrets and environment configuration register | [runbook §4, §9](c9r-staging-runbook.md#9-secrets-and-access-register-c6) |
| 15 | Backup and disaster recovery assessment | [runbook §10](c9r-staging-runbook.md#10-backup-and-disaster-recovery-d1-d2); §8 |
| 16 | Incident response and monitoring package | [runbook §11–12](c9r-staging-runbook.md#11-minimum-monitoring-plan-d3) |
| 17 | Proposed professional report approval matrix | [owner policies §1](c9r-owner-policies-draft.md#1-professional-report-approval-matrix-rc-09-oa-c963-01) |
| 18 | Proposed commissioning acceptance policy | [owner policies §2](c9r-owner-policies-draft.md#2-commissioning-acceptance-policy-oa-c961-03) |
| 19 | Proposed evidence and report retention policy | [owner policies §3](c9r-owner-policies-draft.md#3-evidence-and-report-retention-oa-c963-02) |
| 20 | Proposed service-level framework | [owner policies §4](c9r-owner-policies-draft.md#4-service-level-framework-oa-c963-03) |
| 21 | Energy pilot onboarding package | [pilot pack §1–5](c9r-energy-pilot-pack.md) |
| 22 | Fourteen-day reconciliation template | [docs/pilot/fourteen-day-reconciliation-template.csv](../pilot/fourteen-day-reconciliation-template.csv) |
| 23 | Commercial offering and unit economics assumptions | [pilot pack §8–9](c9r-energy-pilot-pack.md#8-proposed-offerings-and-unit-economics-g1-g2); [assumptions CSV](../pilot/unit-economics-assumptions.csv) |
| 24 | Owner acceptance checklist | §14 |
| 25 | Updated Experience Centre | "Release candidate 1.0.0-rc.1 (C.9R)" section |
| 26 | Actual acceptance workflow results | §9 |
| 27 | Bounded visual evidence | §10; [docs/screenshots/c9r/](../screenshots/c9r/manifest.json) |
| 28 | Final repository checkpoint and CI results | §11 |
| 29 | Consolidated owner decision register | §12; [owner action register](owner-action-register.md) |
| 30 | Recommended next phase | §13 |

## 2. Verified baseline

`b8fa2b0` was the head of `origin/release/1.0` at the start (17 Dec 2026); 320 commits ahead of `main`, 0 behind;
CI run 49882258930 6/6 success; 65 migrations; 316 OpenAPI operations. No work had been pushed since.

## 3. RC-01 to RC-10

| ID | Reproduction | Root cause | Correction | Verification | Residual risk / owner decision | Status |
|---|---|---|---|---|---|---|
| **RC-01** Evidence disposal authority (High) | **Confirmed** on PostgreSQL 16 as the non-superuser `tropos_app`: setting `tropos.evidence_disposal` and `_reason` soft-deleted retained commissioning evidence | Custom session settings, which any role can set, were the authority | **0066:** session-setting route removed; only `tropos_dispose_evidence()` (SECURITY DEFINER, pinned `search_path`, EXECUTE only for `tropos_evidence_custodian`, and refused unless the *login* has been granted that role with USAGE). Needs an authorisation reference, a reason (≥10), two distinct people, same organisation; permanent `evidence_disposal_authorisations` row (with the database login) and `evidence_disposals` row; bytes, identity and classification still fixed; hard delete still refused; `tropos_app` can no longer write disposal log rows | `c9r-evidence-disposal` (6 tests, PGlite + PostgreSQL 16 incl. a separate custodian login), updated `c963-report-hardening`, `c96-commissioning-integrity`; no source file calls the function (tested). A PostgreSQL 16 subtlety found and handled: the role's creator holds an implicit ADMIN grant that counts as MEMBER, so the check uses USAGE | The application's login owns the schema (it runs migrations), so that credential can still change the database directly; separating the runtime login from the migration owner is recommended (B40). Retention periods: OA-C963-02 | **Resolved** (residual recorded) |
| **RC-02** Acknowledgement semantics (Medium) | Wording reviewed: API said "received and accepted", UI said "acknowledgement of receipt" | Wording implied more than the record shows | API and UI now say: an explicit decision recorded against the exact stored revision, format and variant; **does not show the document was read in full; not an engineering approval**. One decision per person (unique), permanent; disputes need a note. No read tracking was added | `c9r-report-confidentiality` RC-02 test; e2e | None | **Resolved** |
| **RC-03** Free-text confidentiality (High) | **Confirmed:** correction and withdrawal reasons and other customers' acknowledgement notes reached every viewer, including restricted ones; the correction reason was copied into the audit log readable by a customer organisation administrator | No classification of free text | Deterministic classification (**0067**): reasons and review notes **internal** (report staff only); `energy_report_notices` = customer-facing text written deliberately, shown to viewers with financial visibility, never to restricted viewers; restricted viewers get the standard status sentence; acknowledgement notes visible to author, staff and financial viewers (`noteWithheld` otherwise); audit log no longer copies the reason. No automatic text detection is claimed | `c9r-report-confidentiality` (list, detail, revision history, acknowledgements, audit, status endpoint, another tenant, revoked user); e2e Journey 5–6 | Customer notices are still free text written by staff: guidance in the UI. Existing rows: older reasons simply become staff-only (no migration of data needed) | **Resolved** |
| **RC-04** Withdrawn / superseded presentation (Medium–High) | Original artifacts carry their issue-time status; the UI showed only the latest revision and could not open earlier ones | Current status lived only in metadata | Each superseded or withdrawn-after-issue revision carries a status sentence (date, replacement, "do not rely on it"); the revision table shows it and offers **"Open original (superseded/withdrawn)"**; new authenticated `GET /v1/energy/report-revisions/{id}/status` returns current state, current issued revision, notices and the original artifact digests, with the statement that a copy downloaded earlier **cannot be changed remotely**. Originals are never modified; no public verification service | `c9r-report-confidentiality` RC-04; e2e; screenshots `energy-report-superseded-*` | A downloaded PDF/print cannot show later status; owner may decide on a public verification service later (not built) | **Resolved** |
| **RC-05** Equipment identity in recurrence (Medium) | **Confirmed** by code: key `site|manufacturer model` merged identical inverters | Model description used as identity | Recurrence keyed by device id (serial shown); model families reported separately as `modelFamilies` (distinct units counted); corrective work without equipment counted, not dropped | `c9r-maintenance-accuracy` (three identical inverters; repeats on one unit; separate units; no equipment) on PGlite and PostgreSQL 16 | None | **Resolved** |
| **RC-06** Reporting windows (Medium) | **Confirmed:** "180-day" recurrence counted active work of any age; completion figures covered whatever the fetch returned, including old work merely updated recently | Window not applied per metric | Stated bases returned in `windows`: outstanding = all active work; recurrence = corrective work **created** in 180 days (cancelled excluded); completion = completed in 180 days by default or the requested period (fetch extends back for an explicit `completedFrom`); `activeOlderThanWindow` counted separately; facility-local dates; the default window is disclosed as not complete history | `c9r-maintenance-accuracy` (records older than 180 days, open/completed/cancelled/reopened, local-midnight boundary, missing completion times) | None | **Resolved** |
| **RC-07** Scalability (Medium) | Measured (§7) | Site filters applied in application code after reading all sites | Organisation/portfolio/facility filters moved into SQL; per-site permissions applied before work orders are read. No index added: plans show 1.2 ms for a single facility among 20,000 work orders | `c9r-maintenance-scale` (gated benchmark); totals, page size and stable sort asserted at each size | Envelope in §7; expansion path: SQL aggregation and pagination, index on `work_orders(energy_site_id, state)` beyond ~50,000 work orders in the window | **Assessed; bounded improvement made** |
| **RC-08** Frozen-executor storage risk (Medium–High) | Reassessed: S3 requests abort after 60 s client-side, but a request already sent cannot be recalled; a process paused after the lease check can still delete late | Inherent to external object stores without server-side fencing tokens | **Destructive reconciliation is now off by default outside development and test** (`STORAGE_RECONCILE_DESTRUCTIVE`, staging compose sets `disabled`); dry runs, reviews, per-key ledger and inspection-only recovery unchanged; S3 still also needs verified conditional delete; no automatic retry of ambiguous deletes | `c961-storage-reconcile` (2 new tests: defaults, refusal with the object kept) | Accepted for the pilot: orphan deletion is not needed for staging or the pilot | **Mitigated; destructive path disabled** |
| **RC-09** Professional approval policy (High before formal issue) | Owner decision missing | — | Proposed matrix separating software permission, delegation, competence, statutory authority and regulatory approval; minimum software extension specified (B36) | [owner policies §1](c9r-owner-policies-draft.md#1-professional-report-approval-matrix-rc-09-oa-c963-01) | OA-C963-01 | **Prepared, awaiting owner** |
| **RC-10** Malware scanner (High) | Re-scanned and rehearsed (§5) | Pinned image had 7 fixable HIGH; no CI job ever started ClamAV | New CI job **Malware scanner rehearsal** runs the exact candidate digest; candidate adopted as the staging compose default; fake scanner made EICAR-faithful | §5 | Staging acceptance of the scanner: Gate C | **Resolved in the release branch; staging acceptance pending** |

## 4. Security and deployment blocker register

| Item | Status | Blocks |
|---|---|---|
| ClamAV image | Candidate rehearsed and adopted (§5); scanner acceptance in staging pending | Gate C sign-off only |
| Repository public, no CODEOWNERS, no rulesets | Owner actions OA-03, OA-25, OA-06 | Merge (Gate B) |
| Identity provider, e-mail provider, hosting, database, bucket, domain | Not chosen | Staging (Gate C) |
| Independent penetration test | Not done; scope §6 | Pilot production / production |
| Professional approval matrix, retention policy | Drafts only | Formal pilot issuance (Gate P) |
| Runtime login owns the schema | Recommendation B40 | Production hardening |
| Dependency advisories | 6 moderate, all in the Driver mobile toolchain (`expo`/`@expo/fingerprint`/`minimatch`; `react-native-svg`/`css-select`/`css-what`): not in the server image or web bundles; the only "fix" is a semver-major downgrade | None (record; revisit on the next Expo upgrade) |
| Third-party images (Trivy 0.76.2, DB 17 Dec 2026 01:08 UTC, linux/amd64) | HAProxy `3.2-alpine@sha256:7c37838c…` 0 HIGH/CRIT · ClamAV candidate `@sha256:46eb6eaa…` 0 · Traefik `v3.8` (Dokploy-managed, resolved `@sha256:941d9c39…`) **2 HIGH** in `golang.org/x/net` (fixed in 0.64.0; Traefik release needed) · rehearsal PostgreSQL `16-alpine@sha256:a0aa83bb…` 31 HIGH + 1 CRITICAL, all fixable — **rehearsal only, never deployed** (managed PostgreSQL is used) | Traefik: record the Dokploy digest at VM build and rescan (OA-42 remains for Traefik) |
| CI-C9R-01 Firefox Transition first-navigation timeout | Intermittent; recurred on `e337c06` (seen first in C.9.6.1); cause unproven; Transition unchanged in C.9R | Required-check reliability (Gate B): investigate with a local Firefox and the trace before branch protection is switched on |
| Tropos application image | Built and scanned in CI (container job, report-only); release workflow blocks HIGH/CRITICAL | — |

Image scanning alone does not establish security compliance.

## 5. ClamAV candidate verification (RC-10)

| Check | Result | Evidence |
|---|---|---|
| Digest exists | `clamav/clamav@sha256:46eb6eaa5c37f92e472b9347090a5bb09f6d2ed57a0fce36af0843ddea98eddd` pulled | CI job log |
| Platform | linux/amd64, Alpine 3.25.0, created 2026-12-14T01:47:02Z | `docker image inspect`, Trivy metadata |
| Vulnerabilities (latest DB, 17 Dec 2026 01:08 UTC) | 0 HIGH, 0 CRITICAL (previous pinned digest: 7 HIGH, all fixable) | Trivy 0.76.2 remote scan |
| Engine and signatures | ClamAV 1.5.5; database 28210 (13 Dec) at start, 3.9 days old; 28213 (16 Dec) after restart | `VERSION` via clamd |
| Readiness | clamd answered PING after 12.2 s; restart ready after 9.0 s | `scripts/clamd-wait.mjs` |
| EICAR detection | `Eicar-Test-Signature` FOUND | live test |
| Clean file | OK | live test |
| Application lifecycle | clean upload stored; EICAR upload rejected (422), object deleted, security event raised | live test through the API |
| Scanner unavailable | upload stays quarantined, download refused (409); with the container stopped too | live tests (`CLAMAV_LIVE_EXPECT=down`) |
| Temporary failure and recovery | retry job settles the quarantined file once the scanner returns | live test |
| Resources | ≈ 956 MiB memory loaded, CPU idle ≈ 0 %; healthy, 0 restarts, no OOM (3 GiB limit) | `docker stats`, `docker inspect` |
| Finding | The EICAR string **embedded after other bytes** is not flagged (correct per the EICAR standard). The earlier fake scanner matched it anywhere; the fake and tests now require the standard test file | live test log `CLAMAV-EICAR-EMBEDDED clean` |

CI job: run 49971940456, job "Malware scanner rehearsal" (first attempt on `7c0b8b1` failed because of the test file
above; fixed in `da63d52`, then passed). It runs on every CI run (~3–4 minutes, in parallel).

## 6. Security assurance summary (A3, A4, A5)

**Authentication and sessions (software-side, mock IdP):** IdP tokens mapped by subject; MFA required for privileged
roles; forged and wrong-issuer tokens rejected; refresh rotation with replay revoking the family; sign-out and
per-session revocation; deactivation revokes sessions and blocks refresh; invitations single-use under concurrency
and revocable before use; membership and permission changes take effect per request (report access refused after
removal — tested); entitlements enforced in staging; development sign-in refused outside development/test. Tests:
`oidc`, `c3-invitations`, `c6-transition-invitations`, `c7-transition-oidc`, `c93-auth-continuity`,
`c22-entitlements`, `c963-report-hardening`, `c9r-report-confidentiality`. A real IdP must be selected (OA-13).

**Tenant isolation and confidentiality:** RLS on 85 tables (backup drill); cross-tenant and revoked-user negatives for
every new endpoint (status, disposal, maintenance); restricted report variant, metadata and notes; commercial-to-
institutional reporting stays disabled.

**Independent penetration-test package (for an external tester; not performed):** applications (Energy, Operations,
Transition, Driver web, website), API inventory (`docs/api/openapi.yaml`, 317 operations), authentication (OIDC +
PKCE through the web servers; sessions; MFA), roles and permissions (`packages/shared/src/rbac.ts`; §4 of the C.9.6.3
report), tenant isolation (RLS + server-side checks), financial boundaries (restricted variants), uploads (quarantine,
ClamAV, content-type checks), object storage (private bucket, conditional delete), administration (platform console,
storage reconciliation, AI controls), report lifecycle (approval binding, notices, status), institutional publication
(Transition), threat model (C.9.6.3 report §5 and this section). Boundaries: staging only, synthetic data, no
denial-of-service, no third-party systems. Escalation contacts: **to be completed by REAP**. Earlier scope:
[C.8 security §5](c8-security-disclosure-assurance.md#5-penetration-test-scope-and-checklist-for-an-independent-tester).
Internal tests are not an independent penetration test.

## 7. Portfolio maintenance scalability (RC-07)

Local container, Node 22, synthetic data (`MAINT_BENCH=1 npx vitest run test/c9r-maintenance-scale.test.ts`); median
of 5 requests, page size 50; 20 work orders per facility (one third active), all within the window:

| Facilities | Work orders | PostgreSQL 16 median / max (ms) | PGlite median / max (ms) |
|---|---|---|---|
| 10 | 200 | 8 / 42 | 10 / 42 |
| 100 | 2,000 | 26 / 29 | 57 / 58 |
| 500 | 10,000 | 111 / 155 | 260 / 289 |
| 1,000 | 20,000 | 225–238 / 292 | 560 / 734 |
| 1 of 1,000 (single facility) | 20 | 6 | — |

Totals matched the database, pages held 50 rows and sorting was stable at every size. Heap growth per measured
batch stayed below 60 MB. The work-order query on 20,000 rows is a sequential scan of ~100 ms with row-level security.
**Supported initial operating envelope:** up to about 1,000 facilities and 20,000 work orders in the window per
portfolio view, under 0.3 s on comparable hardware. Local results are not a cloud performance guarantee.

## 8. Migration, backup and rollback

0066 and 0067 apply on PGlite and PostgreSQL 16; each inserts its `schema_compat` row (additive, minimum application
schema 0065). Populated upgrade from 0063 through 0067 tested (`c963-migration-upgrade`). Backup drill on PostgreSQL 16
with 0001–0067: **VERIFIED** (row counts and sums identical, RLS on 85 tables, privileges intact, documents and
files restored with checksums). Rollback rules and the role-creation step for a new cluster: [runbook §10](c9r-staging-runbook.md#10-backup-and-disaster-recovery-d1-d2).

## 9. Acceptance workflows

"Browser" = built applications in Playwright; "integration" = API tests on PGlite and PostgreSQL 16; "CI" = GitHub
Actions on the pushed revision; "demo API" = the running demo driven by script.

| # | Journey | Persona / permissions | Expected | Actual | Evidence | Limitations |
|---|---|---|---|---|---|---|
| 1 | Energy customer onboarding | Energy manager; customer `energy_owner` | Organisation → user → installation → equipment → history → data → customer view; isolation | As expected | Integration: `c91-energy-journey`, `energy-import`, `c3-invitations` (onboarding steps are API-level); browser: the resulting portfolio and customer views (`energy.spec.ts`) | Onboarding itself not driven in a browser; real customer data never used |
| 2 | Performance investigation | Energy manager | Portfolio → attention → site → performance → equipment → alarm → work order; provenance; return path | As expected | Browser `energy.spec.ts` (portfolio, provenance, return filters) | Synthetic telemetry |
| 3 | Maintenance management | Energy manager | Overdue → unit → action → closure → report; recurrence per unit, stated windows | As expected | Integration `c9r-maintenance-accuracy`; browser Journey D | — |
| 4 | Controlled reporting | Manager, reviewer, customer | Draft → preview → submit → independent approval → issue → open → acknowledge; approved rendering bound | As expected | Browser (controlled report journey); integration | No e-mail delivery |
| 5 | Report confidentiality | Customer (full), technician (restricted), another tenant, revoked user | Full / restricted + permitted metadata / refused / refused, incl. reasons, notes, disputes | As expected | Integration `c9r-report-confidentiality`; **browser C.9R Journeys 5–6** | — |
| 6 | Report withdrawal / correction | Manager, reviewer, customer | Correction → status notice → replacement; original unchanged | As expected | Browser C.9R Journeys 5–6; integration status endpoint; screenshots | Downloaded copies cannot update |
| 7 | Commissioning and evidence retention | Technician, acceptor, manager, reviewer, custodian | Accepted record → summary report; ordinary deletion and application-role disposal refused; custodian disposal recorded | As expected | Integration `c9r-evidence-disposal`, `c96-commissioning-integrity`; demo API (sample 09) | No custodian login exists in any real environment |
| 8 | Malware scanner | Energy manager | Clean accepted; EICAR rejected; down → fail closed; recovery | As expected | **CI live ClamAV job** | linux/amd64 only |
| 9 | Storage reconciliation | Two platform admins | Dry run → review → approval → refused when switched off; ledger; recovery inspection; S3 refused | As expected | Integration `c961-storage-reconcile` (15) | Local filesystem store only |
| 10 | Authentication and permissions | Invitee, admin | Invitation → sign-in → access → permission change → revoked → sign-out | As expected with the **mock** IdP | Integration (§6); CI staging smoke with mock IdP | Real IdP not chosen |
| 11 | Deployment recovery | Operator | Backup → restore → verify | VERIFIED locally | `scripts/backup-drill.mjs` on PostgreSQL 16 | Not in cloud |
| 12 | Owner launch | Owner | Checkout → preflight → install → demo → Experience Centre → Energy workflow → shutdown | As expected in this Linux container (preflight ready; demo at `ae1d699`; samples workflow; clean shutdown, no ports left) | This session | Mac launcher not run (no authorised Mac); Replit workspace not accessed |
| 13 | Ecosystem regression | Driver, fleet, operator, Transition users | Representative journeys unchanged | Pass | CI browser e2e (Driver web, Operations), cross-browser (Firefox, WebKit, mobile emulation), Transition suites | No physical devices |

## 10. Visual evidence

`node scripts/ui-gallery.mjs docs/screenshots/c9r --widths=1440,390 --ids=…` against the demo at **`ae1d699`**
(`/v1/meta`): **30 valid, 0 invalid**. Screens: Experience Centre; Energy portfolio; site overview; maintenance; site
reports; reviewer, customer and restricted report views; **superseded revision as customer and as restricted
viewer**; commissioning report; controlled samples; Data & integrations; platform administration (system health,
storage reconciliation); website Energy page. The manifest records revision, persona, viewport, URL and validity.
The C.9.6.3 gallery stays as historical evidence. Two capture issues were fixed, not hidden: a reused tab toggled the
report panel shut (the gallery now reloads before button steps), and an H1 product issue found on screen (the quick
preview was presented as "Client report" above controlled reports) was corrected in `ae1d699`.

**Bundles (gzip JS+CSS, clean `vite build`):** Energy 140.7 KiB (+0.5 % vs C.9.6.3, +6.3 % vs C.9.6.1), Operations
199.3, Transition 110.3 — within budget.

## 11. Repository checkpoint and CI

| Item | Value |
|---|---|
| Start | `b8fa2b0` |
| Commits | `e22cb94` RC-01..04 · `7c0b8b1` RC-08/RC-10 · `de66408` RC-05..07 · `da63d52` EICAR test file · `86c49ca` ClamAV digest adopted, CSV tests, pilot templates · `613d6f1` historical revisions, policies, runbook, pilot pack, Experience Centre · `ae1d699` preview relabelled (**final functional build**) · `e337c06` visual evidence and samples · plus the documentation commit adding this report |
| Against `origin/main` | 0 behind; 328 ahead before the documentation commit |
| Migrations | 0066 `evidence_disposal_authority`, 0067 `report_customer_notices` (both additive, minimum application schema 0065) |
| OpenAPI | 317 operations (+1: revision status) |
| Not done | No merge, tag, publication, deployment, visibility or access change, PR closure or history rewrite |

**Local verification (`npm run check`, exit 0):** secrets scan, generated references, documentation links, public-data
licences, type checks, and tests — Core API **1,055 passed**, 21 skipped (PostgreSQL-only, plus the gated live-ClamAV
and benchmark tests, which run in their own jobs/commands); shared 145; Driver 78; scripts 84; Operations 16 + 49;
Energy 4 + 15; Transition 3 + 4; website 12; API client 10. **PostgreSQL 16 (local, non-superuser):** the C.9R and
report/commissioning suites (97 + 13 + 13 tests across runs) and the backup drill. **Browser (local Chromium):** Energy
spec 29 passed, including the new Journeys 5–6 test and the accessibility/responsive checks.

**CI:** first-attempt history this phase — `7c0b8b1`: the new ClamAV job failed on the embedded-EICAR test file
(a genuine test defect, fixed in `da63d52`, not rerun to green); `da63d52`: ClamAV job passed (other jobs cancelled
by the next push). `e337c06` (run 49973781933, first attempt): **5 of 7 jobs passed** (PGlite unit/API, PostgreSQL 16, Docker staging smoke,
Docker Transition smoke, **ClamAV rehearsal**). **Browser end-to-end failed:** the Energy test "client report opens…"
still clicked the old "Open report" button, which `ae1d699` deliberately renamed (H1); the test was updated to the new
label and now also asserts the "not a controlled report" heading (passes locally). **Cross-browser failed:** Firefox QA
sweep, "Transition did not answer the navigation … within 60 s" — the same intermittent first-navigation timeout
recorded in [C.9.6.1 §7](c9.6.1-report.md#7-ci-and-the-firefox-transition-timeout); Transition was not changed in C.9R.
It is recorded as open defect **CI-C9R-01** (cause not proven; no retry count or timeout was raised and the run was not
re-run to obtain green). The result for the final documentation SHA is recorded in the PR #26 description.

## 12. Owner decision register (consolidated)

Preparing this package is not approval. Decisions by what they block:

| Gate | Blocks | Decisions |
|---|---|---|
| **B · Repository and release** | Merge, tag, image publication | OA-03 visibility · OA-25 CODEOWNERS · OA-06 branch/tag protection and required checks (7 jobs) · OA-41 history approach (squash recommended) · OA-38 owner browser test (§14) · OA-01 merge · OA-07 tag · OA-24 registry publication |
| **C · Private staging** | Staging | OA-09 domain · OA-10/33 hosting · OA-11 managed PostgreSQL · OA-12 bucket · OA-13 IdP · OA-19/34 e-mail · OA-14 budget · OA-39 access restriction · OA-27 incident owner and deputy · **OA-C9R-01 malware scanner acceptance** · OA-37 backup/recovery and staging sign-off. Destructive orphan reconciliation may stay disabled |
| **P · First live Energy pilot** | Live data, formal issuance | OA-20 installations and manufacturer access · OA-15 consent, privacy and commercial agreements · OA-C961-01/03 commissioning policy · **OA-C963-01 approval matrix** · **OA-C963-02 retention** · OA-21 security assurance (proportionate) · **OA-C9R-02 named pilot engineer and support** · **OA-C9R-03 pilot acceptance criteria** (14-day protocol as drafted) |
| **M · Commercial operation** | Paid customers | OA-18/30 offering and pricing · contracts · OA-C963-03 SLA · insurance · OA-04/05 licence and trade mark · customer acceptance · production security and reliability |

## 13. Recommended next phase

**C.9R-A (owner):** browser test with §14, then Gate B decisions and an approved squash merge, tag and private
registry publication. **C.9S:** private staging per the runbook with a real IdP, managed PostgreSQL, private bucket,
the rehearsed ClamAV digest, monitoring and a cloud restore drill. **C.9A:** first live Energy pilot with two or three
operating installations (pilot pack). Engineering items that can proceed meanwhile: B36 approval-matrix check once
approved, B40 runtime/migration login separation, Traefik digest at VM build.

## 14. Owner acceptance checklist

Run on your own machine (Node 22):

```
git fetch origin release/1.0 && git checkout release/1.0 && git pull --ff-only
git log -1 --format=%h          # expect the final SHA in §11
node scripts/preflight.mjs
npm ci                           # only if preflight asks for it
npm run demo -- --open
```

Check `http://localhost:4000/v1/meta` → `"build"` equals the SHA above. Then tick each:

1. Experience Centre `http://localhost:3000/start.html` → "Release candidate 1.0.0-rc.1 (C.9R)" section loads; services are healthy.
2. Energy `http://localhost:5174` as the energy manager: portfolio, a site overview, Data & integrations (CSV **Check file**), Maintenance (recurrence per unit, stated periods).
3. Reports: prepare → submit; as the engineering reviewer open the preview → approve → issue; as the customer open the document → accept or dispute.
4. As the manager start a corrected revision with an internal reason and a customer notice; issue it; as the customer see the notice and the superseded status of revision 1 and open the original; as the technician see neither the reason nor the notice.
5. Controlled samples `http://localhost:5174/reports/samples/controlled/index.html`.
6. Operations `http://localhost:3000` (operator and fleet) and Transition `http://localhost:5176`: still work; synthetic labels visible.
7. Driver web `http://localhost:8081`: simulated charging to receipt.
8. Design system `http://localhost:3000/design-system.html`; website preview `npm run preview -w apps/website` → `http://localhost:4600`.
9. Stop with Ctrl-C; nothing keeps running.

Record anything unexpected with the build SHA.
