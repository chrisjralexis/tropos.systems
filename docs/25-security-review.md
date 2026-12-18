> **Historical (Phase 3).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Security model and the risk register](handbook/06-security.md) in the [developer handbook](handbook/README.md).

# 25 · Structured security review (Phase 3)

**Scope:** Core API, Operations, Energy, Driver, database, CI, deployment templates at branch
`feature/tropos-closed-beta-readiness`. **Method:** code review by the development team plus automated
tests. **This is not an independent penetration test.** An independent test by a qualified firm is
still required before external users are invited (release gate C).

Regression tests for findings: `services/core-api/test/security-review.test.ts` (SR-01…SR-06), plus
the earlier suites `security.test.ts`, `oidc.test.ts`, `privacy.test.ts`, `payments.test.ts`,
`integrations.test.ts`, `energy-ops.test.ts`.

## Findings fixed in this phase

| ID | Severity | Finding | Fix | Test |
|---|---|---|---|---|
| SR-01 | Medium | Log/error redaction missed credentials in URL query strings (`api_key=` — the SolarEdge API requires one), webhook signatures and fields such as `apiKey`, `client_secret` | Redaction patterns and sensitive-key list extended | SR-01 |
| SR-06 | **High** | Rate limiter keyed on the first `X-Forwarded-For` value, which any client controls → rotating the header bypassed the sign-in limit (credential stuffing) | Socket address by default; header honoured only for `TRUSTED_PROXY_HOPS`, read from the right | SR-06 (unit + 5-attempt bypass test) |
| P3-1 | High | Strict sign-in limiter also counted token refresh, locking out active users (found in development) | Limited to credential presentations | `oidc.test.ts` |
| P3-2 | Medium | Unknown `ownerType` on documents returned 500; WO assignment accepted any user id | Guard + `eligibleAssignees` validation | `energy-ops.test.ts` |
| P3-3 | Medium | Notifications written inside the business transaction failed under RLS for recipients other than the actor | Written after commit via the privileged path; failures never break the action | `driver-services.test.ts` |

## Review by area

| Area | Assessment | Evidence / controls | Residual risk & open items |
|---|---|---|---|
| Cross-tenant data exposure | Controlled | RLS on every tenant table (`tropos_visible`), app role non-superuser, `own_rows` on personal tables; every endpoint has a cross-tenant negative test; cross-tenant ids return 404 | Privileged `db.sys` paths (notifications, receipts, webhooks, reconciliation) bypass RLS by design — each checks ownership in code; review list in `docs/03-data-model.md` |
| Privilege escalation | Controlled | Permissions derived from memberships only; role switch limited to held roles; org admins cannot grant platform roles; invitations single-use, hashed, expiring | — |
| Authentication bypass | Controlled | OIDC via JWKS (issuer, audience, RS256); dev auth refused outside demo (config + smoke test); forged/unsigned tokens refused (smoke test); MFA (`amr`) required for privileged roles | IdP not yet chosen/configured; MFA enforcement depends on the IdP emitting `amr` |
| Session revocation | Controlled | Tropos sessions: 15-min access token checked against session row and epoch on every request; logout/deactivate/recover revoke immediately; refresh rotation with reuse detection revokes the family | Access tokens stored in `sessionStorage` on web (XSS would expose them) — CSP on Operations; **Energy hosting must add CSP** |
| Insecure object references | Controlled | Documents, payments, receipts, sessions, cases checked by owner/tenant; 404 for non-owners (tests) | — |
| File upload security | Controlled | Type allowlist, magic-byte sniffing, 15 MB cap, safe names, SHA-256 integrity on download, served as attachment with sandbox CSP; private bucket with SSE | Resolved in Phase 4: quarantine → ClamAV (clamd INSTREAM) → release or reject; production requires `UPLOAD_SCANNER=clamav` (A-09). Real clamd is not run in CI (fake-clamd protocol test) |
| Injection | Controlled | Parameterised SQL throughout; the only interpolated fragments are whitelisted constants (SR-03); CSV exports formula-escaped; receipt HTML escaped | — |
| Payment integrity | Controlled (simulated) | Integer minor units; gap-free receipts; refunds via outbox, idempotent; capture only by verified webhook; amount/currency mismatch held; reversals manual; daily reconciliation; delete-protected financial tables | No live provider; PCI scope to be confirmed by a QSA once a provider is chosen |
| Webhook spoofing | Controlled | HMAC-SHA256, timing-safe, 300 s replay window, schema validation, de-duplication, bearer tokens ignored on the route (SR-04) | One shared secret per environment; per-provider secrets when a provider is added |
| API abuse | Partly controlled | Per-IP limits (PostgreSQL-backed outside demo), strict sign-in limit, 64 KB body limit, pagination caps, period caps | No per-account quotas or bot detection; WAF/CDN to be chosen with hosting |
| Sensitive data in logs | Controlled | Structured redacting logger for logs, error reports and alerts (emails, phone-like numbers, JWTs, refresh tokens, keys); client crash reports redacted server-side | Third-party error service not chosen; review its data location |
| Secret management | Partly controlled | No secrets in repo (CI secret scan on tracked files); weak-secret guards; vendor keys referenced by name with rotation path | No secret manager provisioned (REAP decision); `SESSION_SECRET` rotation logs everyone out — dual-key rotation is backlog SEC-10 |
| Dependency vulnerabilities | Acceptable | CI fails on high/critical (`npm audit --omit=dev --audit-level=high`) | 3 **moderate** advisories in Expo build tooling (`minimatch` via `@expo/fingerprint`); fix requires a breaking Expo downgrade; build-time only, not in the API |
| Database permissions | Controlled | App role: no DDL, no identity table reads, no audit updates/deletes, no access to sessions/jobs/rate limits/webhooks; delete triggers on financial and audit tables; backup verify checks privileges | — |
| Privacy & consent | Controlled (pending legal review) | Scoped revocable consent with erasure; export, rectification, erasure workflow; notice versioning; retention sweeps | Privacy notice not approved by counsel (gate C blocker) |
| Aggregate re-identification | Partly controlled | Government reports suppress groups < 5 and are leak-scanned; no identifiers in EV balance (SR-05) | Host-level site views show small counts (SEC-12) |

## Open security issues (carried into the PR)

1. **No independent penetration test** (required before gate C).
2. Energy static hosting must set CSP and hardening headers (SEC-11).
3. Host-level small-count suppression decision (SEC-12).
4. Secret manager, IdP, error reporting and alerting endpoints not provisioned (REAP decisions).
5. ~~Malware scanning of uploads (SEC-08); dual-key session-secret rotation (SEC-10).~~ Both resolved in Phase 4 (docs/41 A-09; docs/26 Phase 4 additions). Current status: [62-developer-handover.md](62-developer-handover.md) §Security.
6. Moderate Expo tooling advisories (monitor; update with the next Expo SDK).
