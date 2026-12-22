# C.9I · Field and Edge assurance reconciliation

**Date:** 21 December 2026. **Code:** pull request #35. All data is synthetic.

## 1. What was and was not available

The owner named an independent assurance package (`Tropos_C9I_Assurance_Round_03_Handoff.zip`) with 24 scenarios, 11
passed and 13 failed, run against C.9H-era code. **That package was not in the repository or the development environment,
so its scenarios could not be matched one by one.** This page is therefore a separate assessment against the invariants the
owner listed. It does not claim that the 13 failures are the ones below. **Outstanding (OA-C9I-05):** compare this table
with the package when it is supplied, privately.

## 2. Method

The Field offline store, Field application, service worker, Edge agent, protocol and Tropos Core ingestion were read
against [docs/98](../98-field-edge-contracts-and-plan.md). Each suspected defect got a test. The new Edge delivery tests
were run against the previous agent and queue: **16 of 19 failed**; all pass now.

## 3. Case by case

Result: **Sound** = already correct, now or previously tested · **Fixed** = genuine defect corrected here ·
**Open** = recorded, not corrected.

| Id | Invariant | Finding | Result |
|---|---|---|---|
| F1 | Work recorded during a sync or upload is kept | The queue was read, changed and written in separate steps; work saved while a file uploaded could be overwritten | Fixed: one atomic update |
| F2 | Two browser tabs lose nothing | Same cause, across tabs | Fixed; browser test with two tabs |
| F3 | A record and the version it creates are stored together | Two separate writes; an interruption between them caused a later conflict with one's own work | Fixed |
| F4 | An expired sign-in never costs evidence | A 401 during an upload was treated as a refusal and the queued file was removed | Fixed: stays queued; the person is asked to sign in |
| F5 | Refused evidence and rejected records stay available | The content was removed; only a reason remained | Fixed: kept until the person removes it; a file can be tried again |
| F6 | Only a complete, matching answer settles work | A short or foreign answer could settle partly, or repeat without end | Fixed: strict check; nothing is settled otherwise |
| F7 | Items needing attention are never trimmed | Trimming by age also removed unresolved items | Fixed |
| F8 | A downloaded visit opens after a restart with no connection | The app needed the server to know who was signed in, and the first visit cached the page without its scripts | Fixed: last person only, at most 72 hours, removed first at sign-out; shell stored complete or not at all |
| F9 | A refreshed offline copy does not disturb waiting changes | Refresh replaced versions that queued changes were based on | Fixed: refused while changes wait; refreshed after a refused change |
| F10 | Requests stay within the size limit | 200 long records could exceed the request limit and block the queue | Fixed: split by size; an unsendable record is refused when saved |
| F11 | The same operation sent twice at once is applied once | Data was protected, but the second caller got a server error or a false conflict | Fixed: both get the original result (PGlite and PostgreSQL 16) |
| F12 | A visit action and its sync record cannot be separated | Two transactions | Fixed: one |
| F13 | Order, replay after a lost answer, conflict and quarantine | As documented | Sound |
| F14 | Another account on the device sees nothing | Keys are scoped to the person | Sound |
| F15 | A newer local data schema is kept read-only | The store reported it; the app did not show it | Fixed after C.9I: the app leaves the work untouched, sends nothing and asks for an update |
| E1 | Batches respect both protocol limits | Only the count was applied. A long backlog exceeded the byte limit and could never be delivered | Fixed: cut by bytes; an old oversized batch is cut again |
| E2 | Tropos Core accepts what the protocol allows | A general 64 KB limit applied to telemetry instead of the documented 256 KB | Fixed on the two Edge routes only |
| E3 | Data is deleted only on a valid acknowledgement | Only the batch id was compared | Fixed: identity, sequence and every observation must be accounted for |
| E4 | A server failure does not stop acquisition | An unexpected status ended the agent process | Fixed: data kept, polling and health continue |
| E5 | One refused reading does not block the rest | It blocked the queue | Fixed: isolated and kept on the gateway, counted in health; at most one per cycle, so a general refusal cannot empty the queue |
| E6 | Loss reports are counted once | A repeat after a lost response was recorded again | Fixed: stable loss id, unique in the database (migration 0082) |
| E7 | A full disk is a counted loss | It ended the agent | Fixed. A restart while the disk is still full loses the count (nowhere to store it) |
| E8 | An acknowledgement never covers unstored readings | A used batch id with other content got the old acknowledgement; a different value for a recorded instant was counted as a duplicate | Fixed: refused and named; the first reading stands |
| E9 | The private key survives a power cut while enrolling | The file was rewritten in place | Fixed: atomic replacement |
| E10 | Replay, tampering, revocation, scope, unit and clock checks | As documented | Sound |
| E11 | A damaged local queue file | The agent did not start; the gateway showed as offline | Fixed after C.9I: the file is set aside, readable readings are saved and sent, and the damage is reported once with the number lost stated as unknown |
| E12 | A health acknowledgement clears only the losses it accounts for | Reported by an independent review in December 2026 and reproduced here: an incomplete successful answer cleared two pending loss records | Fixed in C.10.2: a receipt names the gateway, the report and every incident ([docs/98](../98-field-edge-contracts-and-plan.md) §4.3). 13 of the 21 new tests failed on the previous agent |
| T1 | Tests wait for the state they need | Two keyboard journeys could start before the page was ready. One hid a defect: the signed-in Transition application had no top-level heading | Fixed: both |

## 4. Evidence

| Suite | New tests |
|---|---|
| `services/edge-agent/test/delivery.test.ts` | 19 |
| `services/core-api/test/c9e1-edge.test.ts` | 3 |
| `services/core-api/test/c9f1-field-visits.test.ts` | 2 |
| `apps/field/tests/offline.test.ts` | 11 |
| `tests/e2e/field-offline.spec.ts` (real browser; the server is really stopped) | 3 |

**Limits.** Chromium with phone emulation, not a real phone. Edge ran against a synthetic simulator, not equipment. No
power cut or real full disk was staged; the disk limit was simulated in SQLite. This is not a penetration test.
