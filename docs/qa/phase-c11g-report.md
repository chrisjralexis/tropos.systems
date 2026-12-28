# C.11G: energy and mobility intelligence, for customers, partners and investors

27 December 2026. **Implemented and tested on our computers and in CI; not online.** Merging publishes nothing: the owner uploads two folders by hand ([106](../106-website-publication-runbook.md), [115](../115-public-demonstration.md)). The applications did not change, and they are no closer to operation because the website is better.

**Why C.11G:** [C.11E](phase-c11e-report.md) reserves C.12 for private staging with a developer.

## 1. Repository

| | |
|---|---|
| Start | `0c76df7a6ccfeb42f464f6565271f453b1c1e3cf` on `main` |
| Pull request | #114. One: the page for partners is in the navigation, the footer and the tests of every page, and a half-changed site would have stood in between |
| Not touched | Applications, API, database, permissions, headers, DNS, hosting, Microsoft 365, tags, images. No new dependency, script, account or paid service |

## 2. How it was assessed

Before a word was changed: every page read as text and seen at 1440 and 390 px, the product guides, the status page, the owner's earlier complaints, and the owner's own draft, which came as an archive with a patch.

**Four reviewers who did not see each other's work** (automated, instructed to be strict): customers and operators; institutions and investors; visual design and phone; facts about Microsoft 365 and the market. **After the work, two new ones** for words and claims, and for design, accessibility and code. They are not people from the trade, and none is a customer.

**What they found first:** four categories in the first sentence and no reason to care. The offer closest to sale described as a procedure. An example about solar only, on the home page of a platform for mobility and institutions too. Nothing for an investor. On a phone, six almost equal cards one after another.

## 3. The owner's draft, reconciled

| Taken | Changed | Left out |
|---|---|---|
| The heading, with its last word in lime. Three situations directly after the opening. A way for partners and investors. The demonstration as first action. A shorter pilot page | Situations are one large picture with its story, instead of three small cards with links in competition. Partners get a page, not a band. Connections in the picture of the platform, not only a hint | "REAP built Tropos for the people who …", which the owner rejects. Rhetorical questions as headings. The long example about solar stays on the Energy page only |

## 4. What a visitor finds

| Page | Now |
|---|---|
| Home | *Energy and mobility intelligence.* What begins after installation; three situations; seven products; sectors; the first service; a Caribbean starting point. 60 KB before scrolling, 197 before |
| Products | Three groups, each introduced by what is at stake |
| Product pages | A situation before the functions: a fleet in the evening, an afternoon without a connection, a figure that is questioned. The example in six stages is on Energy |
| Solutions | Each sector leads to something to open: a journey, a step of a preview, the pilot |
| Pilot | What a participant receives, before what is asked of them. A sample report |
| **Partners and investors** | Need, order of steps, proposed model, role of REAP, what is proved and what is not, ways to work together, further information, notice |
| Experience Centre | Three journeys in Energy and two situations that open the right step of a preview |

## 5. Words, before and after

| Before | Now |
|---|---|
| A clearer view of how energy systems perform | Energy and mobility intelligence |
| Tropos Systems brings solar performance monitoring, maintenance management, electric mobility and energy-transition reporting into one connected platform. | Solar plants, chargers and electric fleets have to perform for years after they are switched on. Tropos shows owners and operators how they are doing and what needs attention, and gives public institutions energy figures they can explain. |
| For organisations that operate EV charging sites and fleets. | See which chargers are out of service, settle a disputed session from its full record, and know which vehicles are ready for tomorrow. |
| The proposed pilot will examine how generation records … can be brought together to support asset management. | For fourteen days Tropos runs beside the monitoring you already have, and a REAP engineer goes through the result with you. |

**Corrections of substance,** found by comparing the pages with the software: a fourteen-day comparison uses a yield that is not adjusted for the weather; no file of a real portal has been imported; Edge readings do not feed performance figures; the readiness of a vehicle needs a connection that is simulated; a damaged store loses an unknown number of readings; Field does not itemise parts; no engineer has reviewed the calculations yet. Some of these were wrong before this phase too.

## 6. Recommendations of the brief that were changed

