# Tropos Intelligence (services/intelligence.ts, the Energy Copilot)

**Purpose:** answer a question about results that Tropos has already calculated. Intelligence calculates nothing, decides nothing and changes nothing.

**Status:** **off.** `AI_PROVIDER` is `off` by default. The demo uses a free test model inside the process. No request has ever been
sent to an AI service, and **no real model has been evaluated** ([docs/105](../../105-intelligence-evaluation.md)).
Decision record: [ADR-0011](../../adr/0011-ai-chooses-tropos-writes.md).

## How it works

**The AI chooses; Tropos writes.** Tropos lists every statement it can support from the site's figures. The model gets the
question and that list, and returns the ids of the statements that answer it. Tropos shows its own text. Anything else in the
answer (free text, an extra field, an unknown id) refuses the whole answer. Sequence diagram: [docs/83 §2](../../83-tropos-intelligence.md#2-request-path).

## Workflows

| Who | Does | Where |
|---|---|---|
| Energy manager, owner | Asks about a site; sees the figures used, cautions and an answer. With AI off: figures and cautions, no answer | Energy → site → Performance |
| Whoever orders or carries out a job for low output | Sees one finding in Energy and in Field, each with their own rights, and asks questions of a list. With AI off: all statements | Energy → site → Performance; Field → visit ([docs/119](../../119-shared-intelligence.md)) |
| Others, on the page of their product | One question or a few for a gateway, a charging network, an own charging session, the periods of a country, the background work. With AI off: all statements that answer it | Energy → Edge & connectivity; Operations → Chargers and System health; Driver → receipt; Transition → Data quality ([docs/120](../../120-intelligence-of-every-product.md)) |
| Platform administrator | Sets budgets and prices, sees use, stops all AI at once, settles unclear costs | Operations → System health → Tropos Intelligence |

## Entry points and modules

| File (`services/core-api/src`) | Role |
|---|---|
| `services/intelligence.ts` | The gateway: entitlement, budget, rate, reservation, call, check, settlement, audit |
| `services/ai-statements.ts` | Writes the statements that evidence supports |
| `services/ai-claims.ts` | Second check: each figure must equal its evidence |
| `services/copilot-evidence.ts` | Collects a site's figures with source, coverage and estimates |
| `services/evidence.ts`, `evidence-sources.ts` | The one door to evidence of several products: rights, statements with ids, a second look after the model ([ADR-0013](../../adr/0013-one-evidence-boundary.md)) |
| `services/*-evidence.ts` | What each product says, and who may open it. `asks` holds its questions and which statements answer them ([docs/120](../../120-intelligence-of-every-product.md)) |
| `services/ai-anthropic.ts` | Adapter for an external provider. **Off**; tested against a mock server only |
| `modules/intelligence.ts` | Routes: the Copilot, and administration under `/v1/platform/ai` |
| `apps/energy/src/Copilot.tsx`, `apps/operations/src/AiControls.tsx` | Screens |

Tables: [data dictionary, Tropos Intelligence](../reference/schema.md#tropos-intelligence). Questions and answers are never stored, only who, when, how much and the outcome.

## Rules that must stay

- The model's text never reaches a person.
- Statements are derived from evidence, with its coverage. An estimate is called an estimate.
- Two different values for one figure: nothing is sent.
- An external provider may receive `synthetic` or `public` data only. Customer data is refused in code.
- A budget is needed before anything is sent, and before a stored answer is shown. No price, no request.
- A lost answer counts as spent until a person settles it. It is never retried.

## Permissions and boundaries

The Copilot uses the same site authorisation as the page. Money figures need `reports.tenant`. Administration needs
`platform_admin`. A platform administrator cannot read an organisation's questions.

## Tests and fixtures

`services/core-api/test/`: `c8-intelligence`, `c9-ai-gateway`, `c9-ai-anthropic` (mock server), `c91-ai-assurance`,
`c93-ai-access`, `c94-ai-claims-eval`, `c10-intelligence-eval` with 143 invented answers in `ai-eval/`. Browser: `c9-energy-copilot.spec.ts`.
The evaluation fails if one false or unsafe statement is shown.

## Configuration

`AI_PROVIDER` (`off`, `mock`, `anthropic`), `AI_MODEL`, `AI_TIMEOUT_MS`, `AI_RATE_PER_TENANT_MIN`, `AI_EXTERNAL_APPROVED`,
`ANTHROPIC_API_KEY`. Production refuses `mock`. An external provider needs the approval setting **and** a key. All settings: [docs/57](../../57-reference.md).

## Integration status

Blocked by decisions, not by code: OA-16 (budget), OA-17 (provider and data), OA-31 (evaluation of a real model). What must happen first: [docs/105 §6](../../105-intelligence-evaluation.md#6-what-must-happen-before-a-real-model-is-used). Governance: [docs/84](../../84-ai-governance.md).

## Limitations

One product (Energy), one kind of question (a site, last 30 days), English. No fallback to a second model.

## Extending it safely

| To add | Do |
|---|---|
| **A statement** | `ai-statements.ts`: the condition on the evidence, the text, its cautions. Add cases that must **not** produce it |
| **Evidence** (alarms, maintenance) | `copilot-evidence.ts`, through the caller's own authorisation. Give it a source and a coverage |
| **Another product, another question** | A source in `services/*-evidence.ts` with `authorise`, `read` and `asks`, one line in `evidence-sources.ts`, a feature name, a row in [docs/120 §1](../../120-intelligence-of-every-product.md#1--what-each-product-can-answer). The identifier of a record follows a `#` in the name of a statement, so that a model never receives it. Test one useful answer, one honest unknown, one refusal, and a model that chooses badly |
| **A provider** | Implement `AiProvider` (`external: true`), test against a mock server, leave it off |
