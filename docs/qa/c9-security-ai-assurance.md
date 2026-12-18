# C.9.0 security and AI assurance report

This report covers what changed in C.9.0. It extends the [C.8 security and disclosure assurance report](c8-security-disclosure-assurance.md), which still applies.

**This is an engineering self-assessment.** It is not an independent penetration test (OA-21), and passing CI is not a security certification.

## 1. AI gateway: briefed findings and their resolution

Each finding was reproduced with a failing test first, then fixed. The tests are in `services/core-api/test/c9-ai-gateway.test.ts`.

| Briefed finding | Was | Now | Test |
|---|---|---|---|
| Cache before emergency and entitlement checks | A cached answer bypassed the emergency switch and a removed budget | `admit()` before any cache lookup, and again under the budget lock | "emergency off after an answer was cached", "organisation budget removed …" |
| Token estimate | 4 characters per token (can under-reserve) | The provider's `countTokens` when available; else ceil(chars ÷ 2) + 16 | "the reservation estimate is conservative …" |
| Output understatement | Recorded output capped at the reservation | Actual usage, uncapped; overrun alert | "output above the cap is recorded as billed …" |
| Raw provider errors | Provider error text stored in usage and audit | Short code only (`timeout`, `ambiguous_failure`, HTTP class) | "stores only a classification" |
| Concurrent idempotency | A unique-violation could surface as a 500 | `ON CONFLICT DO NOTHING` ⇒ `duplicate`, checked after the budget lock | "the same idempotency key sent concurrently …" |
| Abandoned reservations | Stayed `reserved` for ever | 10-minute `ai.sweep` job ⇒ `unknown` (still counted against the budget); administrator resolves as billed or not billed (audited) | "a reservation that never settles …" |
| Budget rollover | Not tested; month not labelled | Use belongs to the UTC month of its reservation; UI says "UTC month" | "use from the previous month …" |
| Ambiguous outcomes | Not distinguished | Connection loss or abort after sending ⇒ `unknown`, never retried automatically; definite API errors ⇒ released, not billed | `c9-ai-anthropic.test.ts` |
| Zero budget / removal | A zero budget counted as entitled; no removal | A zero budget is not an entitlement; `POST …/budgets/:id/remove` (platform administrators, audited) | "organisation budget removed …"; cross-tenant negative test in `c8-intelligence.test.ts` |

## 2. Anthropic adapter (C.9.0.10A)

- **Off by default.** It is created only when all three are set:
  - `AI_PROVIDER=anthropic`;
  - `AI_EXTERNAL_APPROVED=yes` (the recorded owner approval);
  - a server-side `ANTHROPIC_API_KEY`.
- Configuration validation refuses any partial combination. Production refuses the mock provider.
- **No billable call was made.** All 13 tests drive the real SDK (`@anthropic-ai/sdk` 1.13.0, pinned) against an injected mock `fetch`.
- **Data rules unchanged:** only data classes approved in [84](../84-ai-governance.md) are sent. In C.9.0 no real customer data reaches any provider, because the provider is off everywhere except the in-process mock used by the demo.
- **Limits:**
  - SDK retries are disabled (the gateway decides retries);
  - no server-side fallback model (C9-AI-01);
  - prices must be entered in the console with their source before use.

## 3. Deployment assurance (C.9.0.9B)

| Check | How it is enforced | Evidence |
|---|---|---|
| Resolved compose, not individual files | `check-deploy --resolved` on `docker compose config --format json` | CI container job; 9 validator tests |
| No published ports except loopback in a named rehearsal | Resolved validator | same |
| Private services (DB, worker, ClamAV) off the proxy network | Resolved validator | same |
| No database container in staging (managed PostgreSQL) | Resolved validator | same |
| Proxy hops match the routing (`TRUSTED_PROXY_HOPS`) | Resolved validator | same |
| Database TLS in staging and production | API refuses non-TLS URLs; `verify-full` + CA recommended (`sslrootcert=`) | `config.test.ts`; CI production smoke over `verify-full` |
| Development and staging separated | The rehearsal marker `TROPOS_REHEARSAL=local` is refused by production; CI asserts the rehearsal fails as staging | CI "Resolved deployment configuration" |
| Image provenance | Inactive example workflow: SHA tag, digest, Trivy (blocks HIGH/CRITICAL), CycloneDX SBOM, build provenance, manual approval, rollback by digest | `deploy/publish-image-workflow.example.yml` (not active; C9-DEP-04) |

## 4. Disclosure and messaging regressions

C.9.0 did not change the disclosure engine or the outbox. Their suites ran unchanged and pass on PGlite and PostgreSQL:
- `disclosure*`, `c7-*`, `c8-disclosure-revisions`;
- outbox lease fencing.

**SMTP reference adapter** (`createSmtpProvider`):
- Off unless `MAIL_PROVIDER=smtp` is set with a host and credentials. TLS is mandatory outside the demo profile.
- Classification:
  - 5xx ⇒ permanent;
  - 4xx or provably unreachable ⇒ retry;
  - anything else ⇒ `unknown`, never resent (C9-MAIL-01).
- Error text is never stored. The Message-ID is derived from the idempotency key.
- Tested with an in-process fake SMTP server on 127.0.0.1. No e-mail was sent.

## 5. Penetration-test scope: additions for C.9.0

Add these to the [C.8 checklist](c8-security-disclosure-assurance.md#5-penetration-test-scope-and-checklist-for-an-independent-tester):

1. **AI administration:**
   - `POST /v1/platform/ai/budgets/:id/remove` and `/v1/platform/ai/usage/:id/resolve` as a non-platform user, and across organisations;
   - replaying a resolution.
2. **AI cost abuse:**
   - many concurrent requests with distinct keys against a small budget;
   - long inputs designed to defeat the token estimate;
   - requests timed across the UTC month boundary.
3. **Energy Copilot:** prompt injection through site names, document titles and evidence labels; the output must cite only the evidence given.
4. **Corporate website** (if published): CSP (`script-src 'none'`), no forms, no third-party requests, `noindex` removed only for the approved publication build.
5. **Database transport:** downgrade attempts against the managed PostgreSQL connection (`sslmode`), and certificate validation.

## 6. What remains for independent assurance

- Independent penetration test (OA-21).
- Review of the provider's data-processing terms before any external AI (OA-16, OA-17).
- A manual accessibility audit (C9-A11Y-01). This is not a security item, but it is also a pre-pilot gate.
- Repository visibility and GitHub security features (OA-03).
