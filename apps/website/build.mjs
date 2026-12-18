#!/usr/bin/env node
// Tropos Systems corporate website: static build (C.9.0.14; redesigned C.9.2.6). Writes dist/ (HTML, CSS, fonts,
// screenshots, robots.txt, sitemap.xml). Independent of the products: no API calls, no cookies, no secrets, no scripts and
// no third-party requests (the typeface is self-hosted, OFL-1.1; screenshots are our own, of synthetic demonstration data).
// NOT PUBLISHED. By default every page is `noindex` and robots.txt disallows all crawling. A publication build needs
//   SITE_PUBLISH=yes SITE_URL=https://<approved domain>   (and owner approval: docs/81, OA-09/OA-15/OA-26)
// Product sign-in links appear only when SITE_APP_URLS is set, e.g. '{"energy":"https://energy.<domain>/"}'.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, PRODUCTS, SCREENS, SCREEN_NOTE, SEGMENTS, SITE, STATUS } from './src/content.mjs';
import { CSS } from './src/styles.mjs';
import { architectureSvg, ecosystemSvg, LOGO } from './src/art.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'dist');
const publish = process.env.SITE_PUBLISH === 'yes';
const siteUrl = (process.env.SITE_URL ?? '').replace(/\/$/, '');
if (publish && !/^https:\/\/[a-z0-9.-]+$/i.test(siteUrl)) { console.error('SITE_PUBLISH=yes needs SITE_URL=https://<approved domain>'); process.exit(2); }
const apps = (() => { try { return JSON.parse(process.env.SITE_APP_URLS ?? '{}'); } catch { return {}; } })();
const appLinks = Object.entries({ energy: 'Tropos Energy', operations: 'Tropos Operations', transition: 'Tropos Transition', driver: 'Tropos Driver' })
  .filter(([k]) => /^https:\/\//.test(apps[k] ?? '')).map(([k, label]) => [apps[k], label]);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const href = (slug) => (slug === 'index' ? 'index.html' : `${slug}.html`);
const idOf = (slug, h) => `h-${slug}-${String(h).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
const NAV = PAGES.filter((p) => p.slug !== 'index' && !p.footer);
const haveScreen = (k) => existsSync(path.join(here, 'assets', SCREENS[k].file));

function shot(k, cls = '') {
  const s = SCREENS[k];
  if (!haveScreen(k)) return '';
  const lazy = cls.includes('framed') ? 'fetchpriority="high"' : 'loading="lazy"'; // hero shots load at once
  return `<figure class="shot ${cls}${s.w < 600 ? ' phone' : ''}"><img src="${esc(s.file)}" width="${s.w}" height="${s.h}" alt="${esc(s.alt)}" ${lazy} decoding="async"><figcaption>${esc(SCREEN_NOTE)}</figcaption></figure>`;
}
const tag = (st) => `<span class="tag t-${st}">${esc(STATUS[st].label)}</span>`;
const items = (list) => `<ul class="items">${list.map(([st, t]) => `<li>${tag(st)}<span>${esc(t)}</span></li>`).join('')}</ul>`;
const paras = (p) => (Array.isArray(p) ? p : p ? [p] : []).map((t) => `<p>${esc(t)}</p>`).join('\n');

function section(p, s) {
  const id = idOf(p.slug, s.h ?? s.type);
  const head = s.h ? `<h2 id="${id}">${esc(s.h)}</h2>` : '';
  const wrap = (inner, cls = '') => `<section class="s-${s.type} ${cls}" aria-labelledby="${id}"><div class="wrap">${inner}</div></section>`;
  switch (s.type) {
    case 'pillars':
      return wrap(`${head}<div class="pillars">${s.items.map((x, i) => `<div class="pillar"><span class="num" aria-hidden="true">0${i + 1}</span><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></div>`).join('')}</div>`);
    case 'products':
      return wrap(`${head}<p class="intro">${esc(s.p)}</p><div class="products">${PRODUCTS.map((x) => `<a class="product" href="${href(x.slug)}">
<span class="kicker">${esc(x.kicker)}</span><h3>${esc(x.name)}</h3><p>${esc(x.p)}</p>${haveScreen(x.screen) ? `<img src="${esc(SCREENS[x.screen].file)}" alt="" width="${SCREENS[x.screen].w}" height="${SCREENS[x.screen].h}" loading="lazy" decoding="async"${SCREENS[x.screen].w < 600 ? ' class="phone"' : ''}>` : ''}<span class="more">Explore ${esc(x.name)} <span aria-hidden="true">→</span></span></a>`).join('')}</div>`, 'tinted');
    case 'feature':
      return wrap(`<div class="feature"><div>${head}${paras(s.p)}</div>${shot(s.screen)}</div>`);
    case 'values':
      return wrap(`${head}<div class="values">${s.items.map((x) => `<div class="value"><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></div>`).join('')}</div>`, 'dark');
    case 'segments-teaser':
      return wrap(`${head}<ul class="chips">${SEGMENTS.map((x) => `<li><a href="solutions.html#${x.id}">${esc(x.h)}</a></li>`).join('')}</ul>`);
    case 'segments':
      return `<section class="s-segments" aria-label="Sectors"><div class="wrap"><div class="segments">${SEGMENTS.map((x) => `<article class="segment" id="${x.id}" aria-labelledby="h-${x.id}">
<h2 id="h-${x.id}">${esc(x.h)}</h2><p class="need">${esc(x.need)}</p><ul>${x.offer.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>
<p class="uses">${x.products.map((k) => { const pr = PRODUCTS.find((y) => y.slug === k); return `<a href="${href(k)}">${esc(pr.name)}</a>`; }).join(' · ')}</p></article>`).join('')}</div></div></section>`;
    case 'status':
    case 'items':
      return wrap(`${head}${paras(s.p)}${items(s.items)}`);
    case 'architecture':
      return wrap(`${head}<div class="diagram">${architectureSvg()}</div>`);
    case 'cta':
      return wrap(`<div class="cta"><div>${head}<p>${esc(s.p)}</p></div><a class="btn" href="${href(s.link)}">${esc(s.label)}</a></div>`);
    case 'text':
    default:
      return wrap(`${head}${paras(s.p)}${s.signin ? (appLinks.length ? `<ul>${appLinks.map(([u, l]) => `<li><a href="${esc(u)}" rel="noopener">${esc(l)} sign-in</a></li>`).join('')}</ul>` : '<p class="notice">Sign-in is not available yet.</p>') : ''}`);
  }
}

const legend = `<ul class="legend" aria-label="Status labels">${Object.entries(STATUS).map(([k, s]) => `<li>${tag(k)} ${esc(s.note)}</li>`).join('')}</ul>`;

function hero(p) {
  const art = p.heroArt === 'ecosystem' ? `<div class="hero-art">${ecosystemSvg()}</div>` : p.heroScreen ? `<div class="hero-art">${shot(p.heroScreen, 'framed')}</div>` : '';
  const ctas = p.slug === 'index'
    ? '<p class="ctas"><a class="btn" href="solutions.html">Find your sector</a><a class="btn ghost" href="energy.html">Explore the products</a></p>' : '';
  return `<div class="hero${art ? ' with-art' : ''}${p.slug === 'index' ? ' home' : ''}"><div class="wrap hero-grid"><div>
${p.eyebrow ? `<p class="eyebrow">${esc(p.eyebrow)}</p>` : ''}<h1>${esc(p.title)}</h1><p class="lede">${esc(p.lede)}</p>${ctas}</div>${art}</div></div>`;
}

function page(p) {
  const canonical = publish ? `<link rel="canonical" href="${esc(`${siteUrl}/${p.slug === 'index' ? '' : href(p.slug)}`)}">` : '';
  const title = p.slug === 'index' ? `${SITE.name} — ${p.title}` : `${p.title} · ${SITE.name}`;
  const navList = NAV.map((n) => `<li><a href="${href(n.slug)}"${n.slug === p.slug ? ' aria-current="page"' : ''}>${esc(n.nav)}</a></li>`).join('');
  const ogImage = publish && p.heroScreen && haveScreen(p.heroScreen) ? `<meta property="og:image" content="${esc(`${siteUrl}/${SCREENS[p.heroScreen].file}`)}">` : '';
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(p.lede)}">
${publish ? '' : '<meta name="robots" content="noindex, nofollow">'}
${canonical}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(p.lede)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(SITE.name)}">
${ogImage}
<meta name="theme-color" content="#0E2E30">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; script-src 'none'; form-action 'none'; base-uri 'none'">
<meta name="referrer" content="no-referrer">
<link rel="preload" href="fonts/archivo-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="styles.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site"><div class="wrap bar">
<a class="brand" href="index.html" aria-label="Tropos Systems home">${LOGO}<span>TROPOS <b>SYSTEMS</b></span></a>
<nav aria-label="Main" class="desktop"><ul>${navList}</ul></nav>
<details class="mobile"><summary>Menu</summary><nav aria-label="Main (compact)"><ul>${navList}</ul></nav></details>
</div></header>
${hero(p)}
<main id="main">
${p.sections.map((s) => section(p, s)).join('\n')}
<section class="s-legend" aria-labelledby="h-status"><div class="wrap"><h2 id="h-status">What the labels mean</h2>${legend}</div></section>
</main>
<footer class="site"><div class="wrap">
<div class="cols">
<div><a class="brand" href="index.html" aria-label="Tropos Systems home">${LOGO}<span>TROPOS <b>SYSTEMS</b></span></a><p>${esc(SITE.tagline)}</p></div>
<div><h2>Products</h2><ul>${PRODUCTS.map((x) => `<li><a href="${href(x.slug)}">${esc(x.name)}</a></li>`).join('')}</ul></div>
<div><h2>Solutions</h2><ul>${SEGMENTS.map((x) => `<li><a href="solutions.html#${x.id}">${esc(x.h)}</a></li>`).join('')}</ul></div>
<div><h2>Company</h2><ul><li><a href="about.html">About</a></li><li><a href="pilot.html">Pilot programme</a></li><li><a href="contact.html">Contact</a></li><li><a href="${href('privacy')}"${p.slug === 'privacy' ? ' aria-current="page"' : ''}>Privacy</a></li></ul></div>
</div>
<p class="fine">${esc(SITE.operator)} ${esc(SITE.nameNote)} This site uses no cookies and no tracking. Screenshots show the Tropos demonstration with synthetic data.</p>
</div></footer>
</body>
</html>
`;
}

rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, 'fonts'), { recursive: true });
writeFileSync(path.join(out, 'styles.css'), CSS);
// Self-hosted typeface (Archivo, SIL Open Font License 1.1), shipped with its licence.
const require = createRequire(import.meta.url);
const fontDir = path.join(path.dirname(require.resolve('@fontsource/archivo/package.json')), 'files');
for (const w of [400, 500, 600, 700]) copyFileSync(path.join(fontDir, `archivo-latin-${w}-normal.woff2`), path.join(out, 'fonts', `archivo-latin-${w}-normal.woff2`));
copyFileSync(path.join(fontDir, '..', 'LICENSE'), path.join(out, 'fonts', 'ARCHIVO-OFL-LICENSE.txt'));
// Screenshots (assets/screens, captured from the synthetic demonstration; provenance in assets/PROVENANCE.md).
const screens = path.join(here, 'assets', 'screens');
if (existsSync(screens)) { mkdirSync(path.join(out, 'screens'), { recursive: true }); for (const f of readdirSync(screens)) copyFileSync(path.join(screens, f), path.join(out, 'screens', f)); }
for (const p of PAGES) writeFileSync(path.join(out, href(p.slug)), page(p));
writeFileSync(path.join(out, 'robots.txt'), publish ? `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
if (publish) writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.map((p) => `  <url><loc>${siteUrl}/${p.slug === 'index' ? '' : href(p.slug)}</loc></url>`).join('\n')}\n</urlset>\n`);
console.log(`website: ${PAGES.length} pages → ${path.relative(process.cwd(), out) || out} (${publish ? `PUBLICATION build for ${siteUrl}` : 'not for publication: noindex, robots disallow'})`);
