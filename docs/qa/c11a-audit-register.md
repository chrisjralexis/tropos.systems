# Register of the independent audit (C.11A)

An independent audit read, ran and attacked Tropos at commit `ed8abbf` on 23 December 2026 and reported nine findings. This page says for each one what happened.
It was handed over as a report with a package of its own tests; neither is in this repository, and nothing here can be used to attack an installation. It was made by an automated reviewer (an AI other than the one that develops Tropos) at REAP's request: independent of the development, but **not** an independent review by a person.

**How to read "resolved":** the auditor's own test, or one written from the report, fails on the audited commit and passes now, and a test of the same kind stays in the suite. Changed code alone does not count.

## The nine findings

| Finding | Severity | Reproduced on `ed8abbf` | What was changed | What shows it | Result |
|---|---|---|---|---|---|
| **H01** An import changed the stated origin of figures it did not contain | High | **Yes**, in both orders of files. Also: a corrected file was ignored beside data of a portal, and battery and irradiation were dropped | Every channel keeps its own source, quality and provider, in any order (`services/core-api/src/services/energy-basis.ts`) | Auditor's test; `c11a-channel-merge`; `mixed-*` in the [reference cases](../samples/energy/reference/README.md) | **RESOLVED** |
| **H02** The chart contradicted the headline | High | **Yes.** Also in the days and months of a report, and in the comparison with charging | One rule decides which reading counts, for every figure (the same file) | Auditor's test; each reference case is asked for in five places and must give one number | **RESOLVED** |
| **H03** A customer's approval made in the evening began tomorrow | High | **Yes**, at 22:30 in Grenada, through the browser: request, approval, planning, visit, review | Days of an approval are days in Grenada, on any computer. An approval that begins later is named instead of looking like a refusal | `c11a-field-together`; the whole journey in `field-supervision` with the clock of Grenada at night | **RESOLVED** in the software. Never tried by technicians |
| **M01** A complete day looked incomplete when clocks changed | Medium | **Yes.** Also for a day of 23 hours | The expected number of readings follows the facility's own day: 92, 96 or 100 | Auditor's test; `clocks-*` in the reference cases | **RESOLVED** |
| **M02** A planned facility had generation in its chart | Medium | **Yes.** Also in the national total of Transition | Only readings from the time of operation count. Others are kept, named beside the chart and marked in the export | Auditor's test; `planned`, `service-dates`; `c11a-energy-reference` for the national total | **RESOLVED** |
| **M03** The copy of a person's own data left records out without a word | Medium | **Yes.** Also: eight kinds of record were missing entirely | Every record is in it; large copies come in parts; the file states how many are stored and what is not in it, and why | Auditor's test; `c11a-own-export`; `own-copy` in the client | **RESOLVED** in the software. Which data a person is entitled to is for counsel (OA-15) |
| **M04** Hazards in the deployment instructions | Medium | **Yes, and worse than reported:** the set-up of the database went on after an error and ended as if it had worked; with the rights a provider gives, it could not work at all | It ends at the first error, works without a superuser and can be repeated; no secret is written to a file; how to fetch the image from a private registry is described; nightly copies elsewhere, read back | `managed-db-check` in CI fails on the old file; `c11a-deployment`; a complete rehearsal with an ordinary administrator | **PARTIALLY RESOLVED.** Tried on one computer and in CI; no provider's database has been used |
| **M05** Text of the website was hard to read while it moved in | Medium | **Yes:** 17 of 60 combinations of page and width by our measurement, 24 by the auditor's | Text moves without fading | `c9-website` at 320, 390, 768 and 1440 px with the movement at its beginning: 0 of 60 | **RESOLVED** |
| **L01** Some central files are hard to maintain | Low | **Yes**, sizes confirmed | The one harm the audit could show, two rules for one figure (H02), is gone: there is one file now, and the reference cases watch it. The large files were not split ([why](../handbook/11-technical-debt.md#114--the-large-files-after-the-audit-c11a)) | `energy-basis.ts` with its tests; measured in §11.4 | **PARTIALLY RESOLVED**; open as technical debt |

## Statements the audit called too strong

| Statement | Now |
|---|---|
| "The software is not what holds up a private staging" ([C.10.9](phase-c10.9-report.md)) | Marked as wrong at its date. The audit found errors in the first offering |
| "What stands in the way is not code" ([111](../111-developer-takeover-package.md)) | Replaced by what has been corrected and what nobody has tried |
| "Honest provenance" of Energy ([00](../00-current-status.md)) | Says which rule holds and since when |
| Days belong to the facility when clocks change; every figure says where it comes from ([C.10.9](phase-c10.9-report.md)) | Marked as incomplete at their date, with the finding |
| Thirteen statements on the website | Corrected or qualified; a test refuses statements of that kind. The site is not published |

## Points of the audit that software cannot settle

| Point | State | Who |
|---|---|---|
| Fresh results for the images | Done on 24 December: one high finding without a correction for Debian 13. Not accepted, not suppressed | REAP decides ([evidence](../security/c11a-release-security-decision.md), OA-C105-01) |
| The candidate rc.4 does not hold the corrections | A new candidate is [proposed](phase-c11a-report.md#16-release-candidate), not made | REAP |
| Separate database identities, identity provider, backups, alerts on a real host | BLOCKED: there is no account. Rehearsed on one computer only | REAP opens the accounts, the developer sets up ([111 §6](../111-developer-takeover-package.md#6-the-way-to-private-staging-in-order)) |
| Check by an electrical engineer, a security tester, an accessibility specialist and counsel | BLOCKED: nobody has been appointed | [Packages](../109-independent-assessment-packages.md) |
| Real files, telephones, equipment | BLOCKED: none has been available | First pilot |

## What was found beside the findings

Looking around each finding brought up more. All are corrected, with tests, and are in the [CHANGELOG](../../CHANGELOG.md).

| Area | Errors |
|---|---|
| Energy figures | A month without data counted as 0 in the annual review; the period of a report ran on Grenada's clock for a facility elsewhere; the solar share of charging treated unknown demand as none; hourly values of a manufacturer's connection, divided by Tropos, were called reported; a doubtful hour of a manufacturer could erase a good value |
| Energy and Field pages | The planning page asked the API without end; tabs jumped while facilities loaded; Back returned too high; a form with uneven rows |
| Deployment | Our own rehearsal set up the database as a superuser and so hid M04 |
| Tests | One Driver test depended on speed. The test was corrected, not repeated |

**Looked for and not found:** data of another organisation through any operation of the API, asked with its name and with real identifiers; two supervisors deciding at once; evidence of another customer in a visit.
