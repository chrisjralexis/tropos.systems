# 118 · Partners and investors: what is public, and a room for the rest

27 December 2026 (C.11G). **A recommendation. Nothing here is switched on:** no account, guest, site, licence or setting was created or changed. What Microsoft offers was read from its public pages and has to be confirmed in REAP's own tenant (§6).

## 1 · Three levels

| Level | What | Where |
|---|---|---|
| **Public** | The need, the products and their state, the proposed commercial model without prices, how to begin a discussion | `tropos.systems/partners/` |
| **On request** | Company profile, capability statement, technology overview, roadmap, pilot framework | Sent or opened to a named person after a conversation |
| **Restricted** | Business case, assumptions, costs, funding, ownership, contracts, security findings | Opened to a named person after approval by REAP and a signed confidentiality agreement |

**Never in this repository, in a website build or in the demonstration:** anything of the second or third level. The repository is public, and a static website has no locked part. A hidden address, a password in a script or `noindex` protects nothing.

**The public way in** is a request by email (`Request for Information`, [contact.mjs](../apps/website/src/contact.mjs)). It asks for name, organisation, what is wanted and why. There is no sign-in button, because there is nothing behind it yet.

## 2 · Which kind of room

| | A. SharePoint site in REAP's Microsoft 365, guests by invitation | B. A part of Tropos itself | C. A portal of its own | D. A rented data room |
|---|---|---|---|---|
| New software | None | Screens, grants for each document, expiry | All of it | None |
| Before the first reader | Settings and a test with one guest | Staging, production, an identity provider, backups, an independent security test: none exists yet | The same, and a second system to maintain | A contract |
| Identity, second factor | Microsoft Entra, each reader with an own account | OIDC exists in Tropos; no provider is chosen (OA-13) | To be built | Included, by product |
| Expiry, withdrawal, record of access, versions | Included or by setting; to be confirmed for the licence in use | Withdrawal and audit exist for accounts; not for single documents | To be built | Usually included |
| Kept apart from customers' data | By nature | Only by software | By nature | By nature |
| Recurring cost | Existing licences, perhaps one step up (§5) | Hosting, provider, operation | Highest | For each room or month |
| Whoever takes over | Any Microsoft 365 administrator | A Tropos developer | A developer | Nobody |

**Recommended: A.** It uses what REAP has, needs no code, and any administrator can inherit it. **D** is the alternative when a transaction with many readers begins. **B** would put investors beside customers' records in a system that has not been operated or examined, to save nothing. Tropos has a tested foundation for sign-in, roles and audit, but no permission for a single document and no public deployment; it is therefore not used, and no switched-off copy was built.

## 3 · Rules for the room

1. **A site of its own,** used for nothing else. Never a folder in a site where staff work.
2. **By invitation, to a named person.** "Anyone" links off for this site. No shared account, no registration.
3. **Two people:** one asks, another approves; both are written down with purpose, folders and end date.
4. **Second factor for every guest.**
5. **Least access:** readers see the folders approved for them, read only. Restricted folders have their own group.
6. **An end date** for each guest, at most 90 days, renewed on purpose. Withdrawal takes effect the same day.
7. **One current version.** Drafts live elsewhere. A replaced document is taken out, the older version stays in the history for REAP.
8. **A record** of who opened what, reviewed once a month, exported if it is to be kept longer than the platform keeps it.
9. **Copies cannot be prevented.** Blocking downloads needs a further licence, and a screen can be photographed. What must not leave is not put in the room.
10. **Personal information** about readers: name, address, organisation, accesses. How long it is kept is a decision of REAP's, with counsel (OA-15).

How it should look to a reader: [design prototype](../design/information-room/index.html), with fictional documents. It is a drawing, not a room.

## 4 · What goes into it

| Folder | Content | Level | Source of facts |
|---|---|---|---|
| 01 Executive overview | Tropos, REAP, vision, position, proposed first market | On request | [Status](00-current-status.md) |
| 02 The problem | Fragmented operation, asset performance, charging, institutional reporting, small islands | On request | `partners/`; figures only from the source register |
| 03 The solution | Products, shared platform, engineering service, difference from manufacturers' portals | On request | [Product guides](handbook/products/) |
| 04 Market | Grenada, Eastern Caribbean, wider region, other island states | Restricted | Source register; no invented size |
| 05 Commercial model | Offers, recurring income, customer acquisition, what the pilots must show | Restricted | Owner |
| 06 Technology and intellectual property | Architecture at a high level, reuse, integration, ownership, own and commissioned work | Restricted | [117](117-intellectual-property-inventory.md), counsel |
| 07 Validation and roadmap | What exists, demonstration, pilots, staging, independent reviews, milestones | On request | [107](107-staging-readiness.md), [108](108-first-pilot-review-package.md), [109](109-independent-assessment-packages.md) |
| 08 Financial information | Budget, operating cost, assumptions, unit economics, scenarios, funding, use, sensitivity | Restricted | Owner, accountant |
| 09 Governance and risk | Security, privacy, professional responsibility, dependencies, commercial risk, development with AI and independent checks | Restricted | [Security review](25-security-review.md), owner |
| 10 Supporting documents | Company profile, capability statement, business case, presentation, technology overview, pilot framework, roadmap, due-diligence list | As marked | The above |

