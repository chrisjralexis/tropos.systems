# ADR-0013 · One evidence boundary for every product
Status: accepted for the synthetic phase (Stage 2, 30 December 2026). The owner's AI governance lead (OA-17) confirms it before any
real model is used, and a qualified engineer the wording and the seven days ([119 §4](../119-shared-intelligence.md#4--the-output-check)).

## Context

Until now one product asked Tropos Intelligence a question: the Energy Copilot, about its own indicators, on its own page. The
next question crosses products. Energy finds that the output of a facility is low; a technician, often of another company, has
to know why they are sent and what to look at; what was done on site has to come back, and nobody may take "work completed" for
"output restored". Each product could read the tables of the other. Then the right to a figure, its caveats and what is left out
for whom would be decided in two places, and differently after the first change.

[ADR-0011](0011-ai-chooses-tropos-writes.md) decides who writes: Tropos, not the model. It does not say who may read.

## Decision

One boundary in Tropos Core (`services/core-api/src/services/evidence.ts`). A product registers a **source**: who may read one
piece of evidence, and the statements that Tropos is prepared to make about it. Screens, other products and models get evidence
only through the boundary.

1. The right is worked out at every request from what the person may do now, and once more after a model has answered or failed.
2. A statement carries its qualification in the same text. Its id belongs to what the evidence says at that moment.
3. The evidence has no field for money, for a name or for typed text.
4. The model is optional. For each question the server decides what is offered, what is shown in any case, and what an answer
   must contain. Otherwise the reader gets everything that Tropos offers for the question.
5. There is no search across products, no list of evidence and no table that both products read. A reference comes from a record
   that the reader can already see.

| Option | Assessment |
|---|---|
| Each product reads the other's tables | Rejected: two places decide about the same right |
| A shared store of findings, filled by all products | Rejected: a copy of customer data with its own rights, stale as soon as a reading is corrected |
| A general agent with tools and queries | Rejected: what it may see could not be stated in advance, nor tested |
| **Sources behind one boundary** | **Chosen**, with two consumers that exist: Energy and Field |

## Consequences

- A product that joins writes a source and its tests. It does not write a second check of rights.
- A finding is calculated again whenever it is opened. That costs readings from the database and never shows a corrected figure.
- What a customer gives to a service company is a decision about one company, on record, and ends with the visit.
- The statements are plain, and each new kind is a change of code with a review.
- Operations, Driver, Transition and Edge are not connected. Nothing here is a promise that they fit without a change.
