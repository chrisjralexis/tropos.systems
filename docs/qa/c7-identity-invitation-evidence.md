# C.7 identity and invitation evidence (C.7.2)

**Scope:** institutional (Tropos Transition) invitations with a managed identity provider, and the web sign-in that all three web apps share. Every person is synthetic (`@example.invalid`).

The identity provider in tests is a **controlled mock** (`scripts/mock-idp.mjs` and an in-process JWKS). It is not a real provider: no production identity provider has been selected or connected (DEC-C4-01).

## 1. Defects

| Id | Severity | Reproduction (C.6 code, `ff438bf`) | Root cause | Fix | Regression evidence |
|---|---|---|---|---|---|
| **C7-02** | High: blocks institutional onboarding with any real IdP | Opening `/?invite=…` in OIDC mode showed only "Sign in first, then open the link again". After sign-in, the callback replaced the URL with `/`, so the invitation was lost. A new person could not get a session either: `/v1/auth/session` returns 401 "no Tropos account is linked" until an invitation is accepted. With an IdP token, `/v1/transition/invitations/accept` was refused by the auth middleware with **401 "invalid or expired token"**, because only `/v1/invitations/accept` was exempt from account lookup | (1) No sign-in step that carried the invitation through the IdP round trip. (2) The middleware's unlinked-identity exemption omitted the Transition route | (1) The invitation screen collects the person's name and starts a **fresh** IdP sign-in; the invitation travels in this tab's session storage, never in the URL. The web server (BFF) exchanges the code, accepts the invitation with the IdP token, then starts the Tropos session. (2) The Transition accept route is exempt from the session-account lookup and rate-limited as an auth route | `c7-transition-oidc.test.ts` "reproduced…" and "new person…"; browser: `tests/e2e-oidc` test 1 |
| **C7-03** | Medium | The C.6 page sent its **Tropos session token** to the accept endpoint. `deps.auth.verify` threw, giving **HTTP 500** | Accept expects an IdP token but did not handle any other token | Both accept routes (Transition and organisation) answer **401** with a clear message. The BFF now sends the IdP token server-side, so the page never needs one | "reproduced…: a Tropos session token is not an identity token (401, not 500)" |
| **C7-04** | Medium | Invite → let it expire → invite the same person to the same role: refused by the unique index `transition_invitations_pending (email, jurisdiction, role) WHERE accepted_at IS NULL AND revoked_at IS NULL`, permanently | "Pending" did not exclude expired invitations, and there was no renewal | Migration **0049**: `superseded_at` / `superseded_by` (deferred FK). The unique index now excludes superseded rows, and a trigger makes accepted, revoked or superseded invitations final and undeletable. Creating over an **expired** invitation supersedes it automatically. **Renew** (`POST /v1/transition/admin/invitations/{id}/renew`, with a UI button) issues a new link for a pending or expired one; the old token stops working at once. Acceptance now expires **at** `expires_at` (previously only after it) | "C7-04 reproduced and fixed", "renewal rotates the link", PostgreSQL race "renewal racing acceptance" |
| **C7-07** (found in C.7) | High: blocked web sign-in for all three apps with any real IdP | The browser completed OIDC itself: it fetched the IdP's discovery and token endpoints from page JavaScript. Every web server sends `Content-Security-Policy: connect-src 'self'`, which blocks those requests. The staging smoke never noticed, because it uses the mock provider's `/test/token` shortcut instead of a browser sign-in | Client-side code exchange combined with a strict CSP; untested in a browser | Shared BFF routes `GET /bff/oidc/login` (builds the authorization redirect) and `POST /bff/oidc/callback` (server-side code exchange with PKCE, optional confidential client secret, invitation acceptance, then session). Operations, Energy and Transition all use them (`beginBffSignIn` / `completeBffSignIn`). The IdP token never reaches page JavaScript | `tests/e2e-oidc` (the administrator's own sign-in and every invitee sign-in go through it) |

## 2. The journey (tested in Chromium, `tests/e2e-oidc/invitation-journey.spec.ts`)

| # | Step | How | Checked |
|---|---|---|---|
| 1 | Institutional administrator issues an invitation | Platform administrator signs in with MFA through the BFF; Onboarding → Invite | Sandbox link shown (production: e-mailed, never shown) |
| 2 | An entirely new person receives it | Fresh browser context, no Tropos account | No `users` row exists for the address |
| 3 | Opens it | `/?invite=…` | Token removed from the address bar at once (`/?invitation=1`); no serious or critical accessibility violation |
| 4 | Authenticates with the IdP | "Sign in and accept" → `/bff/oidc/login?fresh=1` → provider (`prompt=login`) | Token never sent to the IdP in a URL or `Referer` (`Referrer-Policy: no-referrer`) |
| 5 | Invitation context preserved | Session storage of this tab, bound to the PKCE `state` | State mismatch refused |
| 6 | Verified identity matched | Core checks the IdP token's `email` and `email_verified` against the invitation | Wrong person and unverified address refused in the browser; the invitation stays usable |
| 7 | Invitation accepted | BFF → `POST /v1/transition/invitations/accept` with the IdP token | Single use; a second attempt is refused |
| 8 | Institutional membership created | `transition_members` row; no commercial membership | `/v1/me` memberships are empty |
| 9 | Legitimate Tropos session | BFF → `/v1/auth/session`; refresh token in a new HttpOnly cookie | Reload keeps the session; no JWT in page storage or cookies readable by script |
| 10 | Enters Transition with the right permissions | Home screen | Role badge "contributor", one jurisdiction only |

## 3. Security matrix

API tests are in `services/core-api/test/c7-transition-oidc.test.ts` and pass on PGlite and on PostgreSQL 16 as a non-superuser. Browser tests are in `tests/e2e-oidc`.

| Case | Result | Where |
|---|---|---|
| New user | Account created at acceptance, linked to the IdP subject; session only afterwards | API, browser |
| Existing user (linked) | Role added; no new account; commercial memberships unchanged | API |
| Wrong e-mail | 403; browser shows "different e-mail address" | API, browser |
| Unverified / missing e-mail | 403 | API, browser |
| E-mail differing only in case | Accepted (addresses are compared case-insensitively) | API |
| Wrong issuer, wrong audience, expired token, wrong signing key, no token | 401; invitation untouched | API |
| Expired invitation | 422 | API |
| Exact expiry boundary | Valid 1 ms before `expires_at`, refused at it | API |
| Revoked invitation | 422; cannot be renewed (409) | API |
| Superseded (renewed) link | 422 | API |
| Duplicate pending invitation | 409 | API |
| Concurrent acceptance (3 parallel requests) | Exactly one 201 | PostgreSQL |
| Renewal racing acceptance | Exactly one succeeds | PostgreSQL |
| Conflicting institutional roles (real jurisdiction) | 409 at invitation and at acceptance | API |
| Platform administrator invited / accepting | 403 | API |
| Disabled account | 403 at acceptance; no session | API |
| IdP subject already linked to another account | 409 | API |
| Account already linked to another subject | 409 | API |
| MFA | Unchanged: privileged commercial roles still need MFA after an institutional acceptance. Transition roles do not require MFA today; the session records `mfa: false` (decision **DEC-C7-02**) | API |
| Session fixation | Acceptance never returns a token. The session is created by the BFF with a new refresh cookie; any existing session in the tab is signed out before an invitation sign-in | API, browser |
| Open redirect | `/bff/oidc/login` accepts only this app's own root (or `/auth/callback` for Operations), same host; anything else is 400. The mock provider refuses unregistered redirect URIs. No post-sign-in target is ever taken from the URL | Browser |
| Forged callback | Missing CSRF header or foreign `Origin`: 403. Made-up code: 401 and no cookie | Browser |
| Token leakage | Invitation tokens are stored only as SHA-256, never in audit records, never returned in production, removed from the URL, not sent to the IdP. IdP tokens stay server-side | API, browser |
| Cross-jurisdiction isolation | An LC contributor gets 404 for GD; the browser shows one jurisdiction | API, browser |
| Commercial versus institutional isolation | No `memberships` rows created | API |

## 4. Not covered (and why)

- **A real identity provider.** Not selected (DEC-C4-01). The provider-specific checks (claims mapping, MFA `amr` values, `prompt=login` support, registered redirect URIs) must be repeated against the chosen provider in staging.
- **E-mail delivery of the link.** That is C.7.3. Until then a production invitation cannot reach its recipient, because the link is never displayed in production.
- **Native (Driver) sign-in** uses the platform's auth session and secure storage. It is unchanged here and covered in the native acceptance matrix (C.7.7).
