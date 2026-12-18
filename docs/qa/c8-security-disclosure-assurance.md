# C.8 security and disclosure assurance report

**Scope:** C.8.2A disclosure, C.8.2B outbox and jobs, C.8.2C identity and application security, and C.8.4 deployment configuration. Everything here comes from the project's own automated tests and code review. **It is not an independent security assessment.** An external penetration test is scoped in §5.

## 1. Defects found and fixed

| Id | Severity | Reproduction on C.7 (`89e7b3f`) | Root cause | Fix | Regression evidence |
|---|---|---|---|---|---|
| **C8-01** | High (statistical disclosure) | 3 organisations × 10 in January and February (60; 30/30 released). Revised so all 60 fall in February. The frozen model released total 60, January "no data" and February "suppressed", so February = 60. The assessed model published February = 60 without assessing January's change to empty. | Frozen model compared only the total; empty months were never assessed; sticky suppression skipped empty months; withheld responses labelled earlier-hidden months "no data" | Frozen: cell-by-cell identical repeat or withhold. Assessed: empty months assessed. Hidden months never read as "no data". Linked indicators compared on month presence. | `c8-disclosure-revisions.test.ts` (9 cases; 6 fail on C.7) and the existing 53 disclosure tests |
| **C8-02** | Medium | 10 concurrent messages to one address with a limit of 5: **10 queued**. Concurrent identical idempotency key: **unique-violation error (500)** | Count-then-insert without serialisation; check-then-insert on the key | Advisory locks (scope, then recipient); `ON CONFLICT DO NOTHING` returns the first message | `c8-outbox-concurrency` C8-02 (PostgreSQL) |
| **C8-03** | High (duplicate delivery of invitation links) | Provider call in flight while the row stayed `queued`; a second worker (expired job lease) sent again | No claim state or fencing on the message | `sending` state with lease token and expiry (migration 0051); fenced outcome writes; stale lease → resend only via an idempotent provider, else `unknown` | `c8-outbox-concurrency` C8-03 (5 cases) |
| **C8-04** | Medium | "Permanent errors are not retried" was documented but not implemented; ambiguous provider outcomes (timeouts) were retried blindly | No error classification; no timeout | `PermanentSendError`, `AmbiguousSendError`, 30 s timeout | `c8-outbox-concurrency` C8-04 (4 cases) |
| **C8-05** | Medium | A worker whose job lease expired re-queued a job another worker had completed | Job completion not fenced | Attempt number is the fencing token | `c8-outbox-concurrency` C8-05 |
| **C8-06** | Medium (deployment) | Staging compose published 4000/3000/5174/5176 on all interfaces; depended on a local DB; read `S3_ACCESS_KEY_ID` while the API and env template use `AWS_ACCESS_KEY_ID` (keys silently dropped); ClamAV behind an opt-in profile while the scanner defaulted to ClamAV | Template drift | Hardened topology; local override for rehearsal and CI; validator | `scripts/tests/check-deploy.test.mjs`, `node scripts/check-deploy.mjs` |
| **C8-07** | Low (latent) | A reseed's `TRUNCATE users … CASCADE` would wipe AI reference rows (prices, emergency switch) through foreign keys | FK from reference rows to `users` | No FK on those actor columns; a missing switch row fails closed | `c8-intelligence` tests (run after seeding) |

## 2. Disclosure: scenarios now covered

The following are covered by tests:

- Changed published values, under both the frozen and the assessed model.
- Data-presence changes:
  - published → no data;
  - no data → published;
  - suppressed → empty.
- Membership changes: a consent withdrawn or expired, an organisation swapped in or out.
- Annual and monthly relationships: the total minus the visible months.
- Metadata and linked indicators: record presence per month.
- Sequential releases: comparison with the latest release; an identical repeat is allowed.
- Pre-C.7 ledger entries: require an identical repeat.

Reporting remains **off by default** (`CROSS_PRODUCT_REPORTING=off`, pinned in staging, refused in production).

The documented limits of [75 §4](../75-cross-product-reporting.md) remain decisions for an approved methodology:

