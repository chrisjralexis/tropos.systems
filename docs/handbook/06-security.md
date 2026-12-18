# 6 · Security model

**Scope:** the controls that exist in code, and where. The threat model, DPIA and incident response are in [docs/17](../17-release-gates.md), [docs/19](../19-privacy.md) and [docs/58](../58-operations-runbook.md); the structured review is in [docs/25](../25-security-review.md). Open risks are in [docs/64](../64-risk-register.md).

## 6.1 · Identity

| Control | Where | Notes |
|---|---|---|
| Managed OIDC provider, authorization code + PKCE; no passwords stored | `auth/principal.ts` `createAuthProvider`; `packages/api-client/src/auth.ts` | `AUTH_MODE=oidc` in staging and production (dev sign-in refused) |
| MFA required for `platform_admin`, `org_admin` and `charge_operator` | `PRIVILEGED_ROLES`, `hasMfa` (amr claim) | Enforced when an identity provider is used |
| Tropos session: 15-minute access token and a rotating refresh token; reuse of a rotated token revokes the session | `modules/auth.ts`, `auth_sessions`, `auth_refresh_history` | `SESSION_SECRET` of at least 32 characters, rotation via `SESSION_SECRET_PREVIOUS` |
| Sign out everywhere and deactivation | `users.session_epoch`; deactivation takes effect on the next request | Dev tokens carry the epoch |
| Web: the refresh token only in an HttpOnly, SameSite=Strict, `__Host-` cookie; CSRF header on `/bff`; access token in memory | `tools/bff.mjs`, `apps/*/server.mjs` | Strict CSP and security headers on every page |
| C.7.2: web OIDC completed **server-side**: `GET /bff/oidc/login` builds the authorization redirect for this app's own root only; `POST /bff/oidc/callback` exchanges the code (PKCE verifier from the page), optionally accepts an invitation with the IdP token, then starts the session. IdP tokens never reach page JavaScript; the page CSP keeps `connect-src 'self'` | `tools/bff.mjs`, `beginBffSignIn` / `completeBffSignIn` | Open redirects refused; only an in-app `#/…` route is restored after sign-in (`safeReturnHash`) |
| Invitations (organisation and Transition): single use, SHA-256 at rest, bound to the IdP's verified e-mail, expire **at** `expires_at`, renewable (superseded history kept); links leave the address bar at once and are e-mailed through the outbox (AES-256-GCM at rest, erased after delivery) | `modules/identity.ts`, `modules/transition-admin.ts`, `services/messages.ts` | `c7-transition-oidc.test.ts`, `c7-messages.test.ts`, `tests/e2e-oidc` |
| Driver: tokens in the platform secure store | `apps/driver/src/data/auth.ts` (expo-secure-store) | `EXPO_PUBLIC_*` values are public: never secrets |

## 6.2 · Authorisation and isolation

**Two layers, both required:**

1. **API checks** (`auth/principal.ts`).
   - Permissions come from roles (`packages/shared/src/rbac.ts`; matrix in [docs/57 §1](../57-reference.md)).
   - `hasPerm(p, perm, tenantId)` works at organisation level; `siteAllowed` adds the site narrowing. **A handler acting on a site must call both.**
   - An object that belongs to someone else returns 404, so its existence does not leak.
2. **PostgreSQL row-level security.**
   - Each request transaction switches to the non-owner role `tropos_app` with the caller's tenant list and user id (`db/db.ts`).
   - Policies use `tropos_visible(tenant_id)` and per-table rules (data dictionary: [reference/schema.md](reference/schema.md)).
   - Personal data has narrower policies; for example, personal vehicles are visible only to their owner.

**Privileged paths.**
- `db.sys()` runs as the owner and bypasses RLS.
- Every call is listed and justified in `docs/security/privileged-paths.json`; `test/privileged-paths.test.ts` fails on an unreviewed one.
- Typical legitimate uses: audit writes, cross-organisation aggregates with suppression, and payment mutations after the permission check.

**Platform staff.**
- `platform_admin` has platform-scope permissions only (organisations, users, audit, aggregates).
- Customer data needs an approved, time-limited **support access grant** (two administrators, `support_access_grants`, `approval_requests`).
- Privileged platform actions need two-person approval.

