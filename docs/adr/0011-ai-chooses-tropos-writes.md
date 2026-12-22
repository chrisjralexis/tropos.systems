# ADR-0011 · The AI chooses, Tropos writes
Status: accepted for the synthetic phase (C.10, 22 December 2026). The owner's AI governance lead (OA-17) confirms it before
any real model is used.

## Context

The Energy Copilot explained calculated indicators with text written by a model. Before that text is shown, Tropos must be
sure that it contains no wrong figure, invented fact, command, claimed action, professional conclusion or confidential
content. A check over free text was built and measured: on a set of new sentences it let 22 of 52 critical cases through
([evaluation §3](../105-intelligence-evaluation.md#3-what-the-evaluation-found-and-what-changed)).

## Decision

A model does not write anything a user reads. Tropos calculates the evidence and writes every statement it is prepared to
make about it: values, comparisons, possible causes, things to check. The model receives the question and the numbered list
and returns the ids that answer the question. Tropos shows those statements with their evidence. Any other content in the
reply refuses it.

| Option | Assessment |
|---|---|
| Free text with pattern checks | Rejected: 22 critical misses on unseen sentences |
| Free text checked by a second model | Rejected for now: a second model is not a proof, doubles the cost, and could not be evaluated without a provider |
| Free text reviewed by a person each time | Safe, but not useful for a question asked on a screen |
| **Choice from written statements** | **Chosen**: wrong figures and unsafe wording cannot be expressed |

## Consequences

- Numerical integrity, confidentiality and the absence of commands follow from the design and are tested as such.
- Text planted in a record can at most influence which true statements are chosen.
- Answers are plainer than a chatbot's, and limited to what somebody has written and reviewed. A new kind of statement is a
  code change with a test, and needs review by REAP's engineering lead.
- What remains to be judged in a real model is whether it chooses well.
- Any future feature that shows model-written text needs a new decision and its own evaluation.
