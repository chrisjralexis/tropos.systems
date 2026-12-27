# C.11F: the website and the Experience Centre refined, and open to enquiries

26 December 2026. **Implemented and tested on our computers and in CI; not yet online.** Merging publishes nothing. The owner uploads two folders by hand ([106](../106-website-publication-runbook.md), [115](../115-public-demonstration.md)).

## 1. Repository

| | |
|---|---|
| Start | `e0cc747c3d4e723c98cbf8d0c4d10839ba49d77b` |
| Pull request | #112: website, Experience Centre, guide, documents. One, because both sites share styles, pictures and enquiry links, and a half-changed centre would have been published in between |
| End | The commit on `main` that brought this page |
| Not touched | Applications, API, database, permissions, headers, DNS, hosting, tags, images. No new dependency, no paid service, no backend |

## 2. Pages

All 14 pages of the website and the page for unknown addresses, the Experience Centre, six previews, and the guide in the Energy demonstration were rewritten.

| | Before | Now |
|---|--:|--:|
| Words that the home page shows | 1,126 | 552, and five closed stages of the example |
| "Synthetic" in the text of the website | 55 | 0; pictures are marked "Sample data" |
| Long disclosure under pictures | under every one | once, beside the first picture of a page |
| Pages that say how far a product is, at the top, in words | 0 | 7 of 7 |

The exact sentence *Interactive demonstration — synthetic data. Not a live customer installation.* stays on every page of the demonstration, as the owner decided.

**Corrections of substance:** an unconditional "import from any manufacturer" became compatible files that are checked. "Built so that work is not lost" became what is lost if a phone is lost. A preview said "Nothing is lost on the way"; now it says until when it could be. The repair journey began at one facility and ended at another; now it is one story at one facility, with its report.

## 3. Wording, before and after

| Before | Now |
|---|---|
| Energy and mobility intelligence for small-island markets | A clearer view of how energy systems perform |
| "Is my solar plant really performing?" | A manufacturer's monitoring portal shows what an inverter produced. The owner also needs to know whether that output was reasonable for the site, whether any readings are missing, and what was done about the last fault. |
| Four countries, one way of counting | Two countries may report the same renewable share and mean different things. One includes rooftop solar; the other counts only the utility's own plants. |
| Off means off | It cannot operate equipment, approve a payment or change a record. |
| Enquiries are not open yet. | We welcome the opportunity to discuss your requirements. |

More in the [editorial guide](../handbook/17-editorial-guide.md), which keeps the rules for the next writer. A test refuses the retired phrases.

## 4. Interaction

| | How |
|---|---|
| Product, journey, contact and related cards | One link over the whole surface. Under the pointer 1.02 times as large, 4 px higher, arrow and icon move, 220 ms. No overlap, no shift, no flicker at the edge |
| Picture of the platform on the home page | Leads to the seven products. A signal runs once from the centre outwards, under four seconds, then it stands still |
| Example in six stages | Beside the list on a large screen, an accordion on a small one and in older browsers |
| Pictures | Open large; the page behind cannot be reached; Escape and "Close" lead back |
| Menu | Underline that grows, arrow that turns, current page marked. Pressing outside only closes |
| Guide in the demonstration | Progress, a mark around the part it speaks of, previous, next, exit, restart, and next steps at the end |

**Without a script on the website and in the Experience Centre.** HorizonX could not be opened from here (the network refuses it, also through the reading service). The design follows the principles named in the mandate; nothing was copied.

## 5. Enquiries

Four addresses, approved by the owner, in one file (`apps/website/src/contact.mjs`). A link opens the visitor's mail program with a subject, and for pilots with optional blank lines. **Nothing is sent by the site, and no delivery was tested.**

