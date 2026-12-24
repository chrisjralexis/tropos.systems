# Corporate website (apps/website)

**Purpose:** explain Tropos Systems to visitors: the products, the sectors they serve and, for each capability, how far it is.

**Status:** built, tested, and **online on <https://tropos.systems>** since 24 December 2026. Every build tells search engines to stay away unless it is a publication build.
A merge changes nothing online: a person builds and uploads. How to publish, check and go back: [docs/106](../../106-website-publication-runbook.md). What has to be decided first: [checklist](../../qa/c9.3-website-publication-checklist.md).

## What it is

A static site: HTML, CSS, a font and pictures: a home page, all products, one page for each of the seven, solutions, pilot, about, contact and privacy. No scripts, forms, cookies, analytics or requests to other sites, and no
connection to the products or their data. It can be hosted anywhere.

| File | Role |
|---|---|
| `apps/website/src/content.mjs` | **All text:** pages, products, sectors, status labels |
| `apps/website/src/styles.mjs`, `src/art.mjs` | Styles; diagrams and logo as SVG |
| `apps/website/build.mjs` | Writes `dist/`: a folder for each page, files with their content in the name, `_headers`, `robots.txt`, sitemap |
| `apps/website/deploy/headers.mjs` | The security headers, in one place |
| `apps/website/scripts/check-site.mjs` | Checks a running copy from outside ([docs/106 §6](../../106-website-publication-runbook.md#6--check-from-outside)) |
| `apps/website/assets/` | Pictures of the products with synthetic data; origin and checksums in `PROVENANCE.md` |
| `apps/website/scripts/capture-screens.mjs` | Takes the pictures again from a running demo |
| `apps/website/deploy/Caddyfile` | Host configuration for a server of its own; a test compares it with the headers |

It has no API, database, roles or sign-in. Links to the products appear only if `SITE_APP_URLS` is set.

## Working on it

```sh
npm run build -w @tropos/website      # writes apps/website/dist
npm run preview -w @tropos/website    # http://localhost:4600
npm run rehearse -w @tropos/website   # publication and preview with the real server configuration (needs caddy)
npm test -w @tropos/website
```

Browser check (accessibility, 320 px and wider): `tests/e2e/c9-website.spec.ts`.

## Configuration

| Setting | Effect |
|---|---|
| `SITE_PUBLISH=yes` with `SITE_URL=https://…` | Publication build: canonical links, sitemap, indexing allowed. **Needs the owner's approval** (OA-09, OA-15, OA-26) |
| `SITE_APP_URLS` | JSON with the products' addresses, for sign-in links |

## Rules that must stay

- **No script, also not for menus and movement.** Menus use the browser's own popovers, movement is CSS, and there is none for people who asked for less.
- **Movement never fades.** Text may shift into its place; it has its full contrast from the first moment. A test reads it with the movement at its beginning.
- **Core is infrastructure,** not a product for sale: it is explained where the products share it.
- **Every capability has a status label,** and the labels are explained on every page.
- **No claims that are not true today:** no customers, partners, testimonials, prices, certificates or savings. No statement that is stronger than the software either ("nothing is lost", "always available"). Tests look for them.
- Pictures are ours, of synthetic data, and say so.
- The privacy page describes this site only.

## Limitations

English only. No contact form: the owner has not chosen how enquiries are received. Contact details are missing and marked as such. Legal texts have not been reviewed by counsel (OA-15). The site is online on `tropos.systems` since 24 December 2026 (Netlify, uploaded by hand).

## Extending it safely

Change text in `content.mjs`; the build and the tests do the rest. A new picture needs an entry in `PROVENANCE.md`. A new
capability starts with the label that is true now. Anything that needs a script or a form is a decision for the owner, because it changes the privacy statement.
