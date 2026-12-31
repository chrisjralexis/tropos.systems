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
| **MFA** reported in the claim `amr`, a list with one of `mfa`, `otp`, `totp`, `hwk`, `swk`, `fido`, `sms` (Entra: `mfa` and nothing else) | `platform_admin`, `org_admin` and `charge_operator` get no session without it: 403 `mfa_required`. **A claim that is missing counts as no second factor.** Other roles get in, and their session is marked as one without it. Tropos never asks for the second factor itself | `/v1/auth/session` |
| A verified e-mail claim (`email`, `email_verified: true`) | Invitations bind to the invited address | `OIDC_EMAIL_VERIFIED=required` (the default). Set `implied` **only** if the provider issues verified addresses alone and does not send the claim |
| A stable subject (`sub`) | One person = one identity; a subject cannot be re-bound silently | Invitation acceptance |
| An audience: of an API, in the access token; or the client ID itself, in the ID token | Tokens issued for other applications are refused | `OIDC_AUDIENCE`; staging and production do not start without it |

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

## 6. Microsoft Entra ID

**It can be used with the integration that exists; nothing was built beside it.** Until 31 December 2026 it could not: Tropos sent Core the access token, which at Entra belongs to Microsoft Graph; it asked for `email_verified`, which Entra does not send; and it took the name
of a single method (`otp`, `sms`, `hwk`) for a second factor. All three are corrected ([`auth/entra.ts`](../services/core-api/src/auth/entra.ts)) and tested with **invented tokens in the shape of Entra's** (`services/core-api/test/s6a-entra.test.ts`).
**No directory of REAP was opened, and nobody has signed in through the real service.** The first sign-in there is acceptance test S5. What Microsoft sends is taken from its public reference, read on 31 December 2026:
[ID token](https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference), [optional claims](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims-reference), [redirect addresses](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url).

### 6.1 Registration (by REAP's administrator, once)

| | Set | Why |
|---|---|---|
| 1 | *App registrations → New*, name "Tropos staging", **Accounts in this organizational directory only** | One directory. Tropos refuses `common`, `organizations`, `consumers` and personal accounts: with them everybody who has a Microsoft account could sign in |
| 2 | Platform **Web**, not "Single-page application", with exactly: `https://operations.staging.<domain>/auth/callback`, `https://energy.staging.<domain>/`, and if chosen `https://field.staging.<domain>/`, `https://transition.staging.<domain>/` | The web server exchanges the code, with PKCE and a secret. No implicit grant, no wildcards |
| 3 | *Certificates & secrets*: one client secret with an end date, **straight into the server's store** as `OIDC_CLIENT_SECRET`. Note the date: on that day all sign-ins stop | Only the web servers get it |
| 4 | *Token configuration → Add optional claim → **ID***: `email`, **`xms_edov`** and **`amr`** (`amr` may have to be added in the manifest, under `optionalClaims.idToken`) | Without `xms_edov` nobody can accept an invitation; without `amr` no administrator gets in. Both fail closed. `OIDC_EMAIL_VERIFIED` stays on `required`; Core does not start with `implied` and Entra |
| 5 | No claims for groups or roles, no permissions beyond `openid`, `profile`, `email` | Tropos ignores groups and roles in the token. Many groups make the token too large (limit: 8 KB) |
| 6 | *Enterprise applications → Tropos staging → Properties*: **Assignment required: yes**, and assign the people | A first list of who may try at all |
| 7 | One registration for all products of one environment; staging and the pilot each have their own | `sub` belongs to a registration. With another one everybody is a stranger and has to be linked again (6.4) |

### 6.2 Settings

```
OIDC_ISSUER=https://login.microsoftonline.com/<directory (tenant) ID>/v2.0
OIDC_JWKS_URL=https://login.microsoftonline.com/<directory (tenant) ID>/discovery/v2.0/keys
OIDC_CLIENT_ID=<application (client) ID>
OIDC_AUDIENCE=<application (client) ID, the same>
OIDC_CLIENT_SECRET=<secret>
```

No slash at the end of the issuer. `OIDC_EMAIL_VERIFIED` stays `required`; the compose file fixes it. Core and `npm run preflight:staging` name what does not fit.

