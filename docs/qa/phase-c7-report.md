# Phase C.7 report: security remediation, identity assurance and pilot readiness

**Branch:** `feature/tropos-c7-pilot-assurance`, based on `ff438bf` (C.6). **Draft PR:** #24, stacked on #23. Nothing is merged into `main`. Nothing is deployed, no paid service is activated, and no real message is sent.

**Authoritative status:** `docs/00-current-status.md`. **Resume notes:** `phase-c7-checkpoint.md`.

## 1. Summary

| Microphase | Outcome |
|---|---|
| C.7.0 | Baseline verified: `ff438bf`, CI run 47819191611 green on all 6 jobs; no earlier C.7 work existed |
| C.7.1 | **Disclosure remediation.** C7-01: a change made by few organisations was released. Fixed with revision control, **frozen** by default plus a tested **assessed** mode. C7-05: consent expiring during review. Fixed by revalidation under lock. C7-06: metadata leaks, including linked indicators. Fixed with one outward status, generic reasons, band rules and linked-indicator constraints |
| C.7.2 | **Institutional onboarding with an identity provider.** C7-02: brand-new users could not accept. C7-03: HTTP 500. C7-04: expired invitations blocked new ones for ever. **C7-07, found in C.7:** web OIDC sign-in was blocked by the apps' own CSP. Sign-in is now completed server-side by the BFF, and a full browser journey runs against a mock OIDC provider |
| C.7.3 | **Transactional communications:** outbox, invitation links stored only as ciphertext, templates, idempotency, retries, rate limits, redaction, administrator view. The provider is **off** outside development |
| C.7.4 | **Energy reporting consent** for Energy-only customers |
| C.7.5 | **Identity and journey review.** Organisation invitations can now be accepted in the browser (C7-08); the deep link survives sign-in (C7-09); an Energy accessibility fix (C7-10) |
| C.7.6 | **Staging preparation:** setup guide (`78-staging-setup-guide.md`), reverse-proxy and Dokploy notes, updated templates, disposable local rehearsal |
| C.7.7 | **Integration and pilot acceptance packages** for Operations, Energy, Driver and Transition (`c7-pilot-readiness-matrix.md`) |
| C.7.8 | Full regression verification (§4) |

## 2. Defects

Every defect was reproduced before it was fixed. The full register is `consolidated-defect-register.md`.

