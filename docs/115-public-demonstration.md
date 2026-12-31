# 115 · The public demonstration

**Online since 25 December 2026** at <https://demo.tropos.systems>, published by the owner: Cloudflare Pages, project `tropos-demo`, uploaded by hand, files of `dd9444e`. The result of the check from outside (§7) is not recorded yet; the current state is in [00](00-current-status.md). Nothing in this document says that a customer uses Tropos, and a working demonstration completes no step of the staging acceptance ([107](107-staging-readiness.md)).

It is one set of static files with two parts:

| Address in the build | What a visitor gets |
|---|---|
| `/` | The **Experience Centre**: all seven products, which one can be used and which are shown in pictures, and what Tropos Core does |
| `/energy/` | **Tropos Energy, interactive:** the real application with an invented portfolio and three guided journeys. The guide shows its progress, marks the part of the page it speaks of, can be left and restarted, and ends with a way to REAP. The repair journey stays with one facility |
| `/field/`, `/edge/`, `/operations/`, `/driver/`, `/transition/`, `/intelligence/` | **Guided previews:** pictures of the demonstrations with an explanation, a list of steps, the products before and after, and the enquiry for that product. They say "Guided preview", not "interactive" |

## 1 · Try it here

```bash
npm run preview:public-demo      # builds it (about half a minute), then http://127.0.0.1:4700
```

`npm run demo` is something else and stays as it is: all applications with Tropos Core, development sign-in and every role, for this computer only. **It must never be put on the internet.**

## 2 · How the Energy demonstration works

1. `tools/public-demo/record.mts` starts the real Tropos Core in memory, without a network, and gives it the invented portfolio of `portfolio.ts`: five facilities, readings of 400 days from a simulator, one repaired fault, one open fault and two days without readings.
2. It then uses Tropos as people do: a job from an alarm or from the check of the output, a visit by a technician, the check by a supervisor, a report by one person and its approval by another, the confirmation by the customer. No figure is written by hand; Tropos calculates each one. **If the readings no longer tell the story of a journey** (low output, a finding with its limits, a visit that was reviewed, output that recovered), there is no build.
3. It asks what the application asks for a facility owner, and saves the answers in one file (0.5 MB, 80 kB compressed).
4. `apps/energy/demo/` is the real application of `apps/energy/src` with that file in place of a server. A question is answered from the file. **A change is refused with "Not available in this demonstration. Nothing was changed."** The clock stands at 16 December 2026, so that figures, dates and reports belong together.

The difference from the real application is one constant, `PUBLIC_DEMO` in `EnergyApp.tsx`: without it, nothing changes. With it there are no synthetic accounts, no "Sign out" and "Download my data" (there is no account), and no Edge page (no gateway is recorded; the preview shows one).

The three journeys (words: `apps/energy/demo/journeys.ts`):

| Journey | What a visitor follows |
|---|---|
| **My facilities at a glance** | The portfolio → one facility and where its figures come from → generation over time → a facility below expectation → missing data, which is not low output → a facility that is only planned |
| **From low output to recovery** | Output falls → what the readings show and what they do not → a visit is requested → the record of the technician, checked by a second person → completed is not yet recovered → the loss and the repair in the report |
| **The monthly report** | Prepared by one person, approved by another, accepted by the customer → what it says of its own limits → the readings as a file |

The list of work can be filtered in more ways than can be recorded. The browser narrows the recorded list, and the recorder compares this with Tropos Core for every single filter and for combinations. If they differ, there is no build.

**Why it cannot drift:** the answers are recorded anew by every build, and the browser suite of every pull request builds it and opens every page. A question without a recorded answer fails the test.

## 3 · The choice, and what was not chosen

| | A · static, in the browser (**chosen**) | B · hosted Tropos Core with a demonstration database | C · pictures only |
|---|---|---|---|
| Real application | Yes | Yes | No |
| Changes by visitors | Refused, and said so | Possible; must be separated and reset for each visitor | None |
| What can be attacked | Files. No sign-in, no API, no database, no secret | An API, sessions, a database, uploads, limits | Files |
| Cost a month | 0 to about 9 US dollars | A server and a database, monitoring, updates (compare [107](107-staging-readiness.md)) | 0 |
| Upkeep | The build and its test | A second environment to operate | New pictures after each change |