### 6.3 What Tropos reads, and what it does not

| Claim | Used for | If it is missing or wrong |
|---|---|---|
| `iss`, `aud`, signature, `exp` | Is it from REAP's directory, for this registration, and current | 401 |
| `sub` | Who somebody is, once linked | 401 |
| `email` with `xms_edov` true | **Only** when an invitation is accepted: it must be the invited address, and its domain one whose owner Entra has verified | 403, and the invitation stays usable |
| `amr` with `mfa` | Second factor, for administrators | 403 `mfa_required` |
| `name`, `preferred_username`, `oid`, `tid`, `roles`, `groups` | Nothing | — |

**No domain gives a right.** Somebody with a REAP address and no invitation is a stranger. An example, with invented people: *Ada* (`ada@staff.example.invalid`) is invited as `energy_manager` of one organisation; she opens the link, signs in, and holds that one role there. *Ben*, a colleague with the
same domain, signs in just as well at Entra, and Tropos answers "no Tropos account is linked to this identity".

### 6.4 People, from the first day to the last

| | How |
|---|---|
| **Organisation and role** | Always by invitation in Tropos, by somebody who administers that organisation (Operations → *Users & access*). Never from Entra |
| **First administrator** | `bootstrap-admin`, §4 |
| **Second factor** | Demanded at Entra: security defaults, or a Conditional Access policy for this application (needs a licence for it). Tropos checks the result and asks for nothing |
| **Session** | Access 15 minutes, renewed by itself for at most 30 days since the sign-in (`REFRESH_TOKEN_TTL_DAYS`, 1 to 90; **for staff we recommend 7**). Then a new sign-in at Entra |
| **Sign-out** | Ends the session of Tropos at once. It does **not** sign out of Microsoft: on a shared computer sign out there as well. An invitation always asks for a new sign-in |
| **Somebody leaves** | **Two steps, both on the same day: block the account in Entra, and deactivate the person in Tropos.** Blocking in Entra alone prevents a new sign-in, but an open session of Tropos goes on until it ends (above). Deactivating in Tropos ends everything there at once. Tropos hears nothing from Entra |
| **Address or name changes** | Nothing to do: `sub` stays |
| **Lost telephone, forgotten password** | At Entra. Tropos holds neither |
| **Account made anew at Entra** | Another `sub`, so a stranger. Account recovery: `POST /v1/users/{id}/recover` by an administrator of every organisation the person belongs to. All sessions end, a new link is made for the same address, roles stay. **There is no button for it yet**, so it is a request that a developer or administrator sends by hand |
| **Entra is away** | Who is signed in works on; nobody new gets in. **Keep two platform administrators,** and at Entra an emergency account of REAP that no policy can lock out |

### 6.5 Staff and customers

One environment has **one** identity provider. For staging that is REAP's directory, and only REAP's people are on it. Customers do not need Microsoft 365, and Tropos must not come to need it:

- **The first pilot:** either people of the two customers as guests in REAP's directory. Their address must carry `xms_edov`: according to Microsoft that is so for Microsoft and Google accounts and for the one-time code by e-mail, not for a login through another company's SAML. Try it with one guest first.
  Guests can be seen by REAP's directory administrators, and their second factor has to be demanded by REAP's policy.
- **Or, and in any case before customers pay:** a provider for customers (§2, 2) for everybody, with REAP's staff in it as well. Changing the provider changes every `sub`: each person is linked again by account recovery (6.4). With ten people that is bearable; with a hundred it is a project. **So decide it before the second pilot.**
- Staff of Tropos and people of customers stay apart in Tropos itself, whatever the provider: a platform administrator can never be a member of a customer's organisation, and sees customers' data only with an approval that ends by itself.

### 6.6 Before anybody else is invited (S5, by a person)

1. Sign in **with** the second factor: administrator pages open. 2. Sign in without it (a test account outside the policy): 403. 3. Accept an invitation with another account of the same domain: 403. 4. Deactivate that test account in Tropos while it is signed in: its next click ends at the sign-in.
5. In the token of a test account (Entra: *Sign-in logs*, or the tool of Microsoft for reading tokens, never with an account of an administrator) `amr`, `email` and `xms_edov` are there.
