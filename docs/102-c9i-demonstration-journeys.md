# C.9I · Tropos demonstration journeys (Experience Centre)

Six repeatable journeys through the **real** applications, on synthetic data. Run `npm run demo`, open
`http://localhost:3000/start.html` and use the **Guided journeys** section (open one journey at a time): every step there is a link that signs in
as the right synthetic persona and opens the right screen. This page explains what each journey shows, what to expect,
and what it does **not** prove.

## Before you start

```sh
npm ci
npm run demo            # all products, Field Mobile (:5177) and the Edge laboratory; prints versions and the git revision
npm run demo:edge -- offline   # (later, in another terminal) cut the Edge laboratory's uplink
npm run demo:edge -- online    # restore it
npm run demo:edge -- enrol TEC-XXXX-XXXX-XXXX-XXXX   # enrol an additional synthetic gateway created in Energy
```

The launcher prepares two fixtures through the API, as people would: REAP's service manager proposes a delegation for
Harbour Foods' installation (corrective and preventive maintenance, inspection, diagnostic sessions; 30 days) and Harbour
Foods approves it; a corrective work order is raised and a visit is assigned to the synthetic field technician. The
database is in memory: stopping the demonstration discards everything; starting it again begins from the same data.

## Personas

| Persona | Account (synthetic) | Where |
|---|---|---|
| REAP asset manager | `energy.manager@example.invalid` | Energy |
| REAP engineering reviewer | `engineering.reviewer@example.invalid` | Energy (approves reports another person prepared) |
| Harbour Foods (customer) | `facilities@example.invalid` | Energy (read-only; approves delegations, acknowledges reports) |
| REAP service manager | `service.manager@example.invalid` | Energy → Field work (dispatch, delegations) |
| REAP field supervisor | `field.supervisor@example.invalid` | Energy → Field work (review) and Field Mobile |
| REAP field technician | `field.technician@example.invalid` | Field Mobile |
| Drivers, operators, fleet | see the Experience Centre cards | Driver, Operations |
| Transition roles | `transition.*@example.invalid` | Transition |

## Journeys

| Journey | Shows | Expected outcome | Does not prove |
|---|---|---|---|
| **A · From a customer's facility to a reviewed report** | Portfolio → installation (latest reading and its age) → performance and equipment → job → visit under the customer's delegation → technician's record → supervisor's check → job closed → customer confirms → report prepared, approved by a second person, issued → customer accepts → copy of the organisation's records | A finished job that the customer confirmed; an issued report that the customer accepted; one file with everything, which can be checked | Engineering adequacy of any recommendation; commissioning; contractual service levels; that a customer finds the way without help |
| **B · REAP employee service visit** | Field Mobile: accept, offline work package, equipment by label reference, observations, measurement with instrument calibration state, photo evidence (scanned), time (no pay), offline capture and one-time sync, submission, verification by a different supervisor | Every record arrives once; history shows who did what | Performance of the person (nothing measures it); location (none collected) |
| **B (conflict)** | Unassign the visit or revoke the delegation while the technician has a queued offline change | The change is **quarantined** or a **conflict**, visible to both; never applied silently | — |
| **C · Edge-assisted diagnostics** | Laboratory gateway (enrolled, approved by fingerprint, mapped to the simulator); separate facts for gateway connectivity, equipment communication and freshness; outage and buffered delivery; revocation; a diagnostic session in a visit with an intervention mark; supervisor review; controlled diagnostic summary | Readings during an outage arrive once afterwards (none doubled); submission refused while a session is open; summary approved by a second person | Savings, causal improvement or commissioning: the comparison is descriptive and unnormalised; the simulator describes no real product |
| **D · Electric mobility** | Driver session and wallet; operator overview, tariffs and refunds; fleet schedule (advisory); driver analytics | Simulated session, payment and revenue, labelled SIMULATED | Any real charger, payment provider or tariff |
| **E · Institutional energy transition** | Public statistics (real, with source and licence when a snapshot is loaded); submission, review, approval, publication by different people; regional comparison with disclosure controls | Published indicators with verification state | Official status of the fictional institutional records |
| **F · Governed assistance (Intelligence)** | Energy Copilot: suggested question, answer with the indicator behind each statement, evidence table with missing values as “—”; budgets and usage in System health; AI switched off with a reason, after which the evidence remains and no answer is given | An explanation that cites Tropos's own figures and lists what has no data; one usage line without the question or answer | Quality of any real AI model (the model is a free in-process mock; no external service is called); engineering judgement |

## Automated coverage

| Journey | Browser tests (Playwright, local) |
|---|---|
| A | `tests/e2e/energy.spec.ts` (portfolio, maintenance, controlled reports), `tests/e2e/field.spec.ts`; the whole way from the contract to the farewell, with a new customer: `tests/e2e/c11b-first-customer.spec.ts` |
| B | `tests/e2e/field.spec.ts` (offline sync, verification, delegation start) |
| C | `tests/e2e/c9i-field-edge.spec.ts` (new in C.9I), `tests/e2e/edge.spec.ts`; real processes: `services/edge-agent/test/integration.test.ts` |
| D | `tests/e2e/driver*.spec.ts`, `tests/e2e/operations*.spec.ts` |
| E | `tests/e2e/transition.spec.ts` |
| F | `tests/e2e/c9-energy-copilot.spec.ts` (AI off: evidence without an answer); Core `c8-intelligence.test.ts` and `c9-ai-gateway.test.ts` (budgets, usage, switch). With the mock model: walked through by script on 22 December 2026, not in the browser suite |
| Experience Centre | `tests/e2e/experience-centre.spec.ts` (order, journeys for every product, links into closed sections, status when a check fails); `npm run demo:smoke` (every link, persona sign-ins, Field personas, Edge laboratory telemetry) |