B is not needed to show Energy and would be a second system to look after before the first customer. C remains the right thing for the other products until somebody asks to try one.

## 4 · Three environments that share nothing

| | Public demonstration | Private staging | Production |
|---|---|---|---|
| Who | Anybody | Invited people | Customers |
| Data | Invented, inside the files | Invented at first | Real |
| Sign-in, database, storage, keys | **None** | Its own ([107](107-staging-readiness.md)) | Its own |
| State | Online | Not deployed | Does not exist |

Use another project at the host for the demonstration, not the one of the website. The address `energy.tropos.systems` is reserved for the real application. No requirement of staging or production was changed for the demonstration.

## 5 · Security

- **There is no server to attack.** `connect-src 'self'` and a function that answers every request inside the page: nothing that a visitor types leaves the browser. Requests made by hand for administration, sign-in or export get a refusal; the host answers 404. This does not depend on hidden buttons.
- **Scripts run only from `/energy/assets/`** of the published address. A script that a host adds to the page does not run; a test shows it.
- **What the build refuses to publish** (`record.mts` stops): an e-mail address outside `example.invalid`, a facility or organisation other than the invented ones, a manufacturer other than "Example Solar" and "Sample Power", words that belong to a credential. Coordinates of facilities are not in the answers. The local demonstration data are not used, because they name real manufacturers beside invented faults and a planned project of REAP.
- The headers are those of the website ([106](106-website-publication-runbook.md)) with this policy. Pages are asked for again after five minutes, files with their content in the name are kept for a year, a missing file is not remembered.
- No cookies, no form, no tracker, no location, no upload.

## 6 · Where to publish, and what it costs

Read in December 2026; prices change, look before you decide.

| | Carries | Cost | For the demonstration |
|---|---|---|---|
| **Cloudflare Pages, free** (recommended) | Requests for static files are free and not limited; 1,000 files for each upload by hand; 100 header rules | 0 | We have about 100 files and 88 rules. A subdomain works with one CNAME; the DNS stays where it is |
| Netlify, a second free account | 300 credits a month, a publication 15, a gigabyte about 20 | 0 | Enough, but when the credits are used up the demonstration pauses until the next month |
| Netlify, the account of the website | The same 300 credits **for both** | 0 | **Not recommended:** a busy demonstration would pause tropos.systems |
| Netlify Personal | 1,000 credits | about 9 US dollars a month | Possible; one place for both |

A first visit to the Energy demonstration takes about 0.4 MB, one to the Experience Centre with all pictures about 1.4 MB. A thousand visitors are about 2 GB.

**Later:** each further product that is made to try is another folder in the same project, without additional cost. An invitation-only trial or a private staging needs a server and a database: that is the list of [107](107-staging-readiness.md), not this one.