| Brief | Done | Why |
|---|---|---|
| Suggested introduction | A shorter one | It began with the market; a reader asks first what is in it for them |
| Six or more examples | Three on the home page, three on product pages | More would have been an inventory again |
| Figures to explain the market | None | No source could be opened from here. A number that nobody read is worse than none |
| Restricted room, switched off, inside Tropos | Not built; a design and a recommendation for Microsoft 365 | Tropos has no permission for a single document and no deployment. A second way in to maintain would save nothing ([118 §2](../118-partner-information-room.md#2--which-kind-of-room)) |
| Business case in the repository | Three Word drafts given to the owner | The repository is public and forbids it |
| Several pull requests | One | §1 |

## 7. Public and restricted

Three levels, eleven folders, rules, activation, decisions: [118](../118-partner-information-room.md). In short: what is public is on the page; a named person asks by email; a separate SharePoint site with invited guests is the simplest safe room, once five questions about REAP's tenant are answered. **There is no sign-in button, because there is nothing behind it.**

## 8. Tests

| What | Result |
|---|---|
| Website: words, claims, links, addresses, structure, no script | 29 of 29. New: what the page for partners may not say; every step that a situation leads to exists |
| Website: behaviour | 16 of 16 in Chromium; the same run in Firefox and WebKit in CI. New: the connections in the picture, the three situations, the table for partners on a phone, enlarged text up to 200 %, addresses that name a place, the keyboard under an open menu |
| Website: accessibility rules (axe), 320 to 1920 px, movement, headers | all, on every page |
| Experience Centre and Energy demonstration | 18 of 18 in Chromium. Not run in Firefox or WebKit |

Two expectations changed with the design: the heading of the pilot page, and the example in six stages, which is tested on the Energy page now. What they protect is the same.

**Found by the second review, corrected, and tested since:** with enlarged text the panel of "See Tropos at work" ran into the next section; an address like `/partners/#information`, opened directly, could end behind the header; on a phone the keyboard reached what lay under the open menu; with enlarged text the Experience Centre was wider than a phone. The last three were there before this phase or came from an older pattern.

**Found by WebKit in CI:** Safari's engine did not change the sentence below the picture of the platform, although it lit the boxes. The sentences are part of the picture now and need no such rule.

The results of the merged commit stand in the checks of #114. This is no certificate of accessibility: nobody has tried the site with a screen reader.

## 9. Speed

A phone with a slow connection (1.6 Mbit/s, 150 ms, processor four times slower), median of three.

| Page | Transferred, before → now | Largest element, before → now | Shift, before → now |
|---|---|---|---|
| Home | 197 → 60 KB | 804 → 832 ms | 0 → 0 |
| Products | 400 → 402 KB | 2,668 → 2,728 ms | 0.03 → 0 |
| Energy | 306 → 305 KB | 1,500 → 1,020 ms | 0 → 0 |
| Partners and investors | — → 59 KB | — → 776 ms | — → 0 |
| Experience Centre | 162 → 164 KB | 1,388 → 1,340 ms | 0 → 0 |

## 10. Marks

**Method.** Two automated reviewers, strict by instruction, gave the marks and not the author: one for words and claims, for both versions, after the first corrections; one for design and use, **before** his eight findings were corrected. No person from the trade and no visitor was asked. Readiness for publication is the author's judgement.

| | Before | Now | Reason |
|---|--:|--:|---|
| Brand positioning | 5 | 6 | Clearer purpose; seven products still dilute one service |
| Corporate communications | 5 | 7 | Warmer and more specific; some mannerism remains |
| Technical accuracy | 6 | 8 | The main overstatements are corrected; no engineer has reviewed the methods |
| Commercial communication | 4 | 6 | Situations and a proposed model; no price position |
| Customer conversion readiness | 4 | 6 | Benefits are clear; no date, no named contact |
| Institutional credibility | 4 | 5 | More candid; no people, credentials or projects |
| Investor information readiness | 2 | 5 | A page exists; no team, evidence of the market or milestones |
| Visual design | 7 | 7 | Stronger opening; the partners page was monotonous (an image and a shorter list were added after the mark) |
| User experience | 6 | 7 | Clearer ways; a direct address was unreliable (corrected after the mark) |
| Mobile usability | 6 | 6.5 | Compact rows; long pages |
| Accessibility | 7 | 6.5 | Two real failures (corrected after the mark, not marked again) |
| Demonstration experience | 6.5 | 7 | Two more situations; six of seven products remain pictures |
| Readiness for publication | 7 | 8 | All checks pass; mail works, says the owner; no review by counsel |

The applications keep the state they had.

## 11. What remains

- **Not verified:** the live sites (this environment cannot open them), real phones, a person with a screen reader, delivery of email.
- **Trust needs facts, not sentences:** no engineer, qualification, registration or project of REAP is named anywhere. Both reviewers call it the largest gap.
- **Commercial:** no price position, no date for a first pilot, no evidence of demand.
- **Technical and security:** as before this phase: no staging, no real equipment, no independent assessment ([status](../00-current-status.md)).
- **Maintenance:** styles and page sections of the website stand in two long files with long lines, and the Experience Centre has its own copy of header and footer. To be divided when somebody next works on it, not together with a change of content.
- **HorizonX** could not be opened. Nothing was copied from anywhere.
- **In the public repository, for the owner to judge:** illustrative prices and scenarios in [88](../88-commercial-guide-and-cost-model.md) (**removed on 28 December 2026** on the owner's decision; the file in `docs/pilot/` never held a price), names of real organisations in the old design files under `design/project/`, details of a facility in [56](../56-huawei-pilot-plan.md). The rest was not touched. Removing does not clear the history.

## 12. For the owner

| # | Decision or action | Needed for |
|---|---|---|
| 1 | Upload both folders, run the two checks, send the result | Publication |
| 2 | Names, qualifications and professional registration of REAP's engineers; registration of the company; one project that may be named | Institutions, investors, customers |
| 3 | Is the pilot free of charge, and from when? | Pilot page |
| 4 | Counsel: the notice on the page for partners, whether REAP seeks investment and may say so (IR-3) | Before the first investor conversation |
| 5 | Who owns the software, the name and the domain (IR-4) | The same |
| 6 | Which Microsoft 365 plan, and who administers it ([118 §6](../118-partner-information-room.md#6--before-it-is-opened)) | The room |
| 7 | ~~Prices and scenarios out of the repository (IR-5)~~ Done on 28 December 2026 | The same |

**Next phase recommended:** C.12, private staging with a developer. Beside it, without waiting: one owner of a solar site who exports a file, and one engineer who checks the calculations. Both would do more for this website than another revision.