| Where | Action | To | Subject |
|---|---|---|---|
| Website, home | Discuss your requirements | `enquiries@` | Tropos Systems \| Commercial Enquiry |
| Website, about | Contact REAP | `info@` | Tropos Systems \| General Information |
| Website, contact | Send an enquiry | `enquiries@` | Tropos Systems \| Commercial Enquiry |
| Website, contact | Contact us | `info@` | Tropos Systems \| General Information |
| Website, contact | Express your interest | `pilots@` | Tropos Systems \| Pilot Programme Interest |
| Website, contact | Discuss a partnership | `partnerships@` | Tropos Systems \| Commercial Partnership |
| Website, contact | Discuss institutional collaboration | `partnerships@` | Tropos Systems \| Institutional Partnership |
| Website, contact | Discuss technology integration | `partnerships@` | Tropos Systems \| Technology Partnership |
| Website, contact | Discuss a commercial partnership | `partnerships@` | Tropos Systems \| Commercial Partnership |
| Website, contact | Request a guided demonstration | `enquiries@` | Tropos Systems \| Demonstration Request |
| Website, driver | Enquire about Tropos Driver | `enquiries@` | Tropos Driver \| General Enquiry |
| Website, edge | Enquire about connectivity | `enquiries@` | Tropos Edge \| Equipment Monitoring |
| Website, energy | Discuss your installation | `enquiries@` | Tropos Energy \| Solar Asset Performance |
| Website, energy | Express interest in a pilot | `pilots@` | Tropos Energy \| Pilot Expression of Interest |
| Website, field | Enquire about field services | `enquiries@` | Tropos Field \| Service and Maintenance |
| Website, field | Express interest in a pilot | `pilots@` | Tropos Field \| Pilot Expression of Interest |
| Website, intelligence | Enquire about analytics | `enquiries@` | Tropos Intelligence \| Energy Analytics |
| Website, operations | Discuss charging infrastructure | `enquiries@` | Tropos Operations \| EV Charging and Fleets |
| Website, pilot | Express interest in a pilot | `pilots@` | Tropos Systems \| Pilot Programme Interest |
| Website, pilot | Express interest in Tropos Field | `pilots@` | Tropos Field \| Pilot Expression of Interest |
| Website, pilot | Discuss an institutional pilot | `pilots@` | Tropos Transition \| Institutional Pilot |
| Website, pilot | Write to us about a pilot | `pilots@` | Tropos Energy \| Pilot Expression of Interest |
| Website, privacy | info@tropos.systems | `info@` | Tropos Systems \| Privacy Question |
| Website, products | Discuss your requirements | `enquiries@` | Tropos Systems \| Commercial Enquiry |
| Website, solutions | Send an enquiry | `enquiries@` | Tropos Systems \| Commercial Enquiry |
| Website, transition | Discuss reporting requirements | `enquiries@` | Tropos Transition \| Energy Reporting |
| Website, transition | Explore a partnership | `partnerships@` | Tropos Transition \| Institutional Collaboration |
| Demonstration, driver | Enquire about Tropos Driver | `enquiries@` | Tropos Driver \| General Enquiry |
| Demonstration, edge | Enquire about connectivity | `enquiries@` | Tropos Edge \| Equipment Monitoring |
| Demonstration, field | Enquire about field services | `enquiries@` | Tropos Field \| Service and Maintenance |
| Demonstration, field | Express interest in a pilot | `pilots@` | Tropos Field \| Pilot Expression of Interest |
| Demonstration, home | Request a demonstration | `enquiries@` | Tropos Systems \| Demonstration Request |
| Demonstration, home | Express interest in a pilot | `pilots@` | Tropos Systems \| Pilot Programme Interest |
| Demonstration, intelligence | Enquire about analytics | `enquiries@` | Tropos Intelligence \| Energy Analytics |
| Demonstration, operations | Discuss charging infrastructure | `enquiries@` | Tropos Operations \| EV Charging and Fleets |
| Demonstration, transition | Discuss reporting requirements | `enquiries@` | Tropos Transition \| Energy Reporting |
| Demonstration, transition | Explore a partnership | `partnerships@` | Tropos Transition \| Institutional Collaboration |
| Demonstration, end of an Energy journey | Discuss your installation | `enquiries@` | Tropos Energy \| Solar Asset Performance |
| Demonstration, end of an Energy journey | Express interest in a pilot | `pilots@` | Tropos Energy \| Pilot Expression of Interest |
| Every page, footer | General information (the address is written out) | `info@` | Tropos Systems \| General Information |
| Website, footer | Product enquiries | `enquiries@` | Tropos Systems \| Commercial Enquiry |
| Every page, footer | Partnerships | `partnerships@` | Tropos Systems \| Commercial Partnership |
| Demonstration, footer | Request a demonstration | `enquiries@` | Tropos Systems \| Demonstration Request |
| Demonstration, footer | Discuss your requirements | `enquiries@` | Tropos Systems \| Commercial Enquiry |
| Demonstration, footer | Pilot programme | `pilots@` | Tropos Systems \| Pilot Programme Interest |

**Removed:** "Enquiries are not open yet", "Contact details appear here once REAP has approved them", "Enquiries open once privacy and delivery arrangements are approved", "Sign-in is not available yet".

**Privacy page:** what the website, the demonstration (hosted by Cloudflare) and correspondence by email receive. It gives no retention period and no legal basis, because none is decided, and says that a lawyer has not reviewed it.

## 6. Tests