| ID | Severity | Reproduction | Root cause | Fix | Regression evidence | Remaining risk |
|---|---|---|---|---|---|---|
| C7-01 | High | Pure function on the C.6 code. Scenario A: 30 → **35 published**, all from one organisation. Scenario B: 80 → **86 published** (2 organisations). Scenario C: 80 → **92 published** (dominated change) | Only the overall organisation set and the size of the record change were checked, never who made the change | The difference is treated as a release. **Frozen** (default): a released year can only be repeated. **Assessed:** the change must meet the thresholds itself (≥ 3 organisations, ≥ 5 changed records, no organisation above 75 % of the change; absolute values, so deletions and corrections count). The hidden months' combined change is checked too. Pre-C.7 ledger entries are treated as frozen | `c7-disclosure-adversarial.test.ts` (27 tests, both modes); `disclosure.test.ts` (the C.6 case that allowed +6 from two organisations now expects withholding) | Assessed mode compares releases pairwise; combinations of 3 or more releases are not analysed |
| C7-05 | High | Consent expired at T; `review` at T returned **200** (6 of 6 new tests failed on C.6) | Expiry has no event; decisions never re-checked consent | `withdrawLapsed` on list, detail and decision: consents locked `FOR SHARE` (same lock order as revocation); open contributions with a revoked or expired consent are withdrawn with a system event naming the cause. Decisions get 409, and figures are hidden for withdrawn contributions and for returned ones after consent ends. Accepted contributions are unchanged and flagged `consentEndedSinceAcceptance` | `c7-consent-review.test.ts` (exact boundary, list sweep, re-grant, immutable history, expiry vs revocation; PostgreSQL race of acceptance against revocation) | DEC-C7-03 (treatment of accepted contributions) |
| C7-06 | Medium | Linked indicators: after the sessions release, two sessions of one organisation moved; the MWh release showed records = sessions − 2 (**the test fails with the linked check off**). Status, reasons, no-data/suppressed cells and the excluded band distinguished causes | Each indicator was controlled alone; non-figure fields were not treated as disclosures | One outward `withheld` status and one generic reason (the cause is in the audit trail only); all cells suppressed when withheld; excluded records as a band only, shown only for released years when unchanged; linked releases constrain records, organisations and hidden months under one lock | `c7-metadata-disclosure.test.ts`; adversarial linked tests | Zero months in a released year remain visible (documented: hiding them would not protect them) |
| C7-02 | High | OIDC mode: the invitation page offered no sign-in. The callback dropped the link. `/v1/auth/session` refused the new identity (401, by design). The Transition accept route was **refused by the middleware (401 "invalid or expired token")** for any unlinked IdP token | The middleware exempted only the organisation accept route; no sign-in step carried the invitation | Middleware exemption and auth rate-limit group for the Transition route. The invitation travels through a fresh IdP sign-in (`prompt=login`) in session storage, never the URL. The BFF accepts it with the IdP token, then starts the session | `c7-transition-oidc.test.ts`; `tests/e2e-oidc` tests 1–2 | A real IdP is not chosen (DEC-C4-01) |
| C7-03 | Medium | A Tropos session token at the accept endpoint returned **500** | The token verifier threw and was unhandled | 401 with a clear message, on both accept routes | `c7-transition-oidc.test.ts` | None known |
| C7-04 | Medium | An expired invitation blocked a new one (unique pending index) | "Pending" did not exclude expired invitations | Migration **0049**: `superseded_at` / `superseded_by` (deferred FK); index excludes superseded rows; trigger makes final invitations immutable and undeletable. Creating over an expired invitation supersedes it; **renew** endpoint and UI button; expiry is exact | `c7-transition-oidc.test.ts` (including PostgreSQL races: concurrent acceptance, renewal against acceptance) | None known |
| C7-07 | High | Found while building C7-02: the browser fetched the IdP's discovery and token endpoints; every web server's CSP `connect-src 'self'` blocks that. The staging smoke used the mock's `/test/token` shortcut, so the gap was never exercised | Client-side code exchange combined with a strict CSP; no browser test against an IdP | Shared BFF routes `GET /bff/oidc/login` and `POST /bff/oidc/callback`, used by Operations, Energy and Transition. Optional confidential-client secret on the web servers only | `tests/e2e-oidc` (every sign-in goes through it) | Provider-specific behaviour to re-test with the real IdP |
| C7-08 | Medium | Organisation invitations had no browser acceptance screen | Never built | Operations acceptance screen (development and IdP paths) | `tests/e2e/c7-org-invitation.spec.ts`; `tests/e2e-oidc` test 4 | Driver deep link (native package) |
| C7-09 | Low | After IdP sign-in every app landed on `/` | No return path | Validated in-app hash only (`safeReturnHash`), restored after sign-in | `auth.test.ts`; `tests/e2e-oidc` test 1 | None known |
| C7-10 | Low | axe `scrollable-region-focusable` on the Energy portfolio table at phone width | Scroll container not focusable | Focusable, labelled region; no visual change | `tests/e2e/c7-energy-reporting.spec.ts` (phone) | None known |
| C7-11 | Low (pre-existing, intermittent) | CI cross-browser job on `0ae6706`: the WebKit QA sweep once found axe `target-size` on two "REAP Charge · MBIA" map pins, then passed on retry; the CI flaky-test policy failed the job. The code is unchanged since C.6 | The marker-cluster zoom animation briefly draws a pin on both the old and new zoom layers; a scan during the initial animated fit sees two overlapping copies | Cluster animation off and the initial fit not animated (also respects reduced motion); "fly to site" on selection keeps its animation | Driver map, discovery and UI tests, and the QA sweep, in Chromium locally; WebKit and mobile WebKit in the CI cross-browser job | WebKit not available locally; verified only in CI |

