# Energy Copilot specification and demonstration (C.8.8)

Status (C.9.0): **API and UI implemented.** The Copilot card is on the Energy site's Performance tab (`apps/energy/src/Copilot.tsx`) and calls `POST /v1/energy/sites/{id}/copilot`. It runs with the in-process mock model in the demo. The Anthropic adapter exists but is off ([83](83-tropos-intelligence.md#anthropic-adapter-c90)). Customer data is never sent to an external model.

## 1. Purpose

Help energy managers understand a site's calculated performance: what the indicators show, which data is missing or simulated, and which on-site checks are worth considering.

## 2. Behaviour

| Rule | How |
|---|---|
| Authorised read-only tools | Evidence comes from `sitePerformance` (last 30 days) through the caller's existing site authorisation; savings only with `reports.tenant` |
| Validated engineering calculations | Indicators are computed by IEC 61724-1-based functions; the model never calculates |
| The model does not write (C.10) | It chooses among statements Tropos wrote for this site ([ADR-0011](adr/0011-ai-chooses-tropos-writes.md)); anything else is refused |
| References | Each finding cites evidence refs (`kpi:<id>`) |
| Data-quality labels | Every indicator carries its own basis (measured, reported, calculated, estimated, simulated), whether it is an estimate, and what the calculation noted about it |
| Hypotheses flagged | Findings are `observation`, `hypothesis` or `check`; possible causes are offered only when the evidence shows the matching situation, always as unconfirmed, and never without the fact they are about |
| Cautions | Missing, partial, simulated and unconfirmed figures, and recorded major or critical alarms, are named by Tropos with or without an answer; the time of the latest reading is shown |
| Unanswerable questions | The answer says so and refers to a qualified person |
| Degradation | AI off, over budget, not entitled or emergency off → evidence returned, `answer: null`, `ai.reason` |
| No action | No write tools; the notice states it is advisory |

## 3. Response shape

`{ energySiteId, period, timezone, dataBasis, latestReading, evidence[{ref, label, value, unit, quality, estimate?, note?}], cautions[{kind, text, evidence[]}], answer: { summary, findings[{statement, kind, evidence[]}], limitations[] } | null, ai: { status, reason?, provider?, model?, costUsd?, cached? }, notice }`

## 4. Roadmap

1. ~~UI panel in Energy (site page), with the evidence table always visible.~~ **Done in C.9.0** (`c9-energy-copilot.spec.ts`).
2. ~~An evaluation set on synthetic sites.~~ **Done in C.10**: [evaluation](105-intelligence-evaluation.md), with simulated replies. A real model has not been evaluated.
3. External model pilot on synthetic data only, after approval ([84](84-ai-governance.md)).
4. Consenting pilot organisations with human review.
5. More evidence: alarms, maintenance history, inspections, and solar resource (NASA POWER).
