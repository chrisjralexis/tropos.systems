# Corporate website (apps/website)

**Purpose:** explain Tropos Systems to visitors: the products, the sectors they serve and, for each capability, how far it is.

**Status:** built and tested, **not published**. Every build tells search engines to stay away unless it is a publication build.
What has to happen first: [publication checklist](../../qa/c9.3-website-publication-checklist.md). Domains: [docs/81](../../81-domains-dns-and-website.md).

## What it is

A static site: HTML, CSS, a font and pictures. No scripts, forms, cookies, analytics or requests to other sites, and no
connection to the products or their data. It can be hosted anywhere.

| File | Role |
|---|---|
| `apps/website/src/content.mjs` | **All text:** pages, products, sectors, status labels |
| `apps/website/src/styles.mjs`, `src/art.mjs` | Styles; diagrams and logo as SVG |
| `apps/website/build.mjs` | Writes `dist/` |
| `apps/website/assets/` | Pictures of the products with synthetic data; origin and checksums in `PROVENANCE.md` |
| `apps/website/scripts/capture-screens.mjs` | Takes the pictures again from a running demo |
| `apps/website/deploy/Caddyfile` | Example host configuration with security headers |

It has no API, database, roles or sign-in. Links to the products appear only if `SITE_APP_URLS` is set.

## Working on it

```sh
npm run build -w @tropos/website      # writes apps/website/dist
npm run preview -w @tropos/website    # http://localhost:4600
npm test -w @tropos/website
```

Browser check (accessibility, 320 px and wider): `tests/e2e/c9-website.spec.ts`.

## Configuration

| Setting | Effect |
|---|---|
| `SITE_PUBLISH=yes` with `SITE_URL=https://…` | Publication build: canonical links, sitemap, indexing allowed. **Needs the owner's approval** (OA-09, OA-15, OA-26) |
| `SITE_APP_URLS` | JSON with the products' addresses, for sign-in links |

## Rules that must stay

- **Every capability has a status label,** and the labels are explained on every page.
- **No claims that are not true today:** no customers, partners, testimonials, prices, certificates or savings. A test looks for them.
- Pictures are ours, of synthetic data, and say so.
- The privacy page describes this site only.

## Limitations

English only. No contact form. The pictures date from 10 December 2026 and are older than the present screens. Legal texts have not been reviewed by counsel.

## Extending it safely

Change text in `content.mjs`; the build and the tests do the rest. A new picture needs an entry in `PROVENANCE.md`. A new
capability starts with the label that is true now. Anything that needs a script or a form is a decision for the owner, because it changes the privacy statement.
