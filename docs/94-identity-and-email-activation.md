# 94 · Identity provider and e-mail activation (C.9.1.6)

**Status: instructions only. No identity provider or e-mail account has been created, and no e-mail has been sent.**
Each step below needs REAP's approval (OA-13, OA-19) and is done in REAP's own accounts. **Never send passwords,
client secrets or API keys through GitHub issues, pull requests, repository files or ordinary documents.** Enter them
directly in the hosting provider's secret store (Dokploy environment secrets or the provider's secret manager).

## 1. What Tropos requires from an identity provider

| Requirement | Why | Where it is enforced |
|---|---|---|
| OpenID Connect discovery and JWKS | Token signature verification | `OIDC_ISSUER`, `OIDC_JWKS_URL` (API refuses to start without them in `AUTH_MODE=oidc`) |
| Authorization code + **PKCE** for the web apps (server-side BFF) and the Driver app | No tokens in URLs; public mobile client | Web servers, Driver |
| **MFA** reported in the `amr` claim (`mfa`, `otp`, `totp`, `hwk`, `swk`, `fido` or `sms`) | Privileged roles must use MFA, or the session is refused | `/v1/auth/session` |
| A verified e-mail claim (`email`, `email_verified: true`) | Invitations bind to the invited address | `OIDC_EMAIL_VERIFIED=required` (the default). Set `implied` **only** if the provider issues verified addresses alone and does not send the claim |
| A stable subject (`sub`) | One person = one identity; a subject cannot be re-bound silently | Invitation acceptance |
| An access-token audience | Tokens issued for other applications are refused | `OIDC_AUDIENCE` |

## 2. Recommendation

1. **Staff and platform administrators:** use the identity provider REAP already runs for its own staff, if it supports conditional MFA and OIDC (for example Microsoft Entra ID or Google Workspace). This keeps the joiner and leaver process in one place.
2. **Customers, institutions and drivers:** a managed customer-identity (CIAM) tenant with OIDC, PKCE, MFA enrolment and e-mail verification. Several hosted services meet every requirement in §1, as do self-hosted options such as Keycloak or ZITADEL. Self-hosting adds patching and availability work that a pilot does not need, so **a managed service is recommended**.
3. **Decide with:** data residency, MAU pricing at pilot and commercial scale, MFA methods (authenticator app at minimum; SMS only as a fallback), custom domain support for the sign-in page, and audit-log export. This is not decided here: it is OA-13.

## 3. Configuration steps (once the provider is approved)

1. Create **one API (resource)** with audience `tropos` (or REAP's choice). Set `OIDC_AUDIENCE` to the same value.
2. Create the **web application** client, confidential, used by the BFF. Register these exact redirect URIs:
   * `https://<operations host>/auth/callback`
   * `https://<energy host>/`
   * `https://<transition host>/`
   * `https://<field host>/`, if Field is chosen

   Store the client secret only as `OIDC_CLIENT_SECRET` on the **web servers**. The API never receives it.
3. Create the **Driver** client, public, with PKCE and the app's redirect scheme. Prefer verified app links or universal links over a custom scheme before a public release (C.9.0 finding).
4. Require MFA for every user, or at least for the groups that receive privileged roles. Confirm that the `amr` claim appears in ID tokens.
5. Turn on e-mail verification. Confirm that `email_verified` appears in tokens.
6. Set `OIDC_ISSUER`, `OIDC_JWKS_URL`, `OIDC_AUDIENCE` and `OIDC_CLIENT_ID` in the environment, then run `cli.mjs verify` ([docs/67](67-deployment-runbook.md)). It checks discovery, the signing keys and the remaining staging checks.

## 4. First administrator onboarding

1. Deploy, let `migrate` finish, and confirm that `/readyz` returns `ready`.
2. On the server: `node services/core-api/dist/cli.mjs bootstrap-admin <administrator e-mail>`. This prints a single-use invitation link that expires in 48 hours.
3. Give the link to the administrator **in person or over an already-trusted channel**. Never post it in an issue or a chat channel.
4. The administrator signs in through the identity provider **with MFA**, using the same verified e-mail address, and accepts the invitation.
5. The administrator creates customer organisations from the platform console. Each organisation's first administrator receives an invitation. Platform administrators cannot become members of customer organisations and see customer data only through time-limited support grants.
6. Record the bootstrap in the change log, with the date, who ran it and the invitation id. Never record the token.

## 5. Transactional e-mail and the SMTP ambiguity

**Today:** `MAIL_PROVIDER=off` in staging and production. Invitations are shared by link, and the outbox records every
message that *would* have been sent (`GET /v1/platform/messages`). The SMTP reference adapter has been built and tested
against a mock SMTP server (C.9.0). It has not sent any real e-mail.

**The ambiguity:** SMTP has no idempotency key. If the connection drops after the message data is sent but before the
server's reply, Tropos cannot know whether the message was accepted. It cannot safely resend either, because the
person could receive the invitation twice, possibly with two different links. The outbox classifies this case as
**ambiguous** (`AmbiguousSendError`). It **never resends automatically**: the message is shown to an administrator,
who decides (C.8.2B lease fencing; `services/core-api/src/services/messages.ts`).

**Evaluation of an HTTP provider adapter:**

| Option | Duplicate risk on retry | Effort | Verdict |
|---|---|---|---|
| SMTP (built) | Ambiguous outcomes need manual review | None | **Adequate for closed beta**: invitation volume is low, and an administrator can resend a link by hand |
| HTTP API *with* an idempotency key (`Idempotency-Key` or equivalent) | None: the provider de-duplicates | One adapter, about 1 day with tests, declaring the provider `idempotent: true` | **Justified once** the chosen provider documents idempotency **and** volume makes manual review a burden |
| HTTP API *without* idempotency | Same as SMTP | One adapter | **Not justified**: it adds code without removing the ambiguity |

**Decision:** **deferred** until REAP chooses the e-mail provider and the sending domain (OA-19). The outbox interface
already supports both kinds of adapter, so this decision does not hold up staging.

**Before enabling SMTP in staging:**

1. Verify the sending domain with SPF, DKIM and DMARC records. These are DNS changes and need REAP's approval.
2. Set `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_SECURITY=starttls`, plus `SMTP_USER` and `SMTP_PASSWORD` in the secret store.
3. Set `MAIL_FROM` to the verified domain, and set the three `WEB_URL_*` values.
4. Send **one** test invitation to a REAP-controlled mailbox, with REAP's explicit approval, before any customer e-mail.
