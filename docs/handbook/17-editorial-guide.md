# 17 · Editorial guide

How Tropos Systems and REAP write for the public: the corporate website, the Experience Centre, the demonstration and enquiry emails. It does not govern engineering documents or the wording inside the applications ([14](14-design-language.md)).

**Source of truth for the words:** `apps/website/src/content.mjs` (pages), `apps/website/src/contact.mjs` (addresses, subjects, enquiry texts), `tools/public-demo/previews.mjs` and `apps/energy/demo/journeys.ts` (demonstration). What a product does is stated in [products/](products/) first.

## 1 · Voice

Write as an experienced renewable energy engineer speaking to a customer or a professional partner: precise, calm and willing to say where knowledge ends.

- **Begin with the reader's situation.** "The owner also needs to know whether that output was reasonable" comes before any feature.
- **Use the trade's words** where the reader knows them, and explain them where they may not: expected yield, performance ratio, irradiance, reporting boundary.
- **Let sentences differ in length.** Three short statements in a row sound like a machine. So does a paragraph in which every sentence has the same shape.
- **One idea in a paragraph, one purpose in a section.** If nobody would miss it, delete it.
- **State the problem, then the product.** What it costs somebody not to know comes first; the function that answers it follows. A list of functions is a product guide, not a page for a customer (C.11G).
- **A scene at most twice on the whole site.** An opening with a van, a minister or a supermarket wears out quickly. Decorative wisdom ("lost generation does not announce itself") is cut.
- **Never "built for the people who …"** or any other sentence that would fit every company.
- **Give an example instead of an adjective.** "Three brands on five roofs" says more than "comprehensive".

## 2 · Names

| Use | For |
|---|---|
| **Energy and mobility intelligence** | The brand line, decided by the owner on 27 December 2026. It is the heading of the home page, with "Developed in Grenada for the Caribbean" above it, and stays as it is |
| **Tropos Systems** | The platform. "Tropos" is enough after the first mention |
| **REAP**, introduced as Renewable Energy Asset Performance Ltd. (REAP) | The company: a renewable energy engineering company in Grenada. REAP offers services, answers enquiries and employs engineers. Software does none of these |
| Tropos Energy, Field, Edge, Operations, Driver, Transition, Intelligence | The products, always with "Tropos" at first mention |
| Tropos Core | The common foundation, mentioned only where it helps. It is not offered separately |

No other company, customer, institution or project is named without written permission. The four countries of the Transition demonstration are real; their figures there are fictional. Say it that way round, and never "synthetic countries".

## 3 · Language

British spelling: organisation, authorisation, programme, metre and meter. "Email", without a hyphen. "Per cent" in text, % with a figure. Dates as 26 December 2026. Few dashes; a comma or a full stop is usually better. No exclamation marks.

| Write | Instead of |
|---|---|
| Issues requiring attention; facilities requiring attention | What needs a person |
| Customer authorisation | The customer allows it |
| Technician assignment | A dispatcher sends a person |
| Service visit | How a visit goes; go and see |
| Supervisor review | Someone else checks it; the supervisor's side |
| Compatible charger, equipment compatibility | A charger that fits |
| Available connectors | Free connectors: a motorist reads "free of charge" |
| Data completeness; a gap in the record | What we do not know |
| Authorised publication | Published by a person who may |
| Not comparable, with the reason | Said, not drawn |

**Not used at all:** revolutionary, game-changing, cutting-edge, seamless, unlock, empower, transform the landscape, redefine, unleash, "comprehensive suite", "in today's world", "island realities". A test refuses these words and the retired phrases above.

## 4 · Claims

Every public statement must be true on the day it is published, of the whole and not only of a part.

- **Engineering:** calculated figures show where to look. They do not establish the physical cause of a shortfall, and Tropos does not replace an inspection or an engineer's judgement.
- **Origin of data:** measured, reported, calculated, estimated and simulated are different things and are never exchanged.
- **Automation:** say who decides. A low figure does not raise a work order; a completed visit is not engineering acceptance.
- **Compatibility:** "compatible CSV files, validated before use". No unconditional support for a manufacturer. No equipment has been connected to Tropos Edge.
- **Institutions:** no adoption, endorsement or official status. MRV of programmes is not a capability ([116](../116-programme-mrv.md)).
- **Performance:** "reference yield" or "expected yield" is fixed and not adjusted for the weather of a period (B24). Say so wherever a short period is compared.
- **Edge readings** appear beside the equipment; they do not feed performance figures yet.
- **Methods:** REAP's engineers *will* review the calculations. Nobody has done so yet.
- **Partners and investors:** offers are proposals. No projection, price, market size, valuation or term, no "our partners", and the notice that REAP is not announcing a fundraising. A figure about the market needs a source that somebody has opened ([118](../118-partner-information-room.md)).
- **Commerce:** a pilot is being prepared. An enquiry is welcome and guarantees nothing. No prices, savings, response times or customers.
- **Security and privacy:** no "fully secure", "always available", "nothing is lost". The privacy page describes what happens, and says that a lawyer has not reviewed it.

## 5 · Status labels

| Label | Meaning |
|---|---|
| **Pilot preparation** | Developed and tested with sample data; a first evaluation is being prepared |
| **Laboratory testing** | Tested with a simulator, no physical equipment |
| **In development** | The application works with sample data and has not been used by customers |
| **Interactive demo / Guided preview** | What a visitor can open: the application, or pictures with an explanation |
| Implemented / Awaiting validation / Planned | For single capabilities under "Current position" |

**"Available"** describes connectors, storage or records. It never describes a product until customers use it.

A product page states its label and one plain sentence at the top, and details once, under "Current position". The same limitation is not repeated in every section, and never moved into small print or a tooltip.

## 6 · Sample data

- Each picture carries the words **Sample data**. Beside the first picture of a page stands that the organisations, sites and figures are fictional.
- The demonstration shows its sentence on every page: *Interactive demonstration — synthetic data. Not a live customer installation.* This exact wording is an owner's decision and is tested.
- Elsewhere prefer "sample data" and "fictional" to "synthetic", which belongs to engineering.

## 7 · Before and after

| Before | After | Why |
|---|---|---|
| The portfolio starts with what needs a person. | Portfolio view. Facilities requiring attention are listed first, with the reason. | Names the screen and what is on it |
| Built for islands, outages and doubt | Four different kinds of failure | A slogan gives way to the subject of the section |
| Four countries, one way of counting | National indicators that can be explained | The reader's need, not a phrase |
| Observations, measurements, photographs and a form. Without a signal, the work stays on the phone and is sent once when the connection returns. | Until then it exists only on that phone. If the device is lost, damaged or erased before it has synchronised, the unsent work is lost with it. | The limit is said where the benefit is |
| Enquiries are not open yet. | Whether you manage a solar installation, operate charging infrastructure or are considering an institutional partnership, we welcome the opportunity to discuss your requirements. | An invitation, since 26 December 2026 |

## 8 · Before publication

1. Read the page three times: as a prospective customer (is this for me, what do I do next?), as an engineer (is each statement correct?), as an official or lender (would I rely on this?).
2. Read it aloud. Rewrite what nobody would say.
3. Compare each statement with the product page in [products/](products/).
4. `npm test -w @tropos/website`: retired phrases, claims, length of titles and descriptions, every enquiry link.
5. New commercial commitments, addresses, partners and legal texts need the owner.
