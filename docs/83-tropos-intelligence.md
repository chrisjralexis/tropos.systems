# Tropos Intelligence architecture and AI financial controls (C.8.6–C.8.7)

Tropos Intelligence is a shared capability inside Core. It explains results that Tropos has **already calculated deterministically**. It never computes authoritative figures and never acts. External AI is **off**: `AI_PROVIDER` is `off` by default and production refuses `mock`. One adapter for an external provider exists (§4). It is off and has been tested against a mock server only. For developers: [product guide](handbook/products/intelligence.md).

**Since Stage 2** (30 December 2026) products read each other's findings through one evidence boundary, with two consumers, Energy and Field: [119](119-shared-intelligence.md). Everything below stays as it is.

## 1. Review of existing deterministic analytics

| Area | Functions (`packages/shared/src/domain`, `services/core-api`) | Role for AI |
|---|---|---|
| Energy KPIs | `computePerformance`, `performanceRatio`, `specificYield`, `availability`, `expectedGenerationKwh`, `underperformance` (IEC 61724-1 methods, provenance per KPI) | Evidence; never recomputed by a model |
| Recommendations | `deriveRecommendations` (advisory, with data, assumptions and limitations) | Evidence |
| Transition | indicators, 12-month coverage, NDC progress, comparability | Future evidence (institutional AI stays off) |
| Disclosure | `decideRelease` | Never exposed to AI; suppressed values never become evidence |

## 2. Request path

```mermaid
sequenceDiagram
  participant F as Feature (e.g. Energy Copilot)
  participant G as Gateway (services/intelligence.ts)
  participant DB as PostgreSQL
  participant P as Provider (mock)
  F->>F: authorise caller, gather evidence with existing read paths
  F->>G: ask(feature, tenant, dataClass, question, evidence)
  G->>G: policy: AI_PROVIDER, feature registered, external provider vs data class
  G->>G: write every statement Tropos would make about this evidence
  G->>DB: BEGIN; emergency switch; lock budgets FOR UPDATE; price; rate; reserve worst case; alerts; COMMIT
  G->>P: complete(system, redacted question + list of statements, output cap) with timeout
  P-->>G: ids of the chosen statements, token counts
  G->>G: parse JSON, schema check, every id must have been offered; Tropos's own text is the answer
  G->>DB: settle actual cost (or release / unknown) + audit (metadata only)
  G-->>F: ok + answer, or unavailable/failed + reason
```

## 3. Provider independence

`AiProvider` is `{ name, model, external, complete() }`. Adapters for Anthropic (the reference design), OpenAI, Gemini, private or Tropos-hosted models implement the same interface. Each needs:

- a versioned price row;
- an `external` flag (external providers accept only `synthetic` or `public` data);
- a timeout;
- token reporting;
- `AiProviderError` for definite refusals. Anything else is treated as ambiguous and counted.

Model choice is a deployment setting recorded on every usage row (`provider`, `model`, `price_id`), so each answer can be traced to a model version and price.

## 4. Controls (built in C.8, extended in C.9.0–C.9.2)