**Tropos Transition.**
- It has separate jurisdiction memberships with distinct contributor, reviewer and publisher roles.
- The database enforces the workflow, immutability, separation of duties and synthetic-only demo jurisdictions (triggers in migrations 0027–0033), so a direct SQL write as the application role is refused too.

## 6.3 · Data protection

| Control | Where |
|---|---|
| Audit log append-only (the app role cannot update or delete), sealed periodically with a SHA-256 chain | `audit_events`, `audit_seals`, `modules/common.ts` `audit` |
| Append-only histories: reconciliation cases, support cases, incidents, Transition reviews and method decisions | triggers (data dictionary) |
| No caching of API responses (`Cache-Control: no-store`) | `http/app.ts` |
| Logs redacted: no request bodies, no query strings, pseudonymous user ids | `obs/` |
| Uploads: size limits, type sniffing, malware scanning (`UPLOAD_SCANNER=clamav` required in production), private object storage | `modules/assets.ts` (`/v1/documents/upload`), `storage/objects.ts`, `storage/scanner.ts` |
| Vehicle telemetry only under an active, revocable consent | `consents`, `vehicle_telemetry` |
| Data-subject export and erasure, retention policies (pending legal review) | `modules/privacy.ts`, `retention_policies`, [docs/19](../19-privacy.md) |
| Aggregates for institutions suppress small groups, including secondary suppression | `services/aggregate.ts` |
| Secrets never in the repository; `npm run check:secrets` and CI scan | `scripts/check-secrets.mjs` |
| No real-looking contact details: every e-mail address in a tracked file (design references included) must use a reserved domain (`@example.invalid`, `*.invalid`, `example.com`); the same scan fails otherwise. The repository is public | `scripts/check-secrets.mjs` |

## 6.4 · Abuse and availability

- **Rate limits:** per IP for credential endpoints, per account for everything signed in. `RATE_LIMIT_STORE=postgres` shares them across instances.
- **Request limits:** body limits (64 KB JSON, 8 MB energy CSV, 15 MB uploads) and a database statement timeout of 30 s.
- **Webhooks** (`modules/payments.ts`): signed, timestamped, replay-protected and de-duplicated.

## 6.5 · Production start-up guards (`config.ts`, `scripts/profile-smoke.mjs`)

Production refuses to start with any of:
- simulation or auto-seeding;
- dev sign-in, weak or default secrets, or a missing `DEPLOYMENT_PROFILE`;
- `REPORTS_INCLUDE_SYNTHETIC=on`;
- an integration that is not "Approved for production";
- an upload scanner set to `none`.

## 6.6 · Invariants to keep (checklist for reviewers)

- (C.7) Never store a plaintext secret in `outbound_messages.params`, a job payload, an audit record or a log line; secrets go through `queueMessage({ secret })` only.
- (C.7) Any new route that accepts an IdP token from a not-yet-linked person must be added to the middleware's `unlinkedOk` list and verify the token itself.
- (C.7) Cross-product reporting: every institutional response field is disclosure-controlled; a new field needs a review entry in `qa/c7-disclosure-assurance-matrix.md`.


- [ ] A new endpoint checks permission **and**, where it acts on a site, site scope; it has a cross-organisation negative test and an OpenAPI entry.
- [ ] No new `db.sys(` without an inventory entry and a reason.
- [ ] Money: minor units, one currency per sum, idempotency key, unique backstop, no automatic retry of an unknown outcome.
- [ ] Nothing new is cached, logged with personal data, or stored client-side beyond what §6.1 allows.
- [ ] No real equipment, payment or vendor connection without an authorised plan. Equipment control stays disabled.
- [ ] A provider event that contradicts a recorded outcome is held for review (`needs_review`), never applied (Phase 6.4).
- [ ] Reconciliation needs `payments.reconcile`; refunds need `payments.refund`. No role is granted to a person in seed data without a REAP decision.
- [ ] Local periods (receipt year, reporting periods, deadlines) use the organisation's or jurisdiction's zone, never UTC (`localDate`).
- [ ] A dataset that could not be loaded is `null` and shown as "—", never `[]`, `0` or a design sample.
- [ ] The repository is public: `npm run check:secrets` must pass; fixture contacts use `example.invalid` and the 000 exchange; sensitive findings go to the owner privately ([SECURITY.md](../../SECURITY.md)).
