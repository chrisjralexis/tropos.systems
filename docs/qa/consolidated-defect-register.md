# Consolidated defect register

**Sources:**
- Replit phases A–C.2: `phase-c1-defects.md`, `phase-c2-defects.md`, `claude-core-remediation-handover.md`;
- Claude phases 6.x: the phase reports;
- this programme (C.2.2 onwards).

**Branches:**
- C.2.2: `feature/tropos-c2.2-core-remediation`, from handover `4144e5e`;
- C.3: `feature/tropos-c3-driver`, from `137d762`;
- C.4: `feature/tropos-c4-transition-assurance`, from `f49beb5`;
- C.9: `release/1.0`, from the C.8 head `71a0f07`.

**Status values:**
- **Fixed:** corrected, with a regression test.
- **Open:** reproduced and not yet fixed.
- **Decision:** needs an owner policy decision before any change.
- **Blocked:** needs an external dependency.

**"Runner"** means `scripts/qa/phase-c1-core.mts` / `phase-c2-operations.mts`. They exit 2 while an issue or a blocked required workflow remains, and 1 on a harness failure.

## Core defects (C.2.2)

| ID | Severity | Summary | Status | Fix (commit) | Regression evidence |
|---|---|---|---|---|---|
| C2-FIN-01 | High | Invited fleet driver could not read their own captured wallet credit (RLS: wallets in `ten_public`) | **Fixed** | 0042 own-row read policies (`6543956`) | `c22-wallet-visibility.test.ts` (PGlite and PostgreSQL); runner `new-driver-first-wallet-credit` |
| COMM-01 | High | 6th energy asset accepted over a limit of 5 | **Fixed** | asset quantity at device registration (`5fe7ce8`) | `c22-entitlements.test.ts` incl. race; runner `licensed-asset-limit` |
| COMM-02 / C2-LIC-02 | High | Distinct user accepted over the seat limit | **Fixed** | seat check at invitation acceptance and membership grant (`5fe7ce8`) | `c22-entitlements.test.ts`; runners `licensed-user-limit`, `licensed-user-overflow` |
| COMM-03 | High | Energy site created under a fleet-only plan | **Fixed** | product-feature check (`5fe7ce8`) | `c22-entitlements.test.ts`; runner `product-specific-entitlement` |
| C2-LIC-01 | High | 6th charging site over a limit of 5 | **Fixed** | site quantity on `POST /v1/sites` (`5fe7ce8`) | `c22-entitlements.test.ts` incl. race; runner `licensed-sixth-site` |
| C2-LIC-03 | High | Public-network charger added under a fleet-only plan | **Fixed** | feature rule: public needs charging-network; restricted depot allowed under fleet (`5fe7ce8`) | `c22-entitlements.test.ts`; runner `fleet-plan-charging-feature` |
| DATA-01 | High | Synthetic data basis with a Generation KPI labelled measured | **Fixed** | `simulated` provenance class in the shared calculator; interval and alarm classification (`454bccd`) | `c22-provenance.test.ts` (API, HTML, CSV); runner `synthetic-kpi-provenance` |
| C2-WF-01 | High (workflow) | No customer fleet-vehicle creation (404); 20 vehicles needed SQL | **Fixed** | `/v1/fleet/vehicles` + edit, archive, CSV import, Operations panels (`7a01247`) | `c22-fleet-onboarding.test.ts` (20 accepted, 21st refused); runner registers via API; e2e `C.2.2D` |
| QA-H-01 | Low (harness) | Runners failed on a fresh checkout (missing `generated-artifacts/`) | **Fixed** | `mkdir` in runners (`6543956`) | runners exit 2/0 instead of 1 |
| QA-H-02 | Medium (harness) | A blocked required workflow exited 0 (could read as passing) | **Fixed** | blocked counts as failing (`7a01247`) | C.2 runner exit code |

## C.9 defects (ecosystem refinement)

Detail, acceptance criteria and evidence: [c9-refinement-register.md](c9-refinement-register.md). Branch `release/1.0`, from C.8 head `71a0f07`.