## 3. Work by microphase

### C.7.1 Disclosure control
- `services/core-api/src/services/disclosure.ts`:
  - revision modes;
  - per-organisation snapshots (`snapshotOf`), change assessment (`changeOf`);
  - linked releases.
- `modules/ecosystem-reporting.ts`:
  - policy from `CONTRIBUTION_REVISIONS`, default `frozen`;
  - the ledger stores the snapshot and band (it was already sys-only and append-only);
  - linked ledgers loaded under one advisory lock;
  - outward response mapping;
  - lapsed-consent withdrawal.
- Transition UI: the label "Not released".
- Methodology: `docs/75` §4 rewritten.
- Matrix: `c7-disclosure-assurance-matrix.md`.

### C.7.2 Identity and invitations
- Core:
  - middleware exemption;
  - accept routes return 401;
  - renewal and supersede (migration 0049);
  - exact expiry.
- BFF (`tools/bff.mjs`): server-side OIDC.
- API client: `beginBffSignIn`, `completeBffSignIn`, `pendingInvitation`, `safeReturnHash`, `holder.adopt`.
- Transition:
  - invitation screen ("Sign in and accept");
  - the link leaves the address bar at once;
  - Renew button.
- Mock IdP: authorization code + PKCE with a redirect allow-list.
- Browser suite: `tests/e2e-oidc` (4 tests) in the CI e2e job.
- Evidence: `c7-identity-invitation-evidence.md`.

### C.7.3 Communications
- Migration **0050** (`outbound_messages`, `privacy_preferences.notify_email`).
- `services/messages.ts`.
- Job `message.send`.
- Templates: institutional invitation, organisation invitation, operational notification (opt-in).
- `GET /v1/platform/messages` and cancel; Operations **Messages** panel; delivery state in invitation lists.
- Documentation: `docs/77`.

### C.7.4 Energy consent
`apps/energy/src/Reporting.tsx`:
- shown only to an organisation administrator;
- Energy indicators only;
- consent with optional expiry, earlier consent history, own figures, where the data was used;
- confirm before stopping;
- loading, error, disabled and no-jurisdiction states;
- phone and desktop layouts.

### C.7.5 Identity and journey review

| Area | Finding | State |
|---|---|---|
| Account activation | Organisation invitations could not be accepted in a browser (C7-08) | Fixed |
| Sign-in and sign-out | Web OIDC blocked by CSP (C7-07); sign-out revokes at Core and clears the cookie | Fixed; sign-out unchanged and tested (C.6) |
| Session expiry and refresh | Refresh on 401; a network failure keeps the session; refresh-token reuse revokes the family | Unchanged; tested (`oidc.test.ts`, C.6.5) |
| Permission changes | Roles are re-read on every request; a removed role is refused on the next request | Tested (C.6 consent, C.6 Transition role removal) |
| Account deactivation | Sessions revoked; invitations refused for deactivated accounts | Tested (`oidc.test.ts`, `c7-transition-oidc.test.ts`) |
| Organisational membership and tenant switching | `x-tropos-tenant` narrowing; RLS | Tested (C.2–C.6) |
| Failed requests | Every new screen has loading, error-with-retry and disabled states | Reviewed |
| Navigation and return paths | Deep link lost at sign-in (C7-09) | Fixed |
| Interrupted workflows | Invitation sign-in cancelled at the IdP: clear message, invitation still usable; e-mail delivery failure: retried, then visible to administrators | Tested |
| Operations journeys (support cases, failed jobs, maintenance, fleet onboarding, entitlements) | Re-run in the browser and API suites; no new defect found | C.6 tests pass unchanged |

