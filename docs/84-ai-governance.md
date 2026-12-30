# AI governance framework (C.8.10)

Applies to every AI feature in Tropos. Owner: REAP (AI governance lead, to be named, OA-17).

## 1. Principles

1. **Advisory only.** AI explains results Tropos has calculated. It does not decide, approve, publish or act.
2. **Evidence first.** Every statement cites evidence it was given. Inferences are labelled as hypotheses. Unknown values stay unknown.
   Since C.10 a model writes no text that a user reads: it chooses among statements Tropos wrote ([ADR-0011](adr/0011-ai-chooses-tropos-writes.md)).
3. **Off unless approved.** Each feature, provider, data class and budget is approved separately and recorded.
4. **No silent cost.** Hard budgets, alerts and an emergency switch apply before any paid provider exists.

## 2. Prohibited uses (enforced by design, not only by policy)

AI must never:

- control equipment (inverters, batteries, chargers);
- dispatch batteries or send charger commands;
- start financial transactions, refunds or billing changes;
- suspend or restrict a customer or user;
- publish official statistics or institutional releases;
- change authoritative records (readings, contributions, invoices, audit).

Enforcement: the gateway has no write tools; features gather evidence through existing authorised read paths; equipment control is disabled platform-wide; publication paths require named human roles. A new tool may only be added if it is read-only and passes a governance review.

## 3. Data rules for this phase

| Data class | Mock (in-process) | External provider |
|---|---|---|
| Synthetic | allowed | allowed after approval |
| Public data (licensed) | allowed | allowed after approval, within licence terms |
| Customer (commercial) | allowed (never leaves Tropos) | **refused** |
| Institutional (Transition) | Institutional AI stays **disabled** | **refused** |
| Vehicle | allowed in-process only | **refused** |

No real customer, institutional or vehicle data is sent to external AI providers in this phase. C.9.0 added a real external adapter (Anthropic, off). The refusal above is enforced in the gateway before any reservation, so it applies to that adapter too. Lifting a refusal later needs:

- a data-processing agreement;
- a provider retention and training review;
- customer contract terms;
- per-organisation opt-in.

**C.9.1 additions (enforced in code, tested in `c91-ai-assurance.test.ts`):**

* **Whole request, not only the data class.** An external provider is refused any **typed (free-text) question**, because free text can contain names or customer details whatever the data class says (`free_text_refused`). Only the fixed suggested questions (`COPILOT_QUESTIONS` in `packages/shared`) may go to an external provider.
* **Nothing leaves before admission.** The emergency switch, entitlement and a recorded price are checked **before** any provider call, including token counting, which is itself a call to the provider.
* **Fail closed on cost.** If an external provider cannot count tokens, the request is refused (`token_count_unavailable`); it is not estimated optimistically.
* **Ambiguous provider failures.** A 5xx or overload answer from Anthropic may still have been billed, so it is recorded as an unknown outcome rather than as a definite failure.
* **Circuit breaker.** If an external call costs more than its reservation, the AI emergency switch is turned on automatically (`ai_controls.emergency_off`) until an administrator reviews it.

External AI remains **off by default**, and no paid AI service is connected.

**Evidence of another product** is read only through the boundary of [119](119-shared-intelligence.md): the right is worked out at every request and again after a model, and the evidence has no field for money, names or typed text.

## 4. Lifecycle of an AI feature

1. Proposal: purpose, users, evidence, output schema, prohibited-use check.
2. Evaluation on synthetic data, covering accuracy, citation validity, hypothesis labelling and refusal behaviour. One critical
   failure blocks acceptance. Simulated replies and a real model are evaluated and reported separately ([evaluation](105-intelligence-evaluation.md)).
3. Approval by the AI governance lead and the product owner, with a budget.
4. Pilot with consenting organisations, with human review of outputs.
5. Monitoring: usage, invalid-output rate, user reports, and a cost review each month.
6. Retirement or revision, with a model or prompt change logged as a new version.

## 5. Accountability

- **Audit:** every request is recorded (feature, model, tokens, cost, outcome) without content.
- **Incidents:** a harmful or wrong answer is handled as a product incident. The emergency switch stops all AI immediately.
- **User notice:** every AI answer is labelled as advisory, with its evidence and data-quality basis shown.
