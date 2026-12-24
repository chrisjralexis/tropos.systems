# C.11D: the live website corrected, a demonstration for the public prepared

24 December 2026. **Nothing was published, bought or changed at a host or in the DNS.** Tested by its developers; no person outside the development has tried the demonstration.

| | Built | Tested on a development computer and in CI | Approved for publication | Online and checked there |
|---|---|---|---|---|
| Website corrections (part 1) | Yes | Yes | The site is approved; **the upload is open** | **No:** the live site is still version `a80b1dc` |
| Experience Centre and Energy demonstration (part 2) | Yes | Yes | **No** | **No** |
| Links from the website (part 3) | Yes, switched off | Yes | **No** | **No** |

## 1 · Commits

| | |
|---|---|
| Start | `2375950a88e8e91e8f767400dcda36e846f7795f`: eight checks green, no open pull request, tags rc.1 to rc.4 |
| #106, website | `e873396e6a5baa82972c4584ed56ea45a2b608af` |
| #107, demonstration | `7c3791770e9b6cd9fcf255ca04ab47edb63e5d1a` |
| End | The commit on `main` that brought this page |
| Database, API | No migration, no change of the interface |

## 2 · Defects corrected

| | Defect | Correction | Reaches people |
|---|---|---|---|
| A | A missing file on the website was kept as missing for a year | Rules only for files that exist | With the next upload |
| B | Netlify adds a script of its own to every page | Our policy refuses it; the check goes on reporting it; the ways to remove it are the owner's decision ([106 §10](../106-website-publication-runbook.md)) | It does not run today |
| C | The check from outside compared cache rules letter by letter | It compares what they say; as strict as before for a missing file | Tool |
| D | A document said that every live check had passed; it was 33 of 36 | Corrected | Done |
| E | One planned facility hid the savings of the whole portfolio, "not shared with your role" (Core; found while building the demonstration) | A planned facility no longer counts | With the next version |

## 3 · The demonstration

[115](../115-public-demonstration.md) describes it: static files in the visitor's browser, the real Energy application, answers calculated by the real Tropos Core at build time. The alternatives, a hosted demonstration backend and pictures only, and why not.

- **Energy, interactive:** portfolio, five facilities with ten sections each, four periods, the list of work with its filters, one issued report with its document, three questions to the Copilot. Three journeys: the owner (6 steps), from an alarm to a repair (5), the monthly report (3).
- **Not possible, and said so:** any change, own questions to the Copilot, personal data, facilities that are not in it. **Left out:** the Edge page, accounts, roles.
- **Field:** a guided preview with four real pictures, two of them of work without a connection. An interactive version would have to leave out photographs, files and location.
- **Operations, Driver, Transition, Edge, Intelligence:** guided previews; Transition with the comparison of four countries on invented figures.

| | |
|---|---|
| ![Experience Centre](../screenshots/c11d/experience-centre.jpg) | ![A guided journey in Energy](../screenshots/c11d/energy-journey.jpg) |
| ![Energy on a phone](../screenshots/c11d/energy-phone.jpg) | ![Preview of Field on a phone](../screenshots/c11d/field-preview-phone.jpg) |

## 4 · Security

There is no API, sign-in, database or secret behind it. Tested in the browser: no request leaves the site; requests made by hand for administration, sign-in, export and other facilities are refused inside the page and find nothing at the host; a persona in the address changes nothing; a script added by a host does not run. The recorder stops if the recording contains a real domain, another facility or organisation, another manufacturer or a word that belongs to a credential. No requirement of staging or production was changed. This was a check by the developers, not a penetration test.

## 5 · Tests

| | |
|---|---|
| Public demonstration, browser | 14 tests: every page answered, filters, journeys with the keyboard, report, refusals, requests by hand, headers, links, the published policy; 320, 390, 768, 1024, 1440 and 1920 px with an accessibility scan (no serious finding) |
| Website | 21 tests, one of them new for the links; browser tests as before and one new for a script that the host adds |
| Core | One new expectation for the savings; the suites as before |
| `npm run demo` | Started during this work and used for the new pictures; unchanged |
| All eight required checks | On the exact commit of each pull request before it was merged |

Not tried: a real host, a real phone, a screen reader. An automated scan does not prove accessibility.

## 6 · Size and cost

98 files, 3.2 MB, 2.1 MB as an archive. First visit: Energy about 0.4 MB, the Experience Centre with all pictures about 1.4 MB. Free at the recommended host; the table with the alternatives is in [115 §6](../115-public-demonstration.md). A staging or an invitation-only trial needs a server ([107](../107-staging-readiness.md)).

## 7 · What stays

- **The developer's work until private staging is not smaller:** 236 to 456 engineer-hours as before ([111](../111-developer-takeover-package.md)). The demonstration needs no developer to be published, and closes no step of the staging.
- The tag `v1.0.0-rc.5` waits for the server and for Debian's correction of `libc6`.
- **For the owner:** OA-C11D-01 and OA-C11D-02 in the [register](owner-action-register.md).

**Next:** publish the demonstration, then show it to three or four owners of solar facilities and write down what they ask. That says more about the first pilot than another function.
