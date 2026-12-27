# Corporate website (apps/website)

**Purpose:** explain Tropos Systems to visitors: the products, the sectors they serve and, for each capability, how far it is.

**Status:** built, tested, and **online on <https://tropos.systems>** since 24 December 2026. Every build tells search engines to stay away unless it is a publication build.
A merge changes nothing online: a person builds and uploads. How to publish, check and go back: [docs/106](../../106-website-publication-runbook.md). What has to be decided first: [checklist](../../qa/c9.3-website-publication-checklist.md).

## What it is

A static site: HTML, CSS, a font and pictures: a home page, all products, one page for each of the seven, solutions, pilot, about, partners and investors, contact and privacy. No scripts, forms, cookies, analytics or requests to other sites, and no
connection to the products or their data. It can be hosted anywhere.

| File | Role |
|---|---|
| `apps/website/src/content.mjs` | **All text:** pages, products, sectors, status labels. How it is written: [editorial guide](../17-editorial-guide.md) |
| `apps/website/src/contact.mjs` | **The four public addresses,** and the recipient and subject of every enquiry link. Nothing else in the site writes an address |
| `apps/website/src/styles.mjs`, `src/art.mjs` | Styles; diagrams and logo as SVG |
| `apps/website/build.mjs` | Writes `dist/`: a folder for each page, files with their content in the name, `_headers`, `robots.txt`, sitemap |
| `apps/website/deploy/headers.mjs` | The security headers, in one place |
| `apps/website/scripts/check-site.mjs` | Checks a running copy from outside ([docs/106 §6](../../106-website-publication-runbook.md#6--check-from-outside)) |
| `apps/website/assets/` | Pictures of the products with synthetic data; origin and checksums in `PROVENANCE.md` |
| `apps/website/scripts/capture-screens.mjs` | Takes the pictures again: Energy from the public demonstration, the others from a running demo |
| `apps/website/deploy/Caddyfile` | Host configuration for a server of its own; a test compares it with the headers |

It has no API, database, roles or sign-in. Links to the products appear only if `SITE_APP_URLS` is set.

## Working on it

```sh
npm run build -w @tropos/website      # writes apps/website/dist
npm run preview -w @tropos/website    # http://localhost:4600
npm run rehearse -w @tropos/website   # publication and preview with the real server configuration (needs caddy)
npm test -w @tropos/website
```

Browser checks: `tests/e2e/c9-website.spec.ts` (accessibility, 320 px and wider, menus, movement) and `c11f-website-interaction.spec.ts` (cards, enlarged pictures, the example, contact; also in Firefox and WebKit).

## Configuration

| Setting | Effect |
|---|---|
| `SITE_PUBLISH=yes` with `SITE_URL=https://…` | Publication build: canonical links, sitemap, indexing allowed. **Needs the owner's approval** (OA-09, OA-15, OA-26) |
| `SITE_APP_URLS` | JSON with the products' addresses, for sign-in links on the contact page. Without it the page does not mention sign-in |
| `SITE_DEMO_URL` | Address of the public demonstration, for the links to it ([106 §12](../../106-website-publication-runbook.md)) |
| `SITE_OUT` | Another output folder, for tests |

## Rules that must stay

- **No script, also not for menus, enlarged pictures and movement.** Menus and pictures are the browser's own popovers, the situations on the home page and the example on the Energy page are `details` of one name, movement is CSS, and there is none for people who asked for less.
- **A card that can be opened is one link over its whole surface** (`.lift`): the link of its heading is stretched over it. No second control on it. A card without a destination does not use the class. An address that can be copied stands above the link.
- **Enquiries are `mailto:` links with a subject from `contact.mjs`.** No form, no copy of the message, no record or name in the link. A new purpose is a new route there, and a line in the test.
- **Movement never fades.** Text may shift into its place; it has its full contrast from the first moment. A test reads it with the movement at its beginning.
- **The picture of the platform** shows which products work together: `RELATIONS` in `art.mjs` is the list, and the styles for pointing and for the keyboard are made from it.
- **The page for partners and investors stays public in every word.** What is confidential is never in the build ([118](../../118-partner-information-room.md)). No sign-in link without a room behind it.
- **Core is infrastructure,** not a product for sale: it is explained where the products share it.
- **Every product says at the top how far it is,** and every capability under "Current position" has an explained label.
- **No claims that are not true today:** no customers, partners, testimonials, prices, certificates or savings. No statement that is stronger than the software either ("nothing is lost", "always available"). Tests look for them.
- Pictures are ours, of sample data, and say so.
- The privacy page describes this site, the public demonstration and correspondence by email.

## Limitations

English only. No contact form: enquiries are written in the visitor's own mail program (four addresses, approved by the owner on 26 December 2026). Whether mail is delivered and answered is not tested by this repository. Legal texts have not been reviewed by counsel (OA-15). The site is online on `tropos.systems` since 24 December 2026 (Netlify, uploaded by hand).

## Extending it safely

Change text in `content.mjs`; the build and the tests do the rest. A new picture needs an entry in `PROVENANCE.md`. A new
capability starts with the label that is true now. Anything that needs a script or a form is a decision for the owner, because it changes the privacy statement.
