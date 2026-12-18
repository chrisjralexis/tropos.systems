# Energy Copilot specification and demonstration (C.8.8)

Status (C.9.0): **API and UI implemented.** The Copilot card is on the Energy site's Performance tab (`apps/energy/src/Copilot.tsx`) and calls `POST /v1/energy/sites/{id}/copilot`. It runs with the in-process mock model in the demo. The Anthropic adapter exists but is off ([83](83-tropos-intelligence.md#anthropic-adapter-c90)). Customer data is never sent to an external model.

## 1. Purpose

Help energy managers understand a site's calculated performance: what the indicators show, which data is missing or simulated, and which on-site checks are worth considering.

## 2. Behaviour

| Rule | How |
|---|---|
| Authorised read-only tools | Evidence comes from `sitePerformance` (last 30 days) through the caller's existing site authorisation; savings only with `reports.tenant` |
| Validated engineering calculations | Indicators are computed by IEC 61724-1-based functions; the model explains them and never calculates |
| References | Each finding cites evidence refs (`kpi:<id>`); the gateway rejects answers citing anything else |
| Data-quality labels | Every evidence item carries the site's data basis (measured, mixed, synthetic, none) |
| Hypotheses flagged | Findings are `observation` or `hypothesis`; possible causes (soiling, shading, availability, sensors) are hypotheses |
| Degradation | AI off, over budget, not entitled or emergency off → evidence returned, `answer: null`, `ai.reason` |
| No action | No write tools; the notice states it is advisory |

## 3. Response shape

`{ energySiteId, period, dataBasis, evidence[], answer: { summary, findings[{statement, kind, evidence[]}], limitations[] } | null, ai: { status, reason?, provider?, model?, costUsd?, cached? }, notice }`

## 4. Roadmap

1. ~~UI panel in Energy (site page), with the evidence table always visible.~~ **Done in C.9.0** (`c9-energy-copilot.spec.ts`).
2. An evaluation set on synthetic sites: citation validity, hypothesis labelling, no invented figures.
3. External model pilot on synthetic data only, after approval ([84](84-ai-governance.md)).
4. Consenting pilot organisations with human review.
5. More evidence: alarms, maintenance history, inspections, and solar resource (NASA POWER).