| ID | Severity | Summary | Status |
|---|---|---|---|
| AI-01 | High | Cached AI answers bypassed the emergency switch and entitlement checks | **Fixed** (`2419241`) |
| AI-02 | High | Token estimate could under-reserve | **Fixed** (`2419241`) |
| AI-03 | High | Output usage capped at the reservation (understated cost) | **Fixed** (`2419241`) |
| AI-04 | Medium | Raw provider error text stored | **Fixed** (`2419241`) |
| AI-05 | Medium | Concurrent idempotency 500; abandoned reservations never resolved | **Fixed** (`2419241`) |
| AI-06 | Medium | Zero budget counted as entitlement; budgets not removable | **Fixed** (`2419241`) |
| DEP-01 | High | Deployment validated per file, not as resolved | **Fixed** (`d198b8b`) |
| DEP-02 | High | Local rehearsal override could pass as staging | **Fixed** (`d198b8b`) |
| DEP-03 | High | Staging/production accepted a database URL without TLS | **Fixed** (`d198b8b`, `7006ef0`) |
| KPI-01 | High | Derived KPIs from simulated data labelled "calculated" | **Fixed** (`306335b`) |
| KPI-02 | Medium | Negative readings reduced totals | **Fixed** (`306335b`) |
| COP-01 | Medium | Copilot savings as a bare minor-unit integer | **Fixed** (`306335b`) |
| C9-OPS-01 | Medium | First tariff could not be published from Operations | **Fixed** (`306335b`) |
| C9-OPS-02 | Medium | Fleet "accept plan" claimed a non-existent record | **Fixed** (`306335b`) |
| TRN-01 | Low | Transition invitation errors in browser alert boxes; no revoke confirmation | **Fixed** (`306335b`) |
| PORT-01 | Low | Undefined portfolio column abbreviations | **Fixed** (`306335b`) |
| CI-01..03 | Medium/Low | Validator dependency order; non-TLS CI smoke; website licence flag | **Fixed** |
| C9-PERF-01 | Low | Two tables scanned sequentially (fast at tier X) | Open (deferred until scale) |
| C9-DEP-04 | Medium | Image publication workflow inactive; two actions unpinned | **Actions pinned to reviewed SHAs and the scanner to a digest (C.9.1, `94223bd`)**; activation blocked (OA-24) |
| C9-SEC-01 | Low | Moderate `minimatch` advisories via Expo build tooling | Open (Expo upgrade) |
| C9-AI-01 | Low | No AI fallback model (per-model settlement not built) | Open (by design) |
| C9-MAIL-01 | Low | SMTP cannot distinguish some send failures; treated as `unknown` | Open: evaluated in C.9.1 ([94 §5](../94-identity-and-email-activation.md)); an HTTP adapter only with a provider that de-duplicates (OA-19) |
| C9-A11Y-01 | Medium | No manual accessibility review | Blocked (OA-28); keyboard task journeys automated and manual script written in C.9.1 ([package](c9.1-accessibility-test-package.md)) |
| C9-DRV-01 | Medium | No native Driver builds or device tests | Blocked (Expo v57 docs, accounts) |

## C.9.1 defects and findings (release engineering, deployment, pilot enablement)

Review of the seven open C.9.0 findings (C9-PERF-01, C9-DEP-04, C9-SEC-01, C9-AI-01, C9-MAIL-01, C9-A11Y-01,
C9-DRV-01): C9-DEP-04, C9-MAIL-01 and C9-A11Y-01 progressed (above). The other four are unchanged and still correctly
classified: deferred until scale, Expo upgrade, by design, and blocked on accounts.