Sources: [custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/), [upload by hand](https://developers.cloudflare.com/pages/get-started/direct-upload/), [prices](https://developers.cloudflare.com/pages/functions/pricing/) and [limits](https://developers.cloudflare.com/workers/platform/limits/) of Cloudflare; [credits](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/credit-based-pricing-plans/) of Netlify.

## 7 · Publishing it, and every new version (after the owner's approval)

What the owner ticks, together with the website: [checklist](qa/c9.3-website-publication-checklist.md). Here are the steps in detail.

**Build**, from a commit on `main` whose checks have passed. The build refuses a changed working copy:

```bash
DEMO_PUBLISH=yes DEMO_URL=https://demo.tropos.systems DEMO_ALSO=https://NAME.pages.dev npm run build:public-demo
cd public-demo && zip -qr ../tropos-demo.zip . && cd ..
```

`NAME` is the project at Cloudflare. It lets the demonstration run at the address of the host before the DNS is set. `version.json` and the foot of every page name the commit.

**A new version** goes into the project that exists, `tropos-demo`: *Workers & Pages → tropos-demo → Create deployment*, drop the zip, then the check of step 4. Its address and the DNS stay as they are.

**The first time** (done on 25 December 2026; free account at Cloudflare, no card needed; wording as in their documentation, December 2026):

1. *Workers & Pages → Create application → Get started → Drag and drop your files*.
2. Project name: `NAME`, the one of the build, for example `tropos-demo`. If the name is taken, choose another one and build again.
3. Drop `tropos-demo.zip`, then **Deploy site**.
4. Check it before anybody sees the address: `node tools/public-demo/check.mjs https://NAME.pages.dev`. Every line must be ✓.

**The address:**

5. In the project: *Custom domains → Set up a domain* → `demo.tropos.systems`. Do this **before** the DNS, otherwise the address answers with error 522.
6. At the company that holds the domain, one new record; the existing ones stay as they are:

| Type | Name | Value |
|---|---|---|
| CNAME | `demo` | `NAME.pages.dev` |

7. Wait for "Active" at Cloudflare, then `node tools/public-demo/check.mjs https://demo.tropos.systems`.

**Then by hand**, on a phone and a computer: the three journeys to the end; open the issued report; the links to tropos.systems; one enquiry link (your mail program opens, nothing is sent).

**Only then the website** may point to it: one setting and a new upload ([106 §12](106-website-publication-runbook.md)).

**Back to an earlier version:** in the project under *Deployments*, choose the last good one and *Rollback*; if that is not offered, upload the earlier zip. **Take it away:** remove the custom domain and the CNAME. The website does not depend on it.

A change of content is a new build from `main` and a new upload. Nothing is published by itself.

## 8 · Another product to try

1. Its folder with a `demo` entry, like `apps/energy/demo`, and a recording of the answers for one role.
2. Its own guard against what must not be published, and its journeys.
3. A test that opens every page and finds no unanswered question.
4. In `tools/public-demo`: the folder in `build.mjs`, the scripts of that folder in `headers.mjs`, the badge in `centre.mjs`.

**Field** stays a guided preview: it works with a store on the phone, photographs, files and accounts, and a public version without these would show less than the pictures do.

### Tropos Transition: design for an interactive demonstration (C.11F, not built)

**Wanted:** Grenada, Barbados, Saint Lucia and Jamaica at `/transition/`: national indicators, comparison, reporting periods, coverage, methods and the limits of comparison. Read-only, fictional figures. The guided preview stays until this has passed the same tests as Energy.

**What is reused:** the application as it is, the fixtures of the four countries (`packages/shared/src/fixtures/transition.ts`), the recorder and `createAnswers`, the guide and its styles. No second Transition, no backend, no database on the internet.

| Part | Work |
|---|---|
| Role | One recorded viewer who may see the four countries. Submissions, decisions, invitations and administration are not recorded; a change is refused as in Energy |
| Recording | About ten read addresses for each country (`dashboard`, `series`, `report`, `quality`, `methods`, `register`, `ndc`, `releases`, …) and period. Comparison: 11 choices of two to four countries for each period. The reference country is applied in the browser. The size has to be measured |
| Shared parts | `answers.ts`, `notice.tsx` and `demo.css` move from `apps/energy/demo` to a place that both use; journeys and enquiry links become parameters |
| Fonts | **The limit that decides:** Energy publishes 60 font files, and Cloudflare Pages reads 100 header rules (88 are used). Two applications need one common font folder with the Latin files only |
| Security policy | `script-src` gets the second folder and nothing else |
| Words | The warning about fictional figures beside the name of a real country on **every** screen, also on a picture that somebody takes of it. Public statistics of the World Bank are left out, so that real and fictional figures never stand side by side |
| Tests | Every page of every country and period without an unanswered question; every choice of countries; no request leaves the browser; 320 to 1920 px |

**Before it begins, the owner decides** whether fictional figures may be tried interactively under the names of four real countries. The preview shows four pictures with a warning; an application invites copying single figures. The alternative is four invented countries, which costs new fixtures.

**Size:** of the order of the Energy demonstration (C.11D, part 2), which was one work package with its own pull request; the shared parts are saved, the font folder and the comparison are added.
