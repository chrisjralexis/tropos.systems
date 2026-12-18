# Transactional communications (Phase C.7.3)

**Status:** built and tested with development providers only. **No paid provider is activated and no real message is sent.** In staging and production the provider is `off` until REAP chooses one (DEC-C6-01). Until then:
- invitation messages are recorded as `not_configured`;
- an invitation link cannot reach its recipient, because production never displays the link.

## 1. What is sent

| Template | When | Product identity | Link |
|---|---|---|---|
| `invitation.transition` | A platform administrator invites or renews an institutional invitation | Tropos Systems header, "Tropos Transition" | `WEB_URL_TRANSITION/?invite=<token>`, single use, 7 days |
| `invitation.organisation` | An organisation administrator (or REAP) invites a person to an organisation | Tropos Systems, "Tropos Operations" | `WEB_URL_OPERATIONS/?invite=<token>` |
| `notification.operational` | An operational notification marked suitable for e-mail. Today that is only "work order assigned to you" | Tropos Systems, plus the product (Operations or Energy) | The product's address, never a token |

Operational e-mail is **opt-in per person** (`privacy_preferences.notify_email`, default off; `POST /v1/me/privacy` with `notify.email`). The in-app notification is unchanged.

**SMS.** The schema, provider interface and log adapter support `channel: 'sms'`. No template uses SMS yet.

## 2. How it works

```
business transaction ──▶ invitation row + outbound_messages row (token as AES-256-GCM ciphertext) + jobs row {messageId}
                                   (all commit together, or none)
worker (job "message.send") ──▶ lock message ─▶ decrypt ─▶ render ─▶ provider.send ─▶ state "sent", ciphertext erased
                                   failures: retried with backoff; after 5 attempts "failed", ciphertext erased
```

| Requirement | Implementation | Test (`test/c7-messages.test.ts`) |
|---|---|---|
| Provider interface | `MessageProvider.send(message) → providerMessageId` (`src/services/messages.ts`) | All |
| Test and development adapters | `log`: metadata only, never the address in full, the body or a link. In test it keeps the rendered message in memory. `off`: nothing sent; message marked `not_configured` | "with no provider configured…" |
| Templates | Plain text and HTML; Tropos Systems header plus the product name; every value HTML-escaped | "HTML templates escape every value" |
| Secure invitation links | The token is generated once; the invitation stores its SHA-256; the message stores it only as ciphertext, under a key derived (HKDF) from `SESSION_SECRET` | "stored only as ciphertext" |
| No plaintext token at rest | Not in `outbound_messages.params`, the job payload, audit records or logs | "stored only as ciphertext" |
| Idempotency | Unique `idempotency_key` (`invitation:<id>`, `notification:<id>`); delivery sends only from `queued`, under a row lock | "idempotent" |
| Retries | The existing job queue (exponential backoff); at most 5 provider attempts, then `failed` | "a failing provider is retried…" |
| Failure tracking | `state`, `attempts`, `last_error` (redacted), `sent_at` | Same |
| Administrator visibility | `GET /v1/platform/messages` and the Operations platform console's **Messages** panel. Recipients are redacted; no bodies, links or secrets. Invitation lists show each invitation's delivery state | "administrators see delivery state" |
| Sensitive-data redaction | Provider errors are stripped of addresses, URLs and token-like strings before storage or logging | "secrets… errors are redacted" |
| Rate limiting | Per recipient (`MAIL_RATE_PER_RECIPIENT_HOUR`, default 5) and per organisation or jurisdiction (`MAIL_RATE_PER_SCOPE_HOUR`, default 200). Excess messages are recorded as `rate_limited`, without a secret | "rate limits" |
| Token retention | Ciphertext is erased on send, final failure, cancellation, rate limiting, renewal of the invitation, or expiry. The daily retention job also erases any expired secret. A database check forbids a secret on a message that is not `queued` | "a secret that expires…", "cancel" |
| Delivery status and bounces (future) | `delivered_at` and `bounced_at` columns and the `delivered` and `bounced` states are reserved. A provider webhook route is to be added with the provider (signature-verified, like the payment webhook) | Not built |

**Key rotation.** If `SESSION_SECRET` changes while messages are queued, their secrets cannot be decrypted. Those messages fail with a clear error, and the administrator renews the invitation. `SESSION_SECRET_PREVIOUS` is not used for message secrets, deliberately: a link should not outlive a rotated key.

### C.8.2B delivery fencing (migration 0051)

- **Claim and lease.** A worker claims a message by moving it from `queued` to `sending`, with a random lease token and a lease expiry (120 s). The provider call is bounded at 30 s, so no lease renewal is needed during a call. Only the holder of the current token records the outcome.
- **Stale lease.** A message still `sending` after its lease expired has an unknown outcome. It is resent only through a provider that de-duplicates on the message's idempotency key. Otherwise it becomes `unknown` and an administrator decides; for an invitation, they renew it. A late definite success still replaces `unknown`.
- **Error kinds.** `PermanentSendError` fails at once. `AmbiguousSendError` and timeouts are treated like a stale lease. Any other error is retried with backoff, up to 5 attempts.
- **Rate limits** are serialised with transaction-scoped advisory locks (scope first, then recipient). A concurrent duplicate idempotency key returns the first message.
- **Job queue fencing.** The job queue fences completion on the attempt number, so a worker whose job lease expired cannot undo another worker's result.
- **Cancellation and renewal.** An administrator can cancel only a `queued` message. Renewing an invitation cancels queued messages for the old link; a message already `sending` completes, but its link no longer works.
- Tests: `services/core-api/test/c8-outbox-concurrency.test.ts`, on PGlite and PostgreSQL.

## 3. Activating a real provider (owner decisions and steps)

None of this has been done. REAP decides and provides:

| # | Decision or item | Notes |
|---|---|---|
| 1 | **Provider** (DEC-C6-01) | Any transactional e-mail service with an API, sender-domain authentication, bounce and complaint webhooks, and a data-processing agreement acceptable for Grenada and the region. Selecting one is a commercial and legal decision |
| 2 | **Sender domain and address** | For example `no-reply@<REAP domain>`, set as `MAIL_FROM`. Must be a domain REAP controls |
| 3 | **DNS records** (at REAP's DNS host) | **SPF**: TXT on the sending domain including the provider's include. **DKIM**: the provider's CNAME or TXT selector records. **DMARC**: TXT at `_dmarc.<domain>`, starting with `p=none; rua=mailto:<REAP mailbox>` for monitoring, then tightened. Optionally a custom return-path or bounce domain (CNAME), as the provider specifies |
| 4 | **Credentials** | The provider's API key, held only in the hosting platform's secret store (never in the repository or `.env` in git). Scope it to sending only |
| 5 | **Web addresses** | `WEB_URL_TRANSITION`, `WEB_URL_OPERATIONS`, `WEB_URL_ENERGY` set to the public https addresses. Startup refuses non-https addresses outside the demo once a sending provider is set |
| 6 | **Engineering** (about 2–3 engineer-days) | Add the adapter behind `MessageProvider` (a `MAIL_PROVIDER` value), map provider errors to retryable or permanent, add the signed webhook for delivered, bounced and complaint events, and run a staging test plan to REAP-controlled test inboxes only |
| 7 | **Content approval** | Wording of the three templates, in English. REAP's support contact in the footer (UX-01) |
| 8 | **Limits** | Confirm the hourly limits for real volumes |

**Production rules already enforced:** `MAIL_PROVIDER=log` is refused in staging and production; the default there is `off`; production never returns an invitation token in an API response.