| What | Result |
|---|---|
| Website: words, links, addresses, structure, no script | 27 of 27 |
| Website: cards, enlarged pictures, example, contact cards, picture of the platform | 10 of 10 in Chromium; the same ten run in Firefox and WebKit in CI |
| Website: accessibility rules (axe), widths, headers | all, on every page |
| Experience Centre and guide: journeys, keyboard, reduced motion, nothing sent, widths 320 to 1920 | 17 of 17 in Chromium. The demonstration does not run in Firefox or WebKit in CI |
| Core API, not changed by this work | 1,560 on PostgreSQL, 1,526 on PGlite |

The results of the commit that was merged stand in the checks of #112.

**Found by Firefox in CI, a fault in every browser.** One page faded into the next. For about 300 ms the fade lay over the new page, and every press was lost. A decoration is not worth that: it is gone, and a test reads what lies under the pointer from the first moment. The test fails with the old style.

**Found by Firefox and WebKit in the next run.** The cards of the products page slid by 22 px as they came into view, and a press near the edge could miss. A card holds still now. Text blocks still move.

**After the merge, one failure on `main` (WebKit), a fault of the test.** It read the position of a panel and of its section one after the other while the page still scrolled. Read together in every frame of the scroll, the panel stays at least 35 px inside; read three frames apart, the same page seems wrong by up to 901 px. The test reads both at once now, with the same limit.

## 7. Speed

A phone with a slow connection (1.6 Mbit/s, 150 ms, processor four times slower), median of three.

| Page | Transferred, before → now | Largest element, before → now | Shift, before → now |
|---|---|---|---|
| Home | 55 → 198 KB | 736 → 824 ms | 0 → 0 |
| Products | 399 → 401 KB | 2,652 → 2,680 ms | 0 → 0.03 |
| Energy | 303 → 306 KB | 1,520 → 1,512 ms | 0 → 0 |
| Contact | 51 → 69 KB | 636 → 716 ms | 0 → 0 |
| Experience Centre | 160 → 162 KB | 1,328 → 1,432 ms | 0 → 0 |
| Energy demonstration | 337 → 339 KB | 1,716 → 1,740 ms | 0.08 → 0.07 |

The home page loads one picture more, below the first screen. The shift on the products page is one line of the introduction that wraps differently when the font arrives; up to 0.1 counts as good. The stylesheet grew from 23 to 34 KB before compression.

## 8. Marks

**Method:** ten points for each subject: five for what can be checked (rules of the guide, tests, measurements), three for what was seen in the pictures at several widths, two for the judgement of people from outside. The last two were not given anywhere, because nobody from outside has looked. **Eight is therefore the most.** These are marks of the makers.

| | Before | Now | Why not more |
|---|--:|--:|---|
| Editorial quality | 5 | 7.5 | No professional editor has read it |
| Natural language | 4 | 7 | The same; some lists are still regular in shape |
| Technical credibility | 7 | 7.5 | No engineer from outside |
| Brand identity | 6 | 7 | No photographs of REAP's own work; the name awaits clearance |
| Visual design | 6 | 7.5 | Screens of the applications are dense, small on a phone until enlarged |
| Interaction design | 4 | 7.5 | |
| Navigation | 7 | 7.5 | |
| Mobile experience | 6 | 7 | Emulated; no real telephone |
| Commercial persuasiveness | 3 | 6 | No customer, reference, price or result can be shown |
| Institutional credibility | 6 | 7 | No institution has used it |
| Accessibility | 7 | 7.5 | No test by a person with a screen reader; no certificate |
| Performance | 8 | 8 | |
| Demonstration quality | 6 | 7.5 | One product of seven can be tried |

## 9. What remains

- **Not verified:** the live sites (this environment cannot open them), real telephones, a screen reader used by a person, delivery of email.
- **Editorial:** the applications keep their own wording ("invented" beside names, dense labels), which shows in the pictures. It is a separate task, because it changes the applications.
- **Visual:** a photograph of REAP's engineers at work would do more for trust than any effect. It needs their consent and the facility owner's.
- **Later:** an interactive Transition demonstration. Designed, not built: [115 §8](../115-public-demonstration.md#8--another-product-to-try). It needs its own recording and a common font folder, and one decision of the owner.

## 10. For the owner

1. ~~Test the four mailboxes in both directions before the upload.~~ On 27 December 2026 the owner reported that mail works both ways; not checked from here ([106 §11](../106-website-publication-runbook.md#11--the-addresses-for-enquiries)).
2. **Upload both folders,** then run the two checks and send the result.
3. **Privacy:** how long correspondence is kept, who reads it, and a lawyer's review (OA-15).
4. **Transition:** may fictional figures be tried interactively under the names of four real countries?
