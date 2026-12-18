# Phase C.3 defects (Tropos Driver QA and C.2.2 follow-up)

**Branch:** `feature/tropos-c3-driver`, from `137d762` (C.2.2 tip, draft PR #19).

**Status values** are those of `consolidated-defect-register.md`: Fixed, Open, Decision, Blocked.

Every "Reproduced" entry was shown failing on the code before the fix, by the regression test named, before the fix was written.

## C.3A: baseline, C.2.2 follow-up, account security

| ID | Severity | Summary | How reproduced | Status | Regression evidence |
|---|---|---|---|---|---|
| DRV-01 | High (crash) | Driver map crashed when a live site's network code was not one of the three fixture networks (e.g. an Open Charge Map or newly onboarded operator) | CI QA sweep on `137d762`: map threw on `NETWORKS[code].color` of `undefined` | **Fixed**: shared `other` network and `networkIdOf()`; map and cluster fall back to it | `apps/driver/test/network-fallback.test.ts` (3) |
| CI-DOCKER-01 | High (release) | Operations container failed to start: `server.mjs` statically imported `tools/demo-status.mjs`, which the image does not contain | CI Docker smoke job on `137d762` | **Fixed**: lazy import inside the demo-only `/demo/status` branch | Operations server tests (12); CI Docker smoke |
| E2E-C2-01 | Low (test) | Browser test still asserted the pre-C.2.2D gap (no vehicle registration control) | CI on `137d762` | **Fixed**: test now asserts the real "Register a vehicle" form | `tests/e2e/operations-phase-c2.spec.ts` |
| FLT-01 | Medium | Archived fleet vehicles still counted in readiness, department vehicle counts, the platform tenant count and the national report; an archived vehicle could still be assigned to a driver or given a telematics consent | `c3-fleet-lifecycle.test.ts` against the C.2.2 code | **Fixed**: `archived_at IS NULL` in those queries and lookups; cost register keeps vehicles archived inside the period | `c3-fleet-lifecycle.test.ts` |
| FLT-02 | Medium | A vehicle could be archived while one of its charging sessions was in progress | same | **Fixed**: archive refused 409 `{reason: active_session}` | `c3-fleet-lifecycle.test.ts` |
| FLT-03 | Medium (commercial UX) | CSV dry run did not report licence headroom or product right, so a customer learned of a refusal only on confirmation | same | **Fixed**: dry run reports `licence {allowed, reason, used, limit, adding}` and an error (enforce) or warning (report mode); the real import still enforces per row in its transaction and answers 409 | `c3-fleet-lifecycle.test.ts`; `c22-fleet-onboarding.test.ts` |
| INV-01 | **High (security)** | Invitation acceptance was not single use under concurrency: the invitation was read outside the transaction and marked accepted without a state guard. Revocation reported success even when an acceptance had already committed | `c3-invitations.test.ts` before the fix: **5 of 5** simultaneous acceptances returned 201 on PGlite and **2 of 5** on PostgreSQL 16; revoke after acceptance returned 200 | **Fixed**: invitation read `FOR UPDATE` inside the accepting transaction, state re-checked, guarded update; revoke is guarded and answers 409 if already accepted | `c3-invitations.test.ts` (PGlite and PostgreSQL), incl. accept/revoke race and cross-tenant revoke |
| INV-02 | **High (security)** | With a real identity provider, anyone holding an invitation link could accept it with **any** signed-in identity: the IdP e-mail was not compared with the invited address. The accepting subject could also be attached to an existing account already linked to a different subject | `oidc.test.ts` "C.3 INV-02" before the fix: an identity with a different verified e-mail got 201 | **Fixed**: OIDC acceptance requires the token's e-mail to equal the invited address (case-insensitive) and not be marked unverified (403); an account linked to another subject, or a subject linked to another account, is refused (409) | `oidc.test.ts` (10) |

## C.3C: vehicles and analytics

| ID | Severity | Summary | How reproduced | Status | Regression evidence |
|---|---|---|---|---|---|
| DRV-02 | Medium (data honesty) | The live build's Analytics screen showed the design's fixed figures (e.g. 142 kWh, 6 sessions, 41% renewable) with **MEASURED** and **ESTIMATED** tags. A banner said they were samples, but every tile claimed a provenance it does not have (same class as DATA-01) | Code review of `AnalyticsScreen.tsx` and `AppState.tsx`: the `analytics` tiles are constants with `measured: true` in both builds | **Fixed**: in the live build every tile and the legend read SAMPLE ("design figures, not measured from your charging or your car"); the demo build is unchanged | e2e `live build: analytics sample figures are tagged SAMPLE…` |

## C.3D: UI/UX and accessibility

The Driver QA sweep now also visits Home charging, Refer & earn, Notifications and Report a problem. It runs at 320, 375, 390, 430 and 768 px.

| ID | Severity | Summary | How reproduced | Status | Regression evidence |
|---|---|---|---|---|---|
| A11Y-C3-01 | Medium (WCAG 1.4.3) | Hero labels on Home charging ("GND-HM-…") and Refer & earn ("CREDIT EARNED") used grey `#5F6270` on dark teal: contrast 2.38:1 | axe in the extended QA sweep at 768 px | **Fixed**: the theme's existing `textOnDarkMuted` (the Phase 5.4 on-dark tone); same visual design | QA sweep gate |
| A11Y-C3-02 | Medium (WCAG 2.5.3) | Notification cards that open a receipt had a spoken name that left out visible text (kind tag, time): axe `label-content-name-mismatch` ×3 | same | **Fixed**: the visible card content names the button; "Opens the receipt" is the hint | QA sweep gate; `driver-ui.spec.ts` notification test |
| UX-01 | Low (content) | "Help & contact" opens the charger-problem form; there is no help or contact content | Exploratory review | **Open (owner content)**: the support channel and hours are not invented here | — |

### Notes

- **INV-02 assumption:** a token with no `email_verified` claim is treated as verified. Some identity providers only issue verified addresses and omit the claim. Choosing an IdP (remaining work A1) must confirm that it either sends `email_verified` or only issues verified e-mail. **Superseded in C.4 (AUTH-C4-01):** a missing claim is now refused unless `OIDC_EMAIL_VERIFIED=implied` is set for an approved IdP.
- **Account recovery** already clears the account's IdP link, so the re-link invitation still works (covered by the existing recovery test, now with the e-mail claim).
- **INV-02 and the smoke tests:** the staging smoke (`scripts/staging-smoke.mjs`) and the container smoke (`scripts/container-smoke.mjs` with `scripts/mock-idp.mjs`) signed in with tokens that had no e-mail, so CI refused them (403) after the fix. Their mock tokens now carry the bootstrapped administrator's invited address. The staging smoke passes locally on PostgreSQL 16; the container smoke runs only in CI (no Docker here).
- **INV-02 test configuration:** the OIDC test file raises the per-IP sign-in limit for the test run only. Before this change it was hitting 429 from repeated acceptances in one file. No assertion was relaxed.