**Each document carries** class, version, date, owner, approver, and for every figure its source and date or the words "assumption" or "owner to provide". Working drafts were prepared outside this repository and given to the owner.

## 5 · What it may cost

Microsoft's public prices for the United States, for each internal user and month, from 1 July 2026, with Teams: Business Basic 7, Standard 14, Premium 22 US dollars ([announcement](https://www.microsoft.com/en-us/licensing/news/2026-m365-packaging-pricing-updates)). **The price for Grenada was not checked.** Guests are counted by monthly users, of which the first 50,000 are free of charge ([External ID](https://www.microsoft.com/en-us/security/pricing/microsoft-entra-external-id)); extras such as codes by SMS cost more. Only if Premium is needed (§6, question 2) would there be an additional recurring cost: the difference for the administrators of the room, not for the readers. A price for blocking downloads was not established.

## 6 · Before it is opened

**Questions that only REAP's tenant can answer**

| # | Question | Why |
|---|---|---|
| 1 | Which Microsoft 365 plan, and who administers it? | Everything else depends on it |
| 2 | Can a second factor be demanded of guests? "Security defaults" include guests but ask only when Microsoft considers it necessary; a rule for every sign-in needs Conditional Access (Entra ID P1, part of Business Premium) | Rule 4 |
| 3 | Is auditing switched on, and how long does it keep entries (180 days in the standard)? | Rule 8 |
| 4 | Can guests be given an end date for one site? | Rule 6 |
| 5 | Is Entra B2B in use for SharePoint sharing? Microsoft is retiring SharePoint's own codes by email; old links may stop working | Invitations |

**Activation, in this order.** Each step is REAP's, in REAP's own tenant.

- [ ] Name the owner of the room, a deputy, and the two who approve.
- [ ] Counsel: confidentiality agreement, notice about personal information, what may be said about funding.
- [ ] Answer the five questions; decide on the licence.
- [ ] Create the site, its two groups (on request, restricted) and the folders of §4. Sharing with named existing or new guests only.
- [ ] Set second factor, end dates, versions, auditing.
- [ ] Put in one harmless document. Invite **one test guest** from outside.
- [ ] Try as that guest: open the document; open a restricted address directly (refused); pass the link to another person (refused); sign in without the second factor (refused).
- [ ] Withdraw the guest: access ends. Let an end date pass: access ends. Find all of it in the record.
- [ ] Only then the approved documents. Then the first reader.

**Going back:** withdraw all guests, switch sharing off for the site. The public website does not change.

## 7 · Decisions of the owner

| # | Decision | Recommended |
|---|---|---|
| IR-1 | Room in Microsoft 365, rented data room, or documents by email for now | By email until there is a second serious reader; then A |
| IR-2 | Who approves a reader | Two named people |
| IR-3 | Is REAP looking for investment, and may that be said? Until then the website says that it is not announcing a fundraising | Ask counsel first |
| IR-4 | Who owns the software and the name ([117 §5](117-intellectual-property-inventory.md#5--what-reap-should-settle-first)) | Before any restricted document is shown |
| IR-5 | Prices and scenarios in the public [88](88-commercial-guide-and-cost-model.md) and `docs/pilot/unit-economics-assumptions.csv`: marked as assumptions, but an investor may read them as a plan | **Done on 28 December 2026:** removed from 88 on the owner's decision. The CSV holds no value, its cells for prices are empty. The history of the repository still keeps the old text |

## 8 · Knowing whether the website works, without watching people

**Nothing is measured today, and nothing was switched on.** In order of preference:

1. **Count the enquiries.** Each subject says where it came from. A list kept by hand (date, subject, sector, outcome) answers the question that matters most: who writes, and what becomes of it.
2. **Ask.** "How did you find us?" in the first answer.
3. **Search engines' own consoles.** They show which words led here, without anything on the page. They need the owner's account and a DNS entry.
4. **Statistics of the host,** counted from its logs, without a script or cookie, if the plan includes them; the privacy page would have to say so.
5. **A counting script** is the last choice: the content policy refuses scripts today, and the privacy page promises that there are none.

A useful set of numbers: enquiries by subject, share that becomes a conversation, conversations that become a pilot, days until the first answer.