- the thresholds;
- combinations of three or more releases in assessed mode;
- prior knowledge;
- no noise.

## 3. Outbox and job semantics (after C.8.2B)

| Situation | Behaviour |
|---|---|
| Concurrent requests near a rate limit | Serialised; never exceeds the limit |
| Duplicate dispatch after a job lease expiry | Second worker finds `sending` under a live lease and retries later; never sends twice |
| Worker crash mid-delivery | Lease expires; non-idempotent provider → `unknown` (not resent); idempotent provider → resent with the same key |
| Ambiguous provider response or timeout | `unknown`, unless the provider de-duplicates |
| Cancellation during delivery | Refused (409); only queued messages can be cancelled |
| Invitation renewal during delivery | Old message completes; its link no longer works; new message queued |
| Redaction | Errors stored and logged without addresses, links or tokens (unchanged, still tested) |

## 4. Identity and application security review (C.8.2C)

Existing controls, reviewed and preserved (no changes needed in this phase):

| Area | Control | Evidence |
|---|---|---|
| OIDC flow | Authorization code + PKCE, completed by the web server (BFF); `state` bound to the tab; redirect URI restricted to the app's own host and path | `tests/e2e-oidc`, `tools/bff.mjs`, C.7 evidence |
| Token validation | Signature via JWKS, `iss` and `aud` checked, expiry enforced | auth tests |
| `email_verified` | Required for invitations; explicit `false` refused in both modes; `implied` only for an approved IdP | C.4.6, C.7.2 tests |
| MFA | Platform administrators require MFA; enforced at the IdP for institutional users | platform tests |
| Invitations | Single-use, hashed token, expiry, renewal revokes the old link, token never in IdP URLs or Referer | C.3/C.7 tests |
| Sessions | HttpOnly, Secure, SameSite cookies; short access tokens; rotating refresh tokens with reuse detection; revocation on suspension | auth tests |
| Tenant isolation | Authorisation in code, then RLS as `tropos_app`; cross-tenant negative test per endpoint | contract and isolation tests |
| Privileged paths | Every `db.sys` call counted and justified (`docs/security/privileged-paths.json`) | privileged-path test |

Residual items for C.9:

- Choose and configure the real IdP: MFA policy, session lifetime, account recovery.
- Add a CSP report endpoint.
- Add per-user AI limits.
- Run an external penetration test (§5).

## 5. Penetration-test scope and checklist (for an independent tester)

**In scope (staging only, synthetic data):**

- `operations.staging.` and `energy.staging.` including the BFF routes (`/bff/*`).
- The API through those hosts.
- The OIDC integration with the chosen IdP.
- File upload, with ClamAV.

**Out of scope:**

- Production.
- Real equipment and payment providers.
- Denial of service.
- Social engineering.
- The IdP vendor itself.

Checklist:

1. Authentication:
   - OIDC flow tampering (`state`, PKCE, redirect URI, `iss`/`aud` confusion, unverified e-mail);
   - session fixation;
   - refresh-token reuse;
   - logout and revocation.
2. Authorisation: horizontal and vertical access across two test organisations and each role; platform-admin-only routes, including `/v1/platform/ai*`.
3. Invitations: token leakage, reuse, expiry, renewal race, wrong-person acceptance.
4. Input handling: injection (SQL, header, template, CSV formula); HTML e-mail escaping; upload of malicious files.
5. Disclosure:
   - attempts to infer suppressed values from repeated previews;
   - consent changes;
   - linked indicators;
   - status and metadata.
6. Rate limits and X-Forwarded-For spoofing (proxy hop configuration).
7. AI gateway:
   - prompt injection through evidence labels;
   - attempts to exceed budgets concurrently;
   - output with invented references;
   - access to usage metadata across organisations.
8. Transport and headers: TLS configuration, HSTS, CSP, cookie flags, CORS.
9. Infrastructure: exposed ports, panel access, secrets in images or logs.

Deliverable expected from the tester: findings with severity, reproduction and retest results. **Tropos does not claim this assessment has happened.**