### C.7.6 Staging
- `docs/78-staging-setup-guide.md`, covering 14 sections and a mock-versus-live table.
- `deploy/Caddyfile.example`.
- `compose.staging.yml` and `staging.env.example`: mail, web addresses, BFF client secret, redirect URIs.
- Rehearsal: §4.

### C.7.7 Pilot packages
`c7-pilot-readiness-matrix.md` gives, for each product:
- what exists and what is simulated;
- what is still to build;
- credentials and equipment;
- external dependencies;
- test procedures and acceptance criteria;
- effort;
- readiness by dimension.

The Conference solar PV project is recorded as **planned only**: not commissioned, not connected.

## 4. Verification (C.7.8)

| Check | Result |
|---|---|
| `npm run check` (secrets, types, docs, unit and API tests) | Pass (`0ae6706` tree) |
| Core API on PGlite | 723 passed, 8 skipped (PostgreSQL-only races) |
| Core API on PostgreSQL 16, non-superuser (RLS) | 730 passed, 1 skipped |
| Shared package | 120 passed |
| API client | 10 passed |
| Driver | 53 passed |
| Scripts (node) | 40 passed |
| Browser e2e (Chromium) | Local: 194 passed, 4 skipped, 0 failed (includes C.7 Energy consent, organisation invitation, C.6 suites with the new statuses, QA sweep). CI e2e job: passed, with the identity-provider journeys |
| Identity-provider journeys (`npm run test:e2e:oidc`) | 4 passed, locally and in the CI e2e job |
| Cross-browser (Firefox, WebKit, mobile emulation) | CI. On `0ae6706` the job failed **only** on a flaky WebKit map finding (C7-11, pre-existing); fixed, and the final CI run is reported in the PR |
| Accessibility | axe (WCAG 2 A and AA, serious and critical) in every new browser test, and in the QA sweep (part of the e2e run) |
| Docker container smokes (staging profile; Transition profile) | **Local disposable rehearsal:** image built, both configurations passed. Staging profile: non-root uid 10001, schema at 0050, build id matches, all checks passed. Transition profile: 25 checks passed, clean stop. Also passing in CI |
| Staging smoke (`scripts/staging-smoke.mjs`, PostgreSQL) | All checks passed; Energy production-profile smoke passed |
| Backup, restore and verification drill | Database (tenants 8, sessions 420, payments 420, intervals 13 440) and documents (3 of 3) restored and verified |
| Upgrade migration | A C.6-schema PostgreSQL database with data, including pending and expired invitations, migrated to 0049 and 0050; a repeat run is a no-op; the application role is denied the outbox |
| Secret and history scans | 796 tracked files clean; history: 221 commits, no finding outside the allowlist |
| Dependency and licence review | `npm audit --omit=dev --audit-level=high`: pass. All dependencies: 3 moderate (unchanged Expo chain). Licence inventory: 529 packages, 0 flagged |
| OpenAPI and generated docs | Contract test and doc generators pass |
| Public-data licensing enforcement | Existing licence-guard tests pass |
| Institutional invitation tests | `c7-transition-oidc` 14 + 2 PostgreSQL races; C.6.2 suite |
| Statistical disclosure adversarial tests | 27 (`c7-disclosure-adversarial`), plus `c7-metadata-disclosure` 4, `c7-consent-review` 6 + 1 race |

**Expo tooling advisories:** the same three moderate `npm audit` findings as C.6, all one chain (`minimatch` under `@expo/fingerprint`, build tooling only, not shipped). npm's only fix is a semver-major Expo change, so none was forced; it is recorded for the next Expo upgrade (AGENTS.md: review against the v57 docs first).

## 5. Completion assessment

The per-product, per-dimension table is in `c7-pilot-readiness-matrix.md`.

**Software completion is not real-world validation:** every "real-world validation" cell is 0 %. No real charger, inverter, vehicle, payment, identity provider, e-mail provider, customer or institution has used this software.

