# 106 · Publishing the website on tropos.systems (C.10.6, C.10.8)

For the person who publishes `apps/website`. **Nothing here has been done.** No domain was registered or changed, no host was rented and nothing is online.

**Decided by the owner on 24 December 2026:** publish on `tropos.systems`, which is held within the owner's group (stated by the owner, not checked from this project); host **Netlify**; no contact shown; **without a review by counsel**, which the privacy page says. Open: a written permission for REAP to use the domain and the name, and who approves the exact version. 

**Online since 24 December 2026** at <https://tropos.systems>, approved and done by the owner. Version: `a80b1dc` (the files uploaded are the same, byte by byte, as a build of that commit). Host: Netlify, by hand (a folder is uploaded; nothing is published by itself when `main` changes). DNS stays at the registrar: `A @` and `CNAME www`; the entries that refuse e-mail in the name of the domain were kept, and have to change first when e-mail is set up. The check of §6 was run from outside by an independent auditor on 24 December 2026: **33 of 36 checks passed.** The three others are explained and corrected in §10; two of the corrections reach the visitor only with the next upload. (This page said for some hours that every check had passed. That was wrong.) **Before it, by decision, not done:** a review by counsel (OA-15). **To change it:** correct, merge, build as in §2, upload to the same project at Netlify, run §6, write the new commit here. **To go back:** Netlify keeps the earlier uploads.

What the website is and how to change it: [website guide](handbook/products/website.md). The platform's own hosts and their sign-in: [docs/81](81-domains-dns-and-website.md).

## 0 · For the owner: one page

Six answers are needed (OA-26). Without a domain or a reviewed text, nothing can start.

| # | Question | Choose | If you do not know |
|---|---|---|---|
| 1 | Does REAP hold `tropos.systems`, with a login that two people can use? | yes / no | Sign in at the registrar. Do not buy or transfer anything before that |
| 2 | Has counsel read the privacy page, "Tropos Systems" as a name, and the description of REAP? | yes, on: ____ / no | Send the pages as a PDF; no access to the software is needed |
| 3 | Which contact is shown? | (a) none, as now · (b) one address of REAP's mail that somebody reads every working day · (c) telephone and address too | (a). A form is a project of its own |
| 4 | Where is it hosted? | (a) a static host; ask for the price before choosing, the site is about 2 MB and has no program · (b) a small server of REAP | (a) |
| 5 | Which version? | the number of the commit that you have looked at | Ask the developer for a preview, then name what you saw |
| 6 | Who publishes, on which day, and who looks at it afterwards? | two names, one date | Not on a Friday |

Read every page once, on a telephone too, and ask at each label: *is this true today?* **Implemented**: built and tested, no customer yet. **Laboratory-tested**: tried with a simulator, no real equipment. **Synthetic demonstration**: invented data. **Awaiting real-world validation**: built, never tried with the real thing. **Planned**: does not exist.

**The start page names a service of REAP** (C.11A): *REAP Solar Asset Performance Service, powered by Tropos Energy and Tropos Field*, marked as "in preparation". Read it as a promise to customers: is this the service REAP will offer, under this name? If not, say so before the text goes to counsel.

You do not have to decide now: sign-in links, analytics, a form, a second language. The site has none of them, and needs none.

On the day itself, look at three things: the padlock in the address bar, `www.tropos.systems` jumping to `tropos.systems`, and whether REAP's e-mail still arrives.

## 1 · Before the day

| # | What | Who | Register |
|---|---|---|---|
| 1 | Confirm that REAP holds `tropos.systems`: registrar, account, renewal date, two-step sign-in, transfer lock | Owner | OA-09 |
| 2 | Legal texts reviewed: the privacy page, the name "Tropos Systems", the description of REAP | Counsel | OA-15, OA-05 |
| 3 | Contact details: four addresses, approved on 26 December 2026. Receiving and answering tested (§11) | Owner | OA-26 |
| 4 | Read every page. Each status label must still be true on that day | Owner, with a developer | OA-26 |
| 5 | Approve one commit for publication, by its number | Owner | OA-26 |
| 6 | Choose the host (§3) | Owner | OA-26 |