| ID | Severity | Summary | Status | Regression evidence |
|---|---|---|---|---|
| AI-07 | High | Token counting (a provider call) ran before admission and pricing; an external provider without a token count failed open | **Fixed** (`f8b506c`) | `c91-ai-assurance.test.ts` |
| AI-08 | Medium | Anthropic 5xx/529 treated as definite failures (may have been billed); no circuit breaker on overrun | **Fixed** (`f8b506c`) | `c9-ai-anthropic.test.ts`, `c91-ai-assurance.test.ts` |
| DEP-04 | High | Staging could start with the scanner, S3 storage or entitlement enforcement overridden from the environment | **Fixed** (`94223bd`) | `config.test.ts` (DEP-04), `check-deploy.test.mjs` |
| DEP-05 | High | `sslmode=require`/`verify-ca` accepted; node-postgres aliases them to verify-full only until v9, and `uselibpqcompat` weakens them | **Fixed**: `verify-full` only (`94223bd`) | `config.test.ts`; `db-tls-assurance.mjs` negative tests in CI |
| REL-C91-01 | High (release) | `apt-get update` failed silently during the image build, so "patched" images were not patched | **Fixed** (`6b6d5d2`): `--error-on=any`, `/etc/tropos-os-patch` asserted in CI and the dry run | CI container job |
| C91-ENG-02 | Medium | Energy-only organisation administrator saw permission jargon and a pointless Retry | **Fixed** (`0490418`) | `c91-energy-journey.test.ts`, e2e `c91-energy-access.spec.ts` |
| C91-OPS-01 | Medium | A suspended account could not be reactivated from the console | **Fixed** (`4ffe3c3`) | `c91-platform-accounts.test.ts`, e2e `c91-console-accounts.spec.ts` |
| RB-01 | High (operability) | `/readyz` required an exact schema match, so the documented rollback (previous image after an additive migration) was kept out of service | **Fixed** (`664c43a`) | `c91-readiness-rollback.test.ts`; rehearsal §7 |
| CI-04 | Medium (CI) | Production profile smoke had no S3 credentials after DEP-04 (PostgreSQL CI job failed on `6b6d5d2`) | **Fixed** (`664c43a`) | CI PostgreSQL job |
| A11Y-C91-01 | Medium | Energy dropped keyboard focus to the page body when opening a site or returning (WCAG 2.4.3) | **Fixed** (C.9.1 accessibility commit) | e2e `c91-keyboard-journeys.spec.ts` |
| SEC-C91-01 | High (release gate) | 9 HIGH/CRITICAL Debian 12 OS findings with no fixed version block the release dry run | **Resolved in C.9.2** by option B (distroless Debian 13): none of the 9 packages is in the image; **no exception approved or needed** | [C.9.2 image evidence](c9.2-runtime-image-and-release-evidence.md) |
| REL-C91-02 | Low | Runtime image contains Driver (mobile) workspace dependencies | **Fixed in C.9.2**: only the server's 27-package closure is copied | `verify-image.mjs` forbidden-package check; SBOM accuracy check |
| C91-REG-01 | Low | Energy site validation accepts Grenada coordinates and parishes only | Open (regional expansion, [47](../47-caribbean-expansion.md)) | — |
| C91-DEP-06 | Medium | Other containers on the shared `dokploy-network` can reach the web servers directly (bypassing Traefik) and forge `X-Forwarded-For`, which affects per-IP rate limits | **Mitigated by design in C.9.2:** a dedicated host is a C.9.3 entry criterion (OA-33); the edge mode and hop count are validated together (`tropos.edge` label). To verify on staging (C.9.3 step 10) | `check-deploy.test.mjs` (edge-mode cases) |
| C91-DB-01 | Low | Separate owner and request roles may not be creatable on some managed PostgreSQL plans | Open: `db-tls-assurance.mjs` reports the role checks; choose a plan that allows it (OA-11) | CI role checks |
| C91-DRV-02 | Low | Driver sign-in uses a custom URL scheme for PKCE; app links or universal links are stronger | Open (before public store release) | — |

## C.9.3 defects and findings (deployment readiness, reliability, owner testing)

| ID | Severity | Summary | Status | Regression evidence |
|---|---|---|---|---|
| A14 / SEC-C92-01 | High (release gate) | glibc CVE-2026-136270; upstream distroless not rebuilt | **Resolved**: build-time Debian security overlay (`deploy/os-patch.sh`); `verify-image --release` refuses unpatched builds | CI image job: glibc deb13u6, Trivy 0 |
| REL-C93-01 | High (IP exposure, never active) | The inactive release workflow would have uploaded the image archive as an Actions artifact on a **public** repository | **Fixed**: single approved release job; no archive leaves the runner; evidence guard; package-privacy checks | Workflow review (inactive) |
| REL-C92-04 | Low | 401s during an API restart | **Fixed** (see the C.9.2 table) | `c93-auth-continuity.test.ts` |
| A15 | Medium (availability) | A single API replica caused refused connections during restarts | **Fixed**: two replicas, HAProxy health routing, pre-drain delay, rolling-restart script | Rehearsal: 0 errors in 44,959 requests across two rolls |
| READY-C93-01 | Medium | `/readyz` checked only the newest migration; a gap or an edited migration passed | **Fixed**: every shipped migration and its checksum | `c93-readiness-integrity.test.ts` (3) |
| DEMO-C93-01 | High (safety) | `npm run demo` inherited the whole shell environment, including `DATABASE_URL`, cloud, mail, OIDC and AI keys, and honoured an existing `AI_PROVIDER` | **Fixed**: allow-listed environment; integrations forced synthetic; ignored names printed | `demo-env.test.mjs` (4); fresh-clone smoke with hostile settings |
| DEP-C93-01 | Medium | The ClamAV image was a mutable tag in staging | **Fixed**: digest-pinned default; `check-deploy` refuses third-party tags in staging | `check-deploy.test.mjs` |
| AI-C93-01 | Medium | In-flight revocation ignored the requester's own access (suspension, membership or site removal, grant expiry) | **Fixed**: `stillAuthorised` re-check; `access_revoked` | `c93-ai-access.test.ts` (3) |
| DRV-C93-01 | Low | The live Driver analytics screen showed only sample figures | **Fixed**: measured charging summary (own sessions) | `c93-driver-summary.test.ts`, `charging-summary.test.ts` |
| CORE-C93-01 | Low | Document upload has no idempotency key; a client retry after an ambiguous failure can create a duplicate document | **Fixed in C.9.4** (`8ecac33`) | SIGKILL rehearsal (1 committed-without-response upload) |
| EXT-C93-01 | Medium (deployment) | Dokploy's Traefik v3.6 image had 38 fixable HIGH findings; ClamAV `stable` 7 | **Open, deployment step**: update at VM build (C.9.3 plan §5); C.9.4 rescan and OA-42 | Local Trivy scans |
| OPS-C93-01 | Low | "Accept plan" for fleet charging persists nothing (stated honestly in the UI) | **Fixed in C.9.4** (B21, `0f72746`) | — |