| Product | Software | Integration | Security assurance | Deployment | Native | Commercial | Handover |
|---|---|---|---|---|---|---|---|
| Core | 90 % | 55 % | 75 % | 70 % | n/a | 30 % | 90 % |
| Operations | 85 % | 35 % | 75 % | 70 % | n/a | 20 % | 85 % |
| Energy | 85 % | 45 % | 75 % | 70 % | n/a | 25 % | 85 % |
| Driver | 80 % | 30 % | 70 % | 60 % | 35 % | 15 % | 75 % |
| Transition | 85 % | 50 % | 80 % | 70 % | n/a | n/a | 85 % |

## 6. Readiness gates

- **Internal demonstration:** ready.
- **Developer handover:** ready.
- **Controlled closed beta: not yet.** The software blockers for sign-in, invitations and e-mail are fixed and tested against mocks. The remaining blockers are external:
  - a real identity provider;
  - an e-mail provider;
  - owner-controlled hosting with a drill there;
  - an independent penetration test;
  - named incident ownership.
- **Operational deployment** and **commercial readiness:** not yet (`00-current-status.md`).

Passing CI changes none of these gates.

## 7. Revised effort (engineer-days, excluding vendor and legal lead times)

| Area | Estimate | Change since C.6 |
|---|---|---|
| Identity provider configuration and verification | 3–5 | Down from 5–8 (C.7.2) |
| E-mail provider adapter and webhook | 2–3 | Down from 3–5 (C.7.3) |
| Staging provisioning and first rehearsal on REAP accounts | 6–10 | Down from 8–12 (C.7.6) |
| Operations live integrations (package 1) | 22–34 | Detailed in C.7.7 |
| Energy live integrations (package 2) | 15–25 | Detailed |
| Driver native (package 3) | 18–30 | Detailed (was 8–12; device work made explicit) |
| Transition first institution (package 4) | 10–18 | New |
| Penetration test fixes | 5–10 | Unchanged |
| **Total before a controlled pilot** | **about 80–135** | Earlier totals counted some native and integration work under product completion |

**Who does what** is in `c7-pilot-readiness-matrix.md`, last table. In short:
- **Claude** can complete the remaining software items behind existing interfaces (provider adapters, screens, tests).
- **REAP** must choose providers, open accounts, supply equipment and sites, and obtain agreements and approvals.
- A **professional team** should run the on-site equipment tests, the device testing, hosting operations and the independent penetration test.

## 8. Owner decisions (consolidated)

| ID | Decision | Blocks |
|---|---|---|
| DEC-C4-01 | Identity provider (and whether it implies `email_verified`) | Closed beta |
| DEC-C6-01 | E-mail provider, sending domain, template wording | Closed beta (invitations) |
| DEC-C7-01 | Cross-product revision method: keep frozen, or approve assessed after statistical review (part of DEC-C5-01) | Any real use of cross-product reporting |
| DEC-C7-02 | MFA for institutional publishers and reviewers | Transition pilot |
| DEC-C7-03 | Treatment of accepted contributions after consent ends | Any real use of cross-product reporting |
| DEC-C5-01 | Real use of cross-product reporting: thresholds, revision policy, legal basis | As above |
| DEC-C5-02 | Resumed OCPP transactions after a gap | Charging pilot |
| DEC-C5-03 | Who may consent for a customer organisation; default duration | Reporting |
| DEC-C6-02 | Pilot customers and pathways | Pilots |
| DEC-C4-02..04 | Publication rule; pilot jurisdiction; methodology approval | Transition pilot |
| POLICY-01/02 | Trial expiry; seats before a subscription | Commercial pilot |
| Hosting | Provider, region, data residency (docs/67 §2) | Staging |

## 9. Limitations

- All identity-provider testing uses a **mock**.
- No e-mail is sent anywhere.
- The disclosure methodology is **not certified**. The thresholds are demonstration defaults, and assessed mode is not an approved method.
- Native apps are untested on devices.
- The local Docker rehearsal ran on a single machine. It is not a provider environment.