The website does not need the platform. It can be published before staging exists, and a fault in one cannot reach the other.

## 2 · Build

On a clean checkout of the approved commit, with Node 22:

```sh
npm ci
npm test -w @tropos/website
SITE_PUBLISH=yes SITE_URL=https://tropos.systems npm run build -w @tropos/website
git rev-parse HEAD          # write this down with the date
```

The result is `apps/website/dist`: HTML, one style sheet, one font, pictures. About 2 MB; no server program, database, secret or script.

| Build | `robots.txt` | Pages | For |
|---|---|---|---|
| Without settings | Refuses all | `noindex` in the page and in the header | Previews and trials |
| With both settings | Allows all, names the sitemap | Canonical address, sitemap, no `noindex` | Publication only |

**Try it first.** With [Caddy](https://caddyserver.com/docs/install) version 2 installed, `npm run rehearse -w @tropos/website` builds both, serves them on this computer with the configuration of §3 and certificates of its own, and runs the check of §6 against them. It also makes two mistakes on purpose: `SITE_ROBOTS` forgotten, and a preview put online. Nothing leaves the computer.

`SITE_PUBLISH=yes` without an `https://` address stops the build. A preview must never be made with these two settings.

## 3 · Host

Any host for static files works. It has to do six things:

1. serve `dist` as it is, with `index.html` for a folder and `404.html` (status 404) for an unknown address;
2. answer over HTTPS only, and send `http://` to `https://`;
3. send `www.tropos.systems` to `tropos.systems` with a permanent redirect that keeps the path;
4. send the headers of `apps/website/deploy/headers.mjs`;
5. keep the version before, to go back to it;
6. add nothing: no script, no analytics, no "optimiser" that rewrites pages.

| Kind | What to do | Note |
|---|---|---|
| **Static host** (for example Cloudflare Pages or Netlify) | Upload `dist`. The headers are read from `dist/_headers`. Set up the `www` redirect in the host's panel | Least work; certificates and going back are included |
| **Object storage behind a CDN** | Upload `dist`; set the headers, the 404 page and the redirect in the CDN | `_headers` is not read: enter the headers by hand and run §6 |
| **Own small server with Caddy** | `SITE_HOST=tropos.systems SITE_WWW=www.tropos.systems SITE_ROOT=/srv/tropos-website SITE_ROBOTS=all caddy run --config apps/website/deploy/Caddyfile` | Certificates are automatic. **Not** the server of the platform |

Without `SITE_ROBOTS=all`, Caddy adds `noindex` to every answer, whatever was built. This is on purpose.

## 4 · DNS

**First write down the zone as it is.** Export it at the DNS provider, or note every record. Then add; do not replace the zone.

| Record | Change |
|---|---|
| `MX`, and `TXT` for SPF, DKIM (`…_domainkey`), DMARC (`_dmarc`) | **Do not touch.** Mail depends on them |
| `TXT` for ownership checks (Google, Microsoft and others) | **Do not touch** |
| `NS`, `DS` | Do not touch, unless the owner is moving the DNS provider: that is a change of its own, on another day |
| `CAA` | If there is one, it must allow the certificate authority of the host. If there is none, none is needed |
| `A`, `AAAA`, `CNAME` of `@` and `www` | Change as below. Keep the old values |

A day before, lower the lifetime (TTL) of the records that will change to 300 seconds.

```text
; Static host. The host gives the exact target; ALIAS or ANAME, or "CNAME flattening", at the top of the zone.
@      ALIAS   <target given by the host>.
www    CNAME   <target given by the host>.

; Own server
@      A       <IPv4 of the web server>
@      AAAA    <IPv6 of the web server>      ; only if it answers there
www    CNAME   tropos.systems.

; If mail is NOT used with this domain, and only then
@      MX      0 .
@      TXT     "v=spf1 -all"
_dmarc TXT     "v=DMARC1; p=reject"
```

If the zone already has mail records, the last block is wrong: leave the mail records as they are.

Later hosts of the platform (`energy.`, `operations.` …) are added when they exist ([docs/81 §1](81-domains-dns-and-website.md)). No wildcard record.

## 5 · The day

1. Upload the build to the host under its temporary address. Run §6 against that address.
2. Add `tropos.systems` and `www.tropos.systems` at the host, so that certificates can be made.
3. Change the DNS (§4). Wait until both names answer.
4. Run §6 against the real address.
5. Look at every page on a phone and on a computer.
6. Record in `docs/00-current-status.md`: date, commit, host, who approved.
7. After a week without trouble, raise the TTL to 3600 seconds.

## 6 · Check from outside

```sh
node apps/website/scripts/check-site.mjs https://tropos.systems --www www.tropos.systems
```

It reads every page and reports: status, security headers, one address (redirects from `http` and `www`), canonical links, sitemap, `robots.txt`, the 404 page and its headers, long storage for files but not for a missing one, no script and no cookie. It ends with an error when one of them is wrong.

For a preview, which must stay out of search engines: `node apps/website/scripts/check-site.mjs <address> --preview`.

## 7 · Decisions that stay open

| Decision | Now | If changed |
|---|---|---|
| **HSTS for all hosts** (`includeSubDomains`, preload list) | This host only, one year | Only when every host under the domain answers over HTTPS. Preload can hardly be taken back |
| **Contact** | Contact page without a form | A form needs a provider, protection from abuse, somebody who answers, and a new privacy text |
| **Analytics** | None | Needs a new privacy text; the content policy refuses scripts today |
| **Sign-in links** (`SITE_APP_URLS`) | None | Only to production, never to staging |
| **`tropos.systems.com`** | Nothing | If REAP holds it: permanent redirect to `https://tropos.systems` |

## 8 · Going back

| What went wrong | What to do | How long |
|---|---|---|
| A page is wrong | Publish the build before at the host, or build the earlier commit again | Minutes |
| Headers, redirect or certificate wrong | Correct at the host. Until then set the old DNS values | 5 minutes with a TTL of 300 |
| The site must disappear | Take the domain off the host, or publish a build without the settings of §2 (it says `noindex`) | Minutes; search engines take days |
| Mail stopped | A mail record was changed. Put back the values written down in §4 | 5 minutes to an hour |

HSTS stays in browsers for a year: after publication the address can no longer be served over `http`.

## 9 · What was tried

Only on the development machine, with a made-up certificate: the publication build, the Caddy configuration, the redirects, and `check-site.mjs` against both. Tried again on 23 December 2026 (C.10.7): every link, picture and address of the 14 pages, both redirects, an address without its last stroke, a missing file, a forgotten `SITE_ROBOTS` and a preview served by mistake as if it were published. Two gaps of the Caddy configuration were found and corrected: the page for an unknown address went out without the security headers, and a missing file under `/assets` was kept as missing for a year. Not tried: a real host, a real certificate, real DNS.

Repeated on 23 December 2026 (C.10.8), now as one command (§2): five steps as expected. Every page was read again against what the software does today; no label had to change.

Repeated on 23 December 2026 (C.10.9): tests and all five steps as expected; 37 files, 1.9 MB. Each of the 15 pages at 1440 and 390 px: nothing wider than the screen, one main heading, every picture loads. The largest part of a page stands after 0.04 to 0.23 seconds, on the first visit after 0.9 seconds; that is on one computer, without a network between. The labels still say "pilot preparation" and "not yet operated for customers", which is true. Nothing was published, registered or switched on.

Repeated on 24 December 2026 (C.11B): one sentence about privacy notices corrected; tests and all five steps as expected.

Repeated on 24 December 2026 (C.11A), after the texts and the movement of the pages had changed: tests and all five steps as expected; 37 files, 1.9 MB. An independent audit had found words that were hard to read while a page moved in. Every text of 15 pages is read now at 320, 390, 768 and 1440 px with the movement at its beginning, and nothing is below the contrast that is asked for (WCAG 2.2, 1.4.3). Nothing was published.

## 10 · What the live site showed, and Netlify's own script

An independent audit read the live site on 24 December 2026 (version `a80b1dc`). Pages, links, addresses, redirects and security headers were right. Three checks were not:

| | Finding | Correction |
|---|---|---|
| A | An address under `/assets` that does not exist answered 404 **and** "keep for a year" | Netlify uses a rule for `/assets/*` for missing files too. `_headers` now names each existing file; a missing one gets no such rule. **In the repository; online with the next upload** |
| B | Netlify writes its badge into every page: a `<script>` from `/.netlify/scripts/` | Not ours to remove in the files. See below |
| C | `public,max-age=…` was refused because the check expected a space | The check compares what the rule says. The check for missing files is as strict as before |

**The badge.** Since August 2026 Netlify adds "Powered by Netlify" to new projects on the free plan. Reports of other users say that the switch is under *Project configuration → General → Powered by Netlify badge* and that it needs a paid plan (Personal, about 9 US dollars a month). This was read, not tried: look there first.

- **The script is delivered, and it does not run.** Our policy says `script-src 'none'`, so the browser refuses it: no badge, no request to Netlify's script, no data. A browser test shows this with the policy as it is.
- What stays: the page is not byte for byte what was built, and the check of §6 goes on reporting it. That is on purpose.
- **Do not** weaken the policy, and do not hide the badge with style rules: the badge may be a condition of the free plan. Ways out, all the owner's decision: the switch or the paid plan; another host.

**What the free plan can carry.** 300 credits a month; a publication costs 15, a gigabyte of traffic about 20 (third-party figures of 2026; look at the account). When they are used up, **every project of the account pauses until the next month**, and more cannot be bought. For the website alone this is plenty: a first visit takes about 0.3 MB. It is the reason not to put a demonstration with many files into the same account.

## 11 · The addresses for enquiries

Since 26 December 2026 the site invites enquiries, on the owner's instruction. Four addresses, each for its purpose: `enquiries@tropos.systems` (products, technical questions, demonstrations), `info@tropos.systems` (company, media, privacy), `pilots@tropos.systems`, `partnerships@tropos.systems`. They and the subject of every link stand in `apps/website/src/contact.mjs`; the demonstration uses the same file. A link opens the visitor's own mail program. No form, no tracker, no customer system.

The mailboxes belong to the owner's Microsoft 365. Nothing here sends, reads or tests mail. **The owner checks before the upload:**

1. **Each address receives** a message from an address outside the company, for example from a private mailbox, and somebody named reads it, with a deputy.
2. **Answers arrive.** Until December 2026 the records of the domain told the world that nobody may send mail as `tropos.systems` (`v=spf1 -all`, an empty DKIM key, DMARC `p=reject`). If they are unchanged, enquiries may arrive while **every answer is rejected**. Microsoft 365 shows the MX, SPF and DKIM records that the domain needs. Then answer a test from two different providers and look into the spam folder. **27 December 2026: the owner reports that mail works in both directions.** Which providers were tried was not said, and nothing was checked from this project.
3. **The name that a recipient sees** is "Tropos Systems by REAP", and no internal address appears in the answer or its header `Reply-To`.
4. **Open:** how long messages are kept, and who may read them. The privacy page makes no statement about either (OA-15).

## 12 · The link to the public demonstration

The site names no demonstration that a visitor cannot open. The links exist and are off: the start page, the page of each product, the solutions, the pilot and contact pages, and the REAP Solar Asset Performance Service.

When the demonstration is online and `node tools/public-demo/check.mjs https://demo.tropos.systems` has no ✗ ([115 §7](115-public-demonstration.md)), build the website with its address and upload it as usual:

```sh
SITE_PUBLISH=yes SITE_URL=https://tropos.systems SITE_DEMO_URL=https://demo.tropos.systems npm run build -w @tropos/website
```

Without `SITE_DEMO_URL` the next build has no link again. If the demonstration is taken away, publish the website without it first.