## C.9.2 defects and findings (release hardening)

Review of the open C.9.1 items:
* **SEC-C91-01** is resolved and **REL-C91-02** is fixed.
* **RB-01** gained an explicit compatibility policy (below).
* **C91-DEP-06** is mitigated by design.
* **C91-REG-01**, **C91-DB-01** and **C91-DRV-02** are unchanged and correctly classified.

| ID | Severity | Summary | Status | Regression evidence |
|---|---|---|---|---|
| RB-01 policy | High (operability) | C.9.1 readiness accepted **any** newer schema, so an incompatible migration would still pass readiness after a rollback | **Fixed**: migration 0053 `schema_compat`. A newer schema is accepted only if every newer migration declares the build compatible; otherwise 503 with `blocking`. There is no bypass | `c92-schema-compat.test.ts`, `c91-readiness-rollback.test.ts`; rollback rehearsal |
| REL-C92-01 | High (release) | The publication workflow rebuilt the image after approval, so the published image was not the one tested | **Fixed**: promotion of the saved candidate, compared by image ID and SHA-256 | Workflow (inactive); [79 §11](../79-release-manifest-and-consolidation.md) |
| REL-C92-02 | Medium (release) | The CI-check gate matched check names only: a lookalike workflow, a fork or an older attempt could satisfy it | **Fixed**: workflow id and path, repository, SHA, newest run and attempt, each job present once | `release-checks.test.mjs` (4); real run 48299993588 |
| REL-C92-03 | Medium | SIGTERM closed the database pool under in-flight requests, which failed with 500 | **Fixed**: graceful drain; `stop_grace_period: 20s` | `c92-graceful-drain.test.ts` (3); rerun under load: 0 × 500 |
| REL-C92-04 | Low (to investigate) | 65 responses with 401 during an API restart under load (run 1) | **Fixed in C.9.3**: cause reproduced (the start-up lock disabled IdP-linked `@example.invalid` rehearsal accounts) | `c93-auth-continuity.test.ts`; [evidence §3](c9.3-redundancy-and-auth-evidence.md#3-authentication-continuity-rel-c92-04-a16) |
| DEP-C92-01 | Medium | Managed PostgreSQL CA had no delivery mechanism in the compose files | **Fixed**: compose secret `pg_ca` from `PG_CA_CERT` at `/run/secrets/pg-ca.crt`; an empty value fails start | `check-deploy.test.mjs`; TLS rehearsal (wrong CA refused) |
| DEP-C92-02 | Medium (docs) | Docs 90 and 93 disagreed on Cloudflare proxied versus DNS-only for staging | **Fixed**: DNS-only for staging, proxied with an overlay and 3 hops for production; validated by label | `check-deploy.test.mjs` |
| ADM-C92-01 | Medium | Concurrent suspensions all succeeded (duplicate audit events and session revocations); an erased account could be suspended | **Fixed**: row lock, 409 | `c92-admin-concurrency.test.ts` |
| ADM-C92-02 | Low | Concurrent revocation of a support grant recorded more than one revocation | **Fixed**: guarded update; only the winner audits | `c92-admin-concurrency.test.ts` |
| AI-C92-01 | Medium | A model could cite a real indicator but state an invented figure | **Fixed**: `unsupportedFigures` validation (`invalid_output`, cost recorded) | `c91-ai-assurance.test.ts`, `c8-intelligence.test.ts` |
| AI-C92-02 | Low | The per-organisation rate limit was applied after token counting, which is a provider call | **Fixed**: rate limit in the preflight | `c91-ai-assurance.test.ts` |
| AI-C92-03 | Medium | An answer was returned and cached even if the emergency switch or entitlement was withdrawn while the call was in flight | **Fixed**: post-call re-check; the answer is withheld, the cost settled, nothing cached | `c91-ai-assurance.test.ts` (2) |
| SEC-C92-01 | High (release gate) | CVE-2026-136270 in glibc (distroless base) | **Resolved in C.9.3**: Debian security updates applied at build time to the base's own packages (distroless not yet rebuilt). CI scan: 0 findings. **No exception** | [C.9.3 evidence §1](c9.3-runtime-and-release-evidence.md) |
| CI-C92-01 | Medium (CI) | After the distroless change (`5acc9ed`), both CI container jobs failed: their non-root check ran `id -u` inside the container, and the image has no such tool. CI runs for `5acc9ed`, `791e01d` and `a86d10a` were red on those two jobs. This was noticed late, at the end of the phase | **Fixed**: the check uses `node -e process.getuid()`. The image was not changed | CI container jobs on the final commit |
| DRV-C92-01 | Low | Release-mode native configuration still contains placeholder API hosts and the App Store id | **Open (owner inputs)**: `validate-native-config.mjs --release` fails until they are supplied | `native-config.test.ts` |

## C.3 defects (detail in `phase-c3-defects.md`)

| ID | Severity | Summary | Status | Regression evidence |
|---|---|---|---|---|
| DRV-01 | High (crash) | Driver map crashed on an unknown network code | **Fixed** | `network-fallback.test.ts` |
| CI-DOCKER-01 | High (release) | Operations container imported a file the image lacks | **Fixed** | server tests; CI Docker smoke |
| E2E-C2-01 | Low (test) | Browser test asserted the old onboarding gap | **Fixed** | `operations-phase-c2.spec.ts` |
| FLT-01 | Medium | Archived vehicles still counted and assignable | **Fixed** | `c3-fleet-lifecycle.test.ts` |
| FLT-02 | Medium | Vehicle archivable mid-charge | **Fixed** | `c3-fleet-lifecycle.test.ts` |
| FLT-03 | Medium | CSV dry run silent on licence headroom | **Fixed** | `c3-fleet-lifecycle.test.ts` |
| INV-01 | High (security) | Invitation not single use under concurrency; revoke race misreported | **Fixed** | `c3-invitations.test.ts` (PGlite, PostgreSQL) |
| INV-02 | High (security) | OIDC acceptance not bound to the invited e-mail; subject could be attached to another account | **Fixed** | `oidc.test.ts` |
| DRV-02 | Medium (data honesty) | Live Driver analytics showed design figures tagged MEASURED | **Fixed** | e2e `driver.spec.ts` (DRV-02) |
| A11Y-C3-01 | Medium | Contrast 2.38:1 on two Driver hero labels | **Fixed** | QA sweep gate |
| A11Y-C3-02 | Medium | Notification card spoken name omitted visible text | **Fixed** | QA sweep gate |
| UX-01 | Low | "Help & contact" has no help content | **Open** (owner to supply support channel) | — |
| A11Y-768-01 | Medium | Energy calendar day cells below target size at 768 px (axe `target-size`, 4 screens). C.5 also found 7–10 px targets at 320–430 px, hidden because axe runs only at the widest swept width | **Fixed in C.5.1**: 24 px minimum per day, the strip scrolls sideways (opening at the latest day), one Tab stop with arrow keys | `energy.spec.ts` (C.5.1); Energy sweep 0 findings at 8 widths |
| A11Y-768-02 | Medium | Energy equipment screen: scrollable region not keyboard-focusable at 768 px | **Fixed in C.5.1**: the element that scrolls is the focusable, labelled region | same |
| A11Y-768-03 | Medium | Transition analytics share chart: scrollable region not keyboard-focusable at 768 px | **Fixed in C.4** (`c1d1295`) | Transition QA sweep |

## C.7 defects (independent review of C.6, and found during C.7)

Each defect was reproduced before it was fixed. Details: `c7-disclosure-assurance-matrix.md`, `c7-identity-invitation-evidence.md`, `phase-c7-report.md` §2.

| ID | Severity | Reproduction (on C.6, `ff438bf`) | Fix (C.7) | Regression evidence | Remaining risk |
|---|---|---|---|---|---|
| C7-01 | High (disclosure) | 30 → 35 sessions all from one organisation, +6 from two, and a dominated change were all **published** | Revisions treated as releases. **Frozen** by default; **assessed** mode applies the thresholds to the change itself, using a per-organisation ledger snapshot | `c7-disclosure-adversarial.test.ts` (27); `disclosure.test.ts` tightened | Assessed mode is not proven against combinations of 3 or more releases; frozen is the default |
| C7-05 | High (consent) | A contribution was **reviewed (200)** after a relied-on consent expired | List, detail and decision re-check consents under lock; lapsed means withdrawn, 409, figures hidden; accepted contributions are immutable and flagged | `c7-consent-review.test.ts` (PostgreSQL race included) | What to do with accepted contributions after consent ends: DEC-C7-03 |
| C7-06 | Medium (disclosure) | Linked indicators: MWh released a session count differing from the sessions release by one organisation (**reproduced**). Distinct statuses and reasons, the no-data/suppressed pattern, and the excluded-records band leaked causes | One outward `withheld` status with a generic reason (the cause goes to audit); all cells suppressed when withheld; band only, only when unchanged; linked releases constrain each other | `c7-metadata-disclosure.test.ts`; adversarial linked tests | Zero months in a released year are visible (documented) |
| C7-02 | High (onboarding) | With an IdP, a new institutional user could not accept: the page only said "sign in first", the callback dropped the link, and **the middleware refused the unlinked IdP token (401)** on the Transition route | The invitation travels through a fresh IdP sign-in; the BFF accepts it, then starts the session; middleware exemption added | `c7-transition-oidc.test.ts`; `tests/e2e-oidc` | Real IdP not yet chosen (DEC-C4-01) |
| C7-03 | Medium | A Tropos session token at the accept endpoint gave **HTTP 500** | 401 with a clear message (both accept routes) | Same | None known |
| C7-04 | Medium | An expired, unused invitation **blocked any new invitation** for that person and role, permanently | Migration 0049: superseded invitations (history kept, final by trigger); automatic supersede of expired ones; renew; exact expiry boundary | Same, with PostgreSQL races | None known |
| C7-07 | High (found in C.7) | Web OIDC sign-in fetched the IdP from page JavaScript; every app's CSP (`connect-src 'self'`) blocks that, so **real sign-in would fail in all three web apps** | Server-side code exchange in the shared BFF (`/bff/oidc/login`, `/bff/oidc/callback`); IdP tokens never reach the page | `tests/e2e-oidc` (every sign-in goes through it) | Provider-specific behaviour to re-test with the real IdP |
| C7-08 | Medium (found in C.7) | Organisation invitations had **no browser acceptance screen** (API only) | Operations acceptance screen (development and IdP) | `tests/e2e/c7-org-invitation.spec.ts`; `tests/e2e-oidc` test 4 | Driver app deep link for invitations (native package) |
| C7-09 | Low (found in C.7) | After an IdP sign-in every app landed on `/`, losing the deep link | Validated in-app hash restored after sign-in (no URLs, no open redirect) | `auth.test.ts`; `tests/e2e-oidc` test 1 | None known |
| C7-11 | Low (pre-existing, intermittent) | The WebKit QA sweep occasionally found two overlapping "REAP Charge · MBIA" map pins (axe `target-size`) during the marker-cluster zoom animation | Cluster animation off and the initial fit not animated | CI cross-browser job | WebKit verified only in CI |
| C7-10 | Low (accessibility, found in C.7) | Energy portfolio table's sideways-scroll region was not keyboard-focusable on phones (axe `scrollable-region-focusable`) | Focusable, labelled region (no visual change) | `tests/e2e/c7-energy-reporting.spec.ts` (phone) | None known |

## C.6 defects (independent review of the C.5 cross-product reporting slice)

| ID | Severity | Summary | Status | Evidence |
|---|---|---|---|---|
| RPT-A | High (disclosure) | Annual generation counted site-months as contributors: 4 sites over 2 months passed a 5-site threshold (71.166 MWh released) | **Fixed in C.6.0**: distinct contributors per cell over the whole period | `c6-reporting-defects.test.ts` A; `disclosure.test.ts` |
| RPT-B | High (data scope) | Public charging indicators included sessions at restricted sites | **Fixed in C.6.0**: public sites only; definitions and scope say so | `c6-reporting-defects.test.ts` B (sessions and MWh) |
| RPT-C | High (disclosure) | A suppressed month could be reconstructed from the annual total and a separately requested month (420 − 354 − 62 = 4) | **Fixed in C.6.0**: fixed annual grid, release ledger, sticky, revision and complementary suppression; 3 organisations; dominance 75 % (demonstration defaults) | `c6-reporting-defects.test.ts` C; `disclosure.test.ts`; `c5-cross-product.test.ts` revision |
| RPT-D | Medium (concurrency) | Submission and revocation ran in separate transactions; a revocation in between could leave an open contribution relying on revoked consent | **Fixed in C.6.0**: one transaction with consent rows locked | `c6-consent-concurrency.test.ts` (PostgreSQL) |
| RPT-E | Low (disclosure) | Coverage metadata disclosed how many non-consenting organisations hold data | **Fixed in C.6.0**: consenting organisations only, for released totals | `c5-cross-product.test.ts` |
| RPT-F | Medium (found in C.6.0 work) | First version of the fix counted charging energy (MWh) as one record per year | **Fixed before commit** | `c6-reporting-defects.test.ts` B (MWh) |

## C.5 defects found by the workflow journeys (C.5.4)

| ID | Severity | Summary | Status | Evidence |
|---|---|---|---|---|
| JRN-A-01 | High (data integrity) | Nothing in Core moved a session to `interrupted` when the station's CSMS connection closed; the offline-recovery path existed but its entry state was only ever set by a test's SQL. A driver's session stayed "charging" with no data | **Fixed**: a `closed` connection event interrupts charging/suspended sessions on that charger (audited once); the later stop completes it at CSMS meter values | `csms.test.ts` (journey A; the 2.0.1 offline test now uses the real event) |
| JRN-B-01 | High (data integrity) | Work-order state changes were unchecked: a done order could be reopened (clearing `completed_at`), a cancelled order closed (clearing its alarm), and a closed order reassigned | **Fixed**: lifecycle in `@tropos/shared` (`WORK_ORDER_TRANSITIONS`), 409 on invalid moves, terminal states fixed, repeat submits are no-ops | `c5-journeys.test.ts` (journey B) |
| JRN-C-01 | Medium | Support cases had no explicit assignment: the first replier became the assignee implicitly; no reassignment, no assignee checks, no audit of who was assigned | **Fixed**: `POST /v1/support/cases/{id}/assign` (support staff of the case organisation only; assignee must handle support there; resolved cases fixed; audited; hidden from the reporter) | `c5-journeys.test.ts` (journey C) |
| JRN-D-01 | Medium | Failed jobs were only visible as counts; a platform administrator could not see which job failed or why before retrying. A non-numeric job id on retry reached the database | **Fixed**: `GET /v1/system/jobs` (platform admin; redacted errors; no payloads); retry validates the id (404) | `c5-journeys.test.ts` (journey D) |

## C.4 defects (detail in `phase-c4-defects.md`)

| ID | Severity | Summary | Status |
|---|---|---|---|
| CI-292 | Medium | Fragile regex assertion on serialised JSON | **Fixed** |
| C4-PD-01 | High | Restricted public-data values in admin ingestion diagnostics | **Fixed** |
| MRV-01 | High | Repeated system double counted | **Fixed** |
| MRV-02 | High | Technology totals without coverage in incomplete periods | **Fixed** |
| MRV-03 | High | Regional comparability declared without usable data | **Fixed** |
| MRV-04 | Low | Declared NDC baseline compatibility not stated | **Fixed** |
| GOV-01 | Medium | Transition CSV over ~64 KB refused despite the 2 MB limit | **Fixed** |
| A11Y-768-03 | Medium | Transition chart scroll region not focusable | **Fixed** |
| UX-C4-01 | Medium | Transition submission form overflowed on phones | **Fixed** |
| SAFE-01 | High | Archive racing a charge start | **Fixed** |
| SAFE-02 | Medium | Archive racing an assignment | **Fixed** |
| AUTH-C4-01 | Medium | Missing `email_verified` treated as verified | **Fixed** |
| DRV-C4-01 | Medium | Driver account load had no retry; one failed request left Home waiting (CI flake) | **Fixed** |
| ONB-01 | Gap | Jurisdiction onboarding needs developer SQL | **Closed in C.5.2** (API and UI; Transition invitations remain) |

## C.9.4 defects (detail in [C.9.4 report §2](phase-c9.4-report.md#2-defects-found-and-fixed-during-the-phase))

| Id | Severity | Finding | Status | Fix | Test |
|---|---|---|---|---|---|
| DRV-C94-01 | High | Charging summary turned missing meter readings and prices into zero | **Fixed** | `8b310ee` | `c94-driver-summary-provenance.test.ts` |
| DRV-C94-02 | High | Sandbox sessions tagged MEASURED in Driver analytics | **Fixed** | `8b310ee` | e2e DRV-02, Driver unit tests |
| DRV-C94-06 | Medium | Charging summary not cleared on sign-out (shared device) | **Fixed** | `9401e52` | type check, e2e sign-in |
| AI-C94-01 | Medium | Copilot claim check matched numbers without units | **Fixed** | `b9b63de` | `c94-ai-claims-eval.test.ts` |
| REL-C94-01 | Medium | Rolling restart relied on local readiness and a fixed sleep | **Fixed** | `9610ddf` | local rehearsal ([evidence](c9.4-security-and-infrastructure.md#3-operational-reliability-haproxy-aware-rolling-restart)) |
| CORE-C93-01 | Low | Upload without idempotency | **Fixed** | `8ecac33` | `c94-upload-idempotency.test.ts` |
| OPS-C93-01 | Low | "Accept plan" persisted nothing durable | **Fixed** (B21) | `0f72746` | `c94-fleet-plans.test.ts` |
| OPS-C94-02 | Low | Schedule acceptance used an internal HTTP self-request | **Fixed** | `0f72746` | planning tests |
| EN-C94-02 | Low | Decommissioned devices listed as current | **Fixed** | `c9ac328` | Energy e2e |
| CI-C94-01 | Low (process) | Privileged-path inventory not updated in `c1637b9` | **Fixed** | `c9ac328` | `privileged-paths.test.ts` |
| CORE-C94-01-R | Low | A stored object can remain only if both the insert and the cleanup delete fail (alert raised) | **Open** (A19) | — | — |
| EXT-C93-01 | Medium | Third-party image findings (Traefik, ClamAV) | **Open**: rescanned; OA-42 | — | — |

## Decisions required from the owner

C.7 additions (consolidated in `phase-c7-report.md` §8):
- **DEC-C7-01:** revision method for cross-product reporting: keep **frozen** (default) or approve **assessed** after statistical review; part of DEC-C5-01.
- **DEC-C7-02:** whether institutional publishers (and reviewers) must use MFA. Today it is not required for Transition roles.
- **DEC-C7-03:** what an institution may do with an **accepted** contribution after a contributing organisation's consent ends.
- **DEC-C6-01 (now concrete):** e-mail provider, sending domain and template wording. The software is ready behind an interface (doc 77).

C.4 additions (detail in `phase-c4-transition-report.md` §11):
- **DEC-C4-01:** which identity provider is approved, and whether it implies `email_verified`.
- **DEC-C4-02:** whether a three-person rule is wanted for publication.
- **DEC-C4-03:** pilot jurisdiction, institutions and reporting boundaries.
- **DEC-C4-04:** methodology approval route; a national diesel factor.


| ID | Question | Current behaviour (unchanged) |
|---|---|---|
| POLICY-01 / C2-POL-01 | After a trial ends, should new registrations be refused (and with what grace)? | Allowed; the daily job alerts REAP. No automatic suspension; active sessions untouched |
| POLICY-02 (new) | Before REAP records a subscription, may an organisation add people beyond its first administrator? | **Refused** in enforce mode (first administrator allowed). Matches sites and assets, which already need a subscription. Change in `decideEntitlement` if the owner prefers otherwise |
| WORKFLOW-01 | Restricted nameplate registration for planned Energy sites | Planned-site equipment guard kept |
| C2-WF-02 / DEC-C92-01 | Host agreement and share provisioning as a customer workflow. **C.9.2:** first decide the revenue-share basis (gross or net of fees, refunds and disputes), the settlement period, disputed sessions and tax | Not implemented; statements are read and exported only |
| DEC-C92-02 | Transition fiscal-year periods and the retirement of used systems: methodology and revision-policy approval (with OA-22) | Calendar periods; only unused systems can be removed |
| Commercial | Transition catalogue entry, prices, contract terms | Not invented. Catalogue has `gov_reporting` (Operations) only; Transition has no sellable plan entry yet |

## Workflow gaps and limits (carried)

| ID | Summary | Status |
|---|---|---|
| C2-QA-01 | No completed journeys for bulk import (now possible for vehicles), charging interruption/reconnect, maintenance lifecycle, case assignment, failed-job retry | **Closed in C.5.4** at API level (`c5-workflow-evidence-matrix.md`); four defects found and fixed (JRN-A-01, JRN-B-01, JRN-C-01, JRN-D-01). Browser journeys for these flows remain partial (see matrix) |
| EXT-* | Real SSO/MFA, invitation e-mail delivery, payment-provider settlement, OEM telematics, OCPP hardware, native devices, live NASA POWER / Open Charge Map / CARICOM pages | Blocked (external) |

## Preserved Replit corrections (do not regress)

These are covered by their existing tests:
- AB-SEC-01 (proxy destination and redirect refusal);
- AB-ENV-01, AB-ACCESS-01, AB-ENV-02;
- APP-01 to APP-04;
- C2-UI-01 to C2-UI-05.