| Control | Implementation | Evidence (test) |
|---|---|---|
| Off by default; core works without AI | `AI_PROVIDER=off`; the copilot returns its evidence with `ai_off` | `c8-intelligence` "with AI off" |
| Production refuses the mock; an external provider needs `AI_PROVIDER=anthropic` + `AI_EXTERNAL_APPROVED=yes` + a key (C.9.0) | `loadConfig`, `createAiProvider` | "production refuses the mock provider"; `config.test.ts` |
| Entitlements | An organisation budget row per product with a limit above zero is required, checked **before** any cache hit (C.9.0 AI-01, AI-06) | "without budgets nobody is entitled"; `c9-ai-gateway` |
| Platform-admin-only controls | `requirePlatform` on every `/v1/platform/ai*` route | "only platform administrators" (org admin, member, anonymous refused) |
| Cross-tenant isolation | The copilot uses the existing site authorisation | "cross-tenant" |
| Versioned pricing, fail closed | `ai_prices` (append-only; duplicates 409); no price → `no_price` | "versioned prices", "no recorded price" |
| Concurrency-safe reservation | Budget rows locked FOR UPDATE; worst-case reserve from the provider's token count or a conservative estimate (AI-02); duplicate keys ⇒ `duplicate` (AI-05) | "concurrent requests cannot overspend" (PostgreSQL and PGlite); `c9-ai-gateway` |
| Hard limits and alerts | Refuse if used + reserve > limit; 50/80/100 % alerts once per month | "budget exhaustion is a hard limit" |
| Ambiguous outcomes | Timeout or lost connection → `unknown` (still counted, never retried); definite error → released; abandoned reservations swept to `unknown` every 10 minutes and resolved by an administrator (AI-05) | "mock failures"; `c9-ai-gateway`, `c9-ai-anthropic` |
| Output validation (C.10) | The model returns only ids of statements Tropos wrote (`ai-statements.ts`, [ADR-0011](adr/0011-ai-chooses-tropos-writes.md)). Any text, extra field or unknown id refuses the answer | `c10-intelligence-eval`; "mock failures" |
| Redaction | Addresses, phone numbers, links and long tokens removed before dispatch; dates kept, and evidence-block markers removed (C.10) | "inputs are redacted"; `c10-intelligence-eval` |
| Consistent evidence (C.10) | Two different values for one indicator, or a value that is not a number: nothing is sent (`evidence_inconsistent`) | `c10-intelligence-eval` |
| Data class | External provider + customer data → refused before reservation | "an external provider is refused customer data" |
| Emergency shutoff | `ai_controls`; audited and alerted; a missing row fails closed | "the emergency switch" |
| Rate limit, idempotency, cache | Per organisation per minute; where no organisation pays, per person, who can also use a quarter of the product's budget in a month at most ([120 §3](120-intelligence-of-every-product.md#3--who-may-open-what), `s3-sec-budget`); idempotency key; 10-minute in-process cache (no storage) | "rate limits per organisation…" |
| Metering without content | `ai_usage` and audit hold metadata only; provider errors stored as a short code (AI-04); actual usage settled uncapped with overrun alerts (AI-03) | "metadata only" assertions; `c9-ai-gateway` |
| Rate limit before token counting (C.9.2, AI-C92-02) | The per-organisation limit is checked in the preflight, before `countTokens` (itself a provider call), and again under the budget locks | `c91-ai-assurance` "over its rate limit is refused before token counting" |
| Evidence must support figures (C.9.2, AI-C92-01) | `unsupportedFigures`: every number must equal a value of the evidence it cites, with its sign, unit or currency, at the precision written (fraction ⇄ percent allowed). Since C.10 it is a second check on Tropos's own statements. Otherwise `invalid_output`; the cost is still recorded | `c91-ai-assurance` output evidence validation; `c8-intelligence` invented-figure provider |
| In-flight revocation (C.9.2, AI-C92-03) | After the provider answers, the emergency switch and entitlement are re-checked. If either was withdrawn, the cost is settled (`outcome = withheld`), the answer is not returned and not cached | `c91-ai-assurance` "access withdrawn while a request is in flight" |

Platform console: **Operations → Health → Tropos Intelligence**. It shows:
- budgets with month-to-date use (UTC month), with a remove action;
- the emergency switch;
- a synthetic self-test;
- usage, with a "Not billed" / "Billed" resolution for `unknown` rows.

### Anthropic adapter (C.9.0)

`services/core-api/src/services/ai-anthropic.ts` implements `AiProvider` with the official SDK (`@anthropic-ai/sdk` 1.13.0, pinned):
- structured output via `output_config.format` with the feature's schema;
- `countTokens` for reservations;
- usage from the response (cache tokens counted as input);
- SDK retries off;
- an approved model list (`AI_MODEL`, default `claude-opus-5-5`).

Classification of failures:
- API error responses are definite (released, not billed);
- connection failures and time-outs are ambiguous (`unknown`).

It is **off**. It has been tested only against a mock HTTP server, and no billable call has been made. There are no server-side fallbacks until per-model settlement exists (C9-AI-01).

**Demo:** `npm run demo` uses the free in-process mock with small synthetic budgets, so the Copilot can be shown. Every other profile defaults to off.

## 5. Budget model

- **Scopes:** platform (all AI), product (energy, operations, driver, transition, platform), and organisation × product. All applicable limits must hold.
- **Units:** USD micros. Prices are USD per million tokens, so tokens × price gives micro-USD exactly.
- **Illustrative pilot allowance:** USD 25–50 per month at platform level. This is an example for planning, **not approval to spend** (OA-16).
- **Month:** use belongs to the UTC calendar month in which it was reserved.
- **Built in C.9.0:** the abandoned-reservation sweep (`ai.sweep`); administrator resolution; budget removal.
- **Not yet built:** per-user limits, scheduled monthly reports, budget forecasting, provider-side spend caps, per-model settlement for fallbacks.
