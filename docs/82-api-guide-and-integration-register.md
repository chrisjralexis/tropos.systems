# API guide and integration register (C.8.5, updated C.9.0.13)

The code-level register is `packages/shared/src/integration-register.ts`; this document expands it. No endpoint, credential, approval or compatibility is claimed beyond the evidence named here.

## 1. Core API guide

| Topic | Current design |
|---|---|
| Versioning | Path prefix `/v1`; additive changes within v1; breaking changes need `/v2` with a deprecation period ([79 §4](79-release-manifest-and-consolidation.md#4-versioning-and-immutable-tags)) |
| Contract | `docs/api/openapi.yaml` (272 operations); a contract test fails if a route is undocumented; generated reference in `docs/handbook/reference/api.md` |
| Browser access | Same-origin: each web app's server (BFF) proxies `/v1` and holds the session in an HttpOnly cookie; CORS is empty by default |
| External and mobile access | Bearer access token (short TTL) plus rotating refresh token; the Driver app uses the API directly. A public `api.` host needs `TRUSTED_PROXY_HOPS=1` ([80 §1](80-dokploy-staging-package.md#1-topology)) |
| Identity | Managed OIDC (authorization code + PKCE, completed server-side); `iss`, `aud`, signature via JWKS, `email_verified` required for invitations |
| Authorisation | Role and permission checks in code, then PostgreSQL row-level security per request (`tropos_app`) |
| Rate limits | Per address (trusted hops only) and per user, shared store in PostgreSQL; sign-in limit ≤ 60/min; e-mail per recipient and per scope; AI per organisation |
| Idempotency | `Idempotency-Key` on money and charging mutations (same key + same body = same response; different body = 409); provider idempotency keys for messages |
| Webhooks (inbound) | Payment webhooks verified by HMAC (`PAYMENT_WEBHOOK_SECRET`), replay-protected and stored before processing; OCPP via the CSMS adapter |
| Webhooks (outbound) | Not offered yet; alerts go to `ALERT_WEBHOOK_URL` only |
| Errors | `{ error: { code, message } }` with stable codes (`packages/shared/src/api-types.ts`) |
| Data honesty | Unknown = `null` (shown as "—"); every reading carries source and freshness (ADR-0008) |

## 2. Integration register

Levels: planned → synthetic contract tested → official specification reviewed → vendor sandbox tested → real equipment verified → approved for production. Only the last level may run in production. Every integration is **read-only** unless stated; equipment control is disabled platform-wide.

| Integration | Level | Account / credentials | Documentation | Restrictions and fees | Data ownership and consent | Remaining work | Tests | Activation conditions |
|---|---|---|---|---|---|---|---|---|
| Huawei FusionSolar northbound API | Synthetic contract tested | Northbound account per plant owner (none held) | SmartPVMS Northbound Interface Reference for that account (not yet obtained) | Vendor rate limits per account; fees unknown (ask Huawei/installer) | Plant owner's data; written consent per site | Obtain account and reference; verify endpoints; 14-day parallel run | `huawei.test.ts` (synthetic server) | Pilot consent, account, verified reference, parallel run passed ([87](87-live-energy-pilot-package.md)) |
| Huawei SmartLogger3000A (Modbus TCP) | Planned | On-site network access | Modbus Interface Definitions for the installed firmware | Local network only; site owner approval | Site owner | Edge gateway selection; register map; on-site approval | — | Same, plus site network approval; read-only registers only |
| SolarEdge Monitoring API | Official specification reviewed | Site API key from a client | Public Monitoring API documentation | Documented daily request limits | Client's data | One key and a 2-week parallel run | Synthetic tests | Key, consent, parallel run |
| Deye / Sunsynk | Planned | — | No official public API confirmed | — | — | Confirm an official programme, else Modbus via gateway | Simulated adapter | Documented API or gateway pilot |
| Victron VRM | Synthetic contract tested | VRM token from an installation | VRM API documentation (review pending) | — | Installation owner | Documentation review, token | Simulated adapter | Consent, token, parallel run |
| Fronius Solar API, SunSpec Modbus | Synthetic contract tested | Local access | Vendor / SunSpec documents | Local network | Site owner | Gateway pilot | Simulated adapters | Gateway pilot |
| CSV import | Approved for production | — | `docs/53-energy-data.md` | — | Uploader's organisation | — | `energy-import.test.ts` | Available |
| CitrineOS / OCPP | Official specification reviewed | Staging CitrineOS instance (none) | citrineos-core source; OCPP 1.6J / 2.0.1 | Charger commands stay disabled | Charge point operator | Staging CSMS; hardware-in-the-loop with one authorised charger | Synthetic OCPP frames | Authorised HIL test plan (docs/06) |
| Payments: WiPay, PowerTranz/FAC | Planned | Merchant accounts (none) | Provider integration guides (not yet obtained) | Card scheme and PCI obligations; provider fees | Payer / merchant | Sandbox accounts, guides, PCI scope review | Provider-neutral simulator | Approved payment plan; sandbox verified |
| Vehicle telematics | Planned | — | — | OEM terms | Vehicle owner / fleet | VIN study, provider choice | Simulated OEM adapter | Consent model, provider contract |
| Weather and public data (NASA POWER, World Bank, Open Charge Map) | In use for public data (licence-guarded) | API keys where required | Provider terms (docs/public-data) | Attribution and licence terms enforced in code | Public data | — | Public-data tests | Active within licence terms |
| Identity provider (OIDC) | Synthetic contract tested | IdP tenant (to be chosen) | IdP documentation | Per-user fees above free tiers | — | Choose IdP; configure MFA, redirect URIs | Mock IdP e2e (`tests/e2e-oidc`) | Staging acceptance S5 |
| Transactional e-mail (SMTP reference adapter) | **Implemented, off** (C.9.0): `createSmtpProvider`, tested against an in-process fake SMTP server | Provider account and sending domain (to be chosen, OA-19) | Provider's SMTP settings | Sending-domain verification (SPF/DKIM/DMARC); volume fees | Recipients' addresses only | Choose a provider; prefer one with an HTTP API that de-duplicates on an idempotency key (SMTP cannot, C9-MAIL-01) | `c9-smtp.test.ts` (7), outbox tests | `MAIL_PROVIDER=smtp` with host and credentials in staging; TLS mandatory; provider chosen |
| Anthropic Messages API (reference AI provider) | **Implemented, off** (C.9.0): `services/ai-anthropic.ts`, `@anthropic-ai/sdk` 1.13.0; structured outputs, token counting, error classification | None held | Anthropic API documentation (SDK 1.13.0) | Paid per token; prices entered in the console with their source; data-processing terms to review | No real customer data to external AI ([84](84-ai-governance.md)) | DPA review; prices; budgets; per-model settlement before any fallback (C9-AI-01) | `c9-ai-anthropic.test.ts` (13, mock HTTP), `c9-ai-gateway.test.ts` | `AI_PROVIDER=anthropic` + `AI_EXTERNAL_APPROVED=yes` + key, only after OA-16, OA-17, OA-31 |
| Other AI providers (OpenAI, Gemini, private or Tropos models) | Planned | None | — | — | Same policy | Adapter behind the same gateway interface | — | Same approvals |
| In-process mock AI | Implemented (demo and tests only) | — | — | Free; refused in production | Synthetic data | — | gateway tests | Demo profile (`npm run demo`) |
| Solis, Sungrow, Growatt, Sigenergy | Planned | — | Official API documentation not yet obtained (OA-29) | Unknown | Plant owner's data | Obtain documentation and terms; synthetic contract tests | — | Documentation reviewed, consent, parallel run |

## 3. Status summary (C.9.0)

The five-level classification used across the C.9.0 deliverables:
- **live-verified:** none;
- **implemented:** CSV import, Huawei northbound (synthetic contract), SMTP, Anthropic, OIDC (mock IdP), public data;
- **specification-reviewed:** SolarEdge, CitrineOS/OCPP;
- **simulated:** Victron, Fronius/SunSpec, payments, telematics;
- **planned:** SmartLogger Modbus, Deye/Sunsynk, Solis, Sungrow, Growatt, Sigenergy, other AI providers.

"Implemented" means the code exists and is tested against a synthetic or mock counterpart. It is **not** a claim that the vendor's live service was used. The energy-brand view is also in the [C.9.0 refinement register §3](qa/c9-refinement-register.md#3-classification-of-multi-brand-energy-integrations-c903).
