#!/usr/bin/env node
// Tropos Systems corporate website: static build (C.9.0.14; redesigned C.9.2.6; seven products and tropos.systems C.10.6).
// Writes dist/ (HTML, CSS, fonts, pictures, icons, robots.txt, sitemap.xml, _headers). Independent of the products: no API
// calls, no cookies, no secrets, no scripts and no third-party requests (the typeface is self-hosted, OFL-1.1; pictures are
// our own, of synthetic demonstration data).
// Online on tropos.systems since 24 December 2026 (docs/106); this program publishes nothing by itself. By default every page is `noindex` and robots.txt disallows all crawling. A publication build needs
//   SITE_PUBLISH=yes SITE_URL=https://tropos.systems   (and the owner's approval: docs/106, OA-09, OA-15, OA-26)
// Product sign-in links appear only when SITE_APP_URLS is set, e.g. '{"energy":"https://energy.<domain>/"}'.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTACT, DEMO_OPEN, GROUPS, PAGES, PRODUCTS, SCREENS, SCREEN_NOTE, SEGMENTS, SITE, STATUS } from './src/content.mjs';
import { CSS } from './src/styles.mjs';
import { architectureSvg, ecosystemSvg, ICON, LOGO, productIcon } from './src/art.mjs';
import { headersFile } from './deploy/headers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'dist');
const publish = process.env.SITE_PUBLISH === 'yes';
const siteUrl = (process.env.SITE_URL ?? '').replace(/\/$/, '');
if (publish && !/^https:\/\/[a-z0-9.-]+$/i.test(siteUrl)) { console.error('SITE_PUBLISH=yes needs SITE_URL=https://<approved domain>'); process.exit(2); }
const apps = (() => { try { return JSON.parse(process.env.SITE_APP_URLS ?? '{}'); } catch { return {}; } })();
const appLinks = Object.entries({ energy: 'Tropos Energy', operations: 'Tropos Operations', transition: 'Tropos Transition', driver: 'Tropos Driver' })
  .filter(([k]) => /^https:\/\//.test(apps[k] ?? '')).map(([k, label]) => [apps[k], label]);

// The address of the public demonstration (docs/115), only after it is online and checked: SITE_DEMO_URL=https://demo.tropos.systems. Without it no page names it.
const demoUrl = (process.env.SITE_DEMO_URL ?? '').replace(/\/$/, '');
if (demoUrl && !/^https:\/\/[a-z0-9.-]+$/i.test(demoUrl)) { console.error('SITE_DEMO_URL is an address of the form https://demo.<domain>'); process.exit(2); }

rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, 'assets'), { recursive: true });
/** A published file carries its content in its name, so it may be cached for a year and never be out of date. */
const asset = (name, body) => {
  const ext = path.extname(name), file = `assets/${path.basename(name, ext)}.${createHash('sha256').update(body).digest('hex').slice(0, 10)}${ext}`;
  writeFileSync(path.join(out, file), body);
  return file;
};
// Self-hosted typeface (Archivo, SIL Open Font License 1.1), shipped with its licence.
const fontDir = path.join(path.dirname(createRequire(import.meta.url).resolve('@fontsource/archivo/package.json')), 'files');
const fonts = Object.fromEntries([400, 500, 600, 700].map((w) => [w, asset(`archivo-${w}.woff2`, readFileSync(path.join(fontDir, `archivo-latin-${w}-normal.woff2`)))]));
copyFileSync(path.join(fontDir, '..', 'LICENSE'), path.join(out, 'assets', 'ARCHIVO-OFL-LICENSE.txt'));
const css = asset('styles.css', CSS.replace(/\{\{font-(\d+)\}\}/g, (_, w) => path.basename(fonts[w])));
// Pictures (assets/screens and assets/social; origin and checksums in assets/PROVENANCE.md).
const pictures = Object.fromEntries(Object.entries(SCREENS).map(([k, s]) => [k, asset(s.file, readFileSync(path.join(here, 'assets', 'screens', s.file)))]));
const social = asset('tropos-social.png', readFileSync(path.join(here, 'assets', 'social', 'tropos-social.png')));
writeFileSync(path.join(out, 'favicon.svg'), ICON);
for (const f of ['favicon.ico', 'apple-touch-icon.png']) copyFileSync(path.join(here, 'assets', 'icons', f), path.join(out, f));

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Every page is a folder with an index.html, so its address is /energy/ on any static host, without a rule for rewriting.
const address = (slug) => (slug === 'index' ? '' : `${slug}/`);
const file = (slug) => (slug === '404' ? '404.html' : `${address(slug)}index.html`);
const idOf = (h) => `h-${String(h).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
const bySlug = Object.fromEntries(PRODUCTS.map((x) => [x.slug, x]));
const arrow = '<span class="arrow" aria-hidden="true">→</span>';

/** One page. Its links are relative, so the site also works in a folder of another site; 404.html is served at any depth and
 *  starts from the top. */
function render(p) {
  const root = p.slug === '404' ? '/' : p.slug === 'index' ? './' : '../';
  const href = (slug, hash = '') => `${root}${address(slug)}${hash}`;
  const src = (f) => `${root}${f}`;
  const here_ = (slug) => (slug === p.slug ? ' aria-current="page"' : '');

  const shot = (k, cls = '') => {
    const s = SCREENS[k], phone = s.w < s.h;
    const load = cls.includes('framed') ? 'fetchpriority="high"' : 'loading="lazy"'; // hero pictures load at once
    return `<figure class="shot ${cls}${phone ? ' phone' : ''}"><img src="${src(pictures[k])}" width="${s.w}" height="${s.h}" alt="${esc(s.alt)}" ${load} decoding="async"><figcaption><b>${esc(s.caption)}</b>${esc(SCREEN_NOTE)}</figcaption></figure>`;
  };
  const tag = (st) => `<span class="tag t-${st}">${esc(STATUS[st].label)}</span>`;
  const paras = (x) => (Array.isArray(x) ? x : x ? [x] : []).map((t) => `<p>${esc(t)}</p>`).join('\n');
  /** What a product does, under the state each thing is in: the state is said once, with its meaning. */
  const states = (items) => `<div class="states">${Object.keys(STATUS).filter((st) => items.some(([x]) => x === st)).map((st) => `<div class="state"><div>${tag(st)}<p class="note">${esc(STATUS[st].note)}</p></div><ul>${items.filter(([x]) => x === st).map(([, t]) => `<li>${esc(t)}</li>`).join('')}</ul></div>`).join('')}</div>`;

  const section = (s) => {
    const id = idOf(s.h ?? s.type), head = s.h ? `<h2 id="${id}">${esc(s.h)}</h2>` : '';
    const wrap = (inner, cls = '') => `<section class="s-${s.type}${cls ? ` ${cls}` : ''}"${s.h ? ` aria-labelledby="${id}"` : ''}><div class="wrap">${inner}</div></section>`;
    switch (s.type) {
      case 'pillars':
        return p.slug === 'index'
          ? wrap(`<div class="split"><div class="head">${head}</div><dl class="qa">${s.items.map((x) => `<div class="reveal"><dt>${esc(x.h)}</dt><dd>${esc(x.p)}</dd></div>`).join('')}</dl></div>`)
          : wrap(`${head}<div class="pillars">${s.items.map((x) => `<div class="pillar reveal"><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></div>`).join('')}</div>`);
      case 'portfolio':
        return wrap(`${head}<p class="intro">${esc(s.p)}</p><div class="portfolio">${GROUPS.map((g, i) => `<div class="group reveal${i === 0 ? ' wide' : ''}"><h3>${esc(g.h)}</h3><p>${esc(g.p)}</p><ul class="plist">${PRODUCTS.filter((x) => x.group === g.id).map((x) => `<li><a class="plink" href="${href(x.slug)}">${productIcon(x.slug)}<b>${esc(x.name)}</b><span class="d">${esc(x.p)}</span><span class="go">${esc(x.kicker)} ${arrow}</span></a></li>`).join('')}</ul></div>`).join('')}</div>
<div class="corebar reveal"><b>Tropos Core</b><span>Shared by all seven: identity and roles, separate organisations, provenance, audit trail, one programming interface.</span></div>`, 'tinted');
      case 'catalogue':
        return `<section class="s-catalogue" aria-label="Products"><div class="wrap">${GROUPS.map((g) => `<div class="cgroup"><h2 id="${g.id}">${esc(g.h)}</h2><p>${esc(g.p)}</p><div class="cards${PRODUCTS.filter((x) => x.group === g.id).length === 2 ? ' two' : ''}">${PRODUCTS.filter((x) => x.group === g.id).map((x) => { const pic = SCREENS[x.screen]; return `<a class="card reveal" href="${href(x.slug)}"><span class="pic${pic.w < pic.h ? ' phone' : ''}"><img src="${src(pictures[x.screen])}" alt="" width="${pic.w}" height="${pic.h}" loading="lazy" decoding="async"></span><span class="txt"><h3>${productIcon(x.slug)}${esc(x.name)}</h3><p>${esc(x.p)}</p><p class="who">For ${esc(x.who.charAt(0).toLowerCase() === 'e' && x.who.startsWith('EV') ? x.who : x.who.charAt(0).toLowerCase() + x.who.slice(1))}</p><span class="go">About ${esc(x.name)} ${arrow}</span></span></a>`; }).join('')}</div></div>`).join('')}<p class="picnote">${esc(SCREEN_NOTE)}</p></div></section>`;
      case 'service':
        return wrap(`<div class="service">${head}<p class="sub">${esc(s.sub)}</p><p class="intro">${esc(s.p)}</p><div class="pillars">${s.items.map((x) => `<div class="pillar reveal"><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></div>`).join('')}</div>
<p class="service-note">${tag('planned')} ${esc(s.note)}</p><p>${demoUrl ? `<a class="textlink" href="${esc(demoUrl)}/energy/">See the kind of evidence it works with ${arrow}</a><br>` : ''}<a class="textlink" href="${href(s.link[0])}">${esc(s.link[1])} ${arrow}</a></p></div>`, 'tinted');
      case 'core':
        return wrap(`${head}<p>${esc(s.p)}</p><div class="values">${s.items.map((x) => `<div class="value reveal"><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></div>`).join('')}</div>`, 'dark');
      case 'chain':
        return wrap(`${head}<p class="intro">${esc(s.p)}</p><ol class="chain">
<li class="reveal"><b>Read</b><p><a href="${href('edge')}">Edge</a> reads the equipment on site, keeps the readings through an outage and sends them signed.</p></li>
<li class="reveal"><b>Notice</b><p><a href="${href('energy')}">Energy</a> compares them with what was expected. A problem becomes an alarm, then a work order.</p></li>
<li class="reveal"><b>Go and see</b><p><a href="${href('field')}">Field</a> takes the technician through the visit, also offline. A supervisor checks the record.</p></li>
<li class="reveal"><b>Report</b><p>Energy reports what was found and done, reviewed by a second person before the customer sees it.</p></li></ol>`);
      case 'steps':
        return wrap(`${head}<ol class="steps">${s.items.map((x) => `<li class="reveal"><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></li>`).join('')}</ol>`);
      case 'feature':
        return wrap(`<div class="feature"><div>${head}${paras(s.p)}${s.link ? `<p><a class="textlink" href="${href(s.link[0])}">${esc(s.link[1])} ${arrow}</a></p>` : ''}</div><div class="reveal">${shot(s.screen)}</div></div>`, 'tinted');
      case 'values':
        return wrap(`${head}<div class="values">${s.items.map((x) => `<div class="value reveal"><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></div>`).join('')}</div>`, 'dark');
      case 'segments-teaser':
        return wrap(`${head}<ul class="chips">${SEGMENTS.map((x) => `<li><a href="${href('solutions', `#${x.id}`)}">${esc(x.h)}</a></li>`).join('')}</ul>`);
      case 'segments':
        return `<section class="s-segments" aria-label="Sectors"><div class="wrap"><div class="segments">${SEGMENTS.map((x) => `<article class="segment" id="${x.id}" aria-labelledby="h-${x.id}">
<h2 id="h-${x.id}">${esc(x.h)}</h2><p class="need">${esc(x.need)}</p><ul>${x.offer.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>
<p class="uses">${x.products.map((k) => `<a href="${href(k)}">${esc(bySlug[k].name)}</a>`).join(' · ')}</p></article>`).join('')}</div></div></section>`;
      case 'status':
      case 'items':
        return wrap(`${head}${s.p ? `<div class="prose">${paras(s.p)}</div>` : ''}${states(s.items)}`, s.type === 'status' ? 'tinted' : '');
      case 'related':
        return wrap(`${head}<ul class="related">${s.items.map(([k, t]) => `<li><a href="${href(k)}">${productIcon(k)}<b>${esc(bySlug[k].name)}</b><span>${esc(t)}</span></a></li>`).join('')}</ul>`, 'tight');
      case 'relation':
        return wrap(`${head}<div class="relation">${s.items.map((x) => `<div class="reveal"><h3>${esc(x.h)}</h3><p class="sub">${esc(x.sub)}</p><p>${esc(x.p)}</p></div>`).join('')}</div>`, 'tinted');
      case 'architecture':
        return wrap(`${head}<div class="diagram" tabindex="0" role="region" aria-label="Diagram (scrolls sideways on a small screen)">${architectureSvg()}</div>`);
      case 'contact': {
        const rows = [['E-mail', CONTACT.email, CONTACT.email && `mailto:${CONTACT.email}`], ['Telephone', CONTACT.phone, CONTACT.phone && `tel:${CONTACT.phone.replace(/[^+\d]/g, '')}`], ['Address', CONTACT.address, null]].filter(([, v]) => v);
        return wrap(`${head}${rows.length ? `<dl class="dl">${rows.map(([l, v, to]) => `<dt>${l}</dt><dd>${to ? `<a href="${esc(to)}">${esc(v)}</a>` : esc(v)}</dd>`).join('')}</dl>`
          : '<p class="notice">Enquiries are not open yet. Contact details appear here once REAP has approved them, together with the arrangements for privacy. There is no form on this site.</p>'}`);
      }
      case 'lost':
        return wrap(`${head}<ul class="related">${PRODUCTS.map((x) => `<li><a href="${href(x.slug)}">${productIcon(x.slug)}<b>${esc(x.name)}</b><span>${esc(x.kicker)}</span></a></li>`).join('')}</ul><p class="after"><a class="textlink" href="${href('index')}">Start page ${arrow}</a></p>`);
      case 'cta':
        if (s.demo === 'open' && !demoUrl) return ''; // says something only when there is something to open
        if (s.demo && demoUrl) {
          const d = p.slug === 'energy' ? DEMO_OPEN.energy : product ? DEMO_OPEN.preview : DEMO_OPEN;
          return wrap(`<div class="cta reveal"><div><h2 id="${id}">${esc(d.h)}</h2><p>${esc(d.p)}</p></div><a class="btn" href="${esc(demoUrl)}/${product ? `${p.slug}/` : ''}">${esc(d.label)}</a></div>`);
        }
        return wrap(`<div class="cta reveal"><div>${head}<p>${esc(s.p)}</p></div><a class="btn" href="${href(s.link)}">${esc(s.label)}</a></div>`);
      case 'text':
      default:
        return wrap(`<div class="split"><div class="head">${head}</div><div class="prose">${paras(s.p)}${s.signin ? (appLinks.length ? `<ul>${appLinks.map(([u, l]) => `<li><a href="${esc(u)}" rel="noopener">${esc(l)} sign-in</a></li>`).join('')}</ul>` : '<p class="notice">Sign-in is not available yet.</p>') : ''}</div></div>`);
    }
  };

  const product = bySlug[p.slug];
  const phoneHero = p.heroScreen && SCREENS[p.heroScreen].w < SCREENS[p.heroScreen].h;
  const art = p.heroArt === 'ecosystem' ? `<div class="hero-art">${ecosystemSvg()}</div>` : p.heroScreen ? `<div class="hero-art">${shot(p.heroScreen, 'framed')}</div>` : '';
  const crumbs = product ? `<nav aria-label="Breadcrumb"><ol class="crumbs"><li><a href="${href('products')}">Products</a></li><li><span aria-current="page">${esc(product.name)}</span></li></ol></nav>` : '';
  const hero = `<div class="hero${art ? (phoneHero ? ' with-phone' : ' with-art') : ''}${p.slug === 'index' ? ' home' : ''}"><div class="wrap hero-grid"><div>
${crumbs}${p.eyebrow ? `<p class="eyebrow rise">${product ? productIcon(p.slug) : ''}${esc(p.eyebrow)}</p>` : ''}<h1 class="rise">${esc(p.title).replace(/\b\w+-\w+/g, (w) => `<span class="nb">${w}</span>`)}</h1><p class="lede rise">${esc(p.lede)}</p>${p.slug === 'index' ? `<p class="ctas rise"><a class="btn" href="${href('products')}">Explore the products ${arrow}</a>${demoUrl ? `<a class="btn ghost" href="${esc(demoUrl)}/">Explore the demonstration</a>` : `<a class="btn ghost" href="${href('solutions')}">Find your sector</a>`}</p>` : ''}</div>${art}</div></div>`;

  const main = ['solutions', 'about', 'pilot', 'contact'].map((slug) => PAGES.find((x) => x.slug === slug));
  const plist = (g) => `<ul>${PRODUCTS.filter((x) => x.group === g.id).map((x) => `<li><a class="p" href="${href(x.slug)}"${here_(x.slug)}>${productIcon(x.slug)}<b>${esc(x.name)}</b><span>${esc(x.kicker)}</span></a></li>`).join('')}</ul>`;
  const groups = GROUPS.map((g) => `<div><h2>${esc(g.h)}</h2>${plist(g)}</div>`).join('');
  const inProducts = product ? ' aria-current="true"' : here_('products');
  const navDesktop = `<nav aria-label="Main" class="desktop"><ul><li><a href="${href('products')}"${inProducts}>Products</a><button type="button" class="more-btn" popovertarget="menu-products" aria-label="Show the seven products"><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2 4.2l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></li>${main.map((n) => `<li><a href="${href(n.slug)}"${here_(n.slug)}>${esc(n.nav)}</a></li>`).join('')}</ul></nav>`;
  const menus = `<div popover id="menu-products" class="menu"><nav aria-label="Products" class="wrap groups">${groups}<p class="all"><a href="${href('products')}">All products and how they fit together&nbsp;${arrow}</a></p></nav></div>
<div popover id="menu-site" class="menu phone"><nav aria-label="Menu" class="groups">${groups}<div class="plain"><a href="${href('products')}"${here_('products')}>All products</a>${main.map((n) => `<a href="${href(n.slug)}"${here_(n.slug)}>${esc(n.nav)}</a>`).join('')}</div></nav></div>`;

  const title = p.slug === 'index' ? `${SITE.name}: ${p.title.charAt(0).toLowerCase()}${p.title.slice(1)}` : p.title.includes(SITE.name) ? p.title : `${p.title} · ${SITE.name}`;
  const indexed = publish && !p.hidden;
  const url = `${siteUrl}/${address(p.slug)}`;
  const og = publish ? `<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(`${siteUrl}/${social}`)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(`${SITE.name}. ${SITE.tagline}`)}">
<meta name="twitter:card" content="summary_large_image">` : '';
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(p.summary ?? p.lede)}">
${indexed ? `<link rel="canonical" href="${esc(url)}">` : '<meta name="robots" content="noindex, nofollow">'}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(p.summary ?? p.lede)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:locale" content="en_GB">
${indexed ? og : ''}
<meta name="theme-color" content="#0B2627">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; script-src 'none'; form-action 'none'; base-uri 'none'">
<meta name="referrer" content="no-referrer">
<link rel="icon" href="${src('favicon.ico')}" sizes="32x32"><link rel="icon" href="${src('favicon.svg')}" type="image/svg+xml"><link rel="apple-touch-icon" href="${src('apple-touch-icon.png')}">
<link rel="preload" href="${src(fonts[600])}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${src(css)}">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site"><div class="wrap bar">
<a class="brand" href="${href('index')}" aria-label="Tropos Systems, start page">${LOGO}<span>TROPOS <b>SYSTEMS</b></span></a>
${navDesktop}
<button type="button" class="menu-btn" popovertarget="menu-site"><svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true" focusable="false"><path d="M1 1.5h14M1 6h14M1 10.5h14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>Menu</button>
</div></header>
${menus}
<main id="main" tabindex="-1">
${hero}
${p.sections.map(section).join('\n')}
</main>
<footer class="site"><div class="wrap">
<div class="cols">
<div><a class="brand" href="${href('index')}" aria-label="Tropos Systems, start page">${LOGO}<span>TROPOS <b>SYSTEMS</b></span></a><p>${esc(SITE.tagline)}</p></div>
<div><h2>Products</h2><ul>${PRODUCTS.map((x) => `<li><a href="${href(x.slug)}"${here_(x.slug)}>${esc(x.name)}</a></li>`).join('')}</ul></div>
<div><h2>Solutions</h2><ul>${SEGMENTS.map((x) => `<li><a href="${href('solutions', `#${x.id}`)}">${esc(x.h)}</a></li>`).join('')}</ul></div>
<div><h2>Tropos</h2><ul><li><a href="${href('about')}"${here_('about')}>About Tropos and REAP</a></li><li><a href="${href('pilot')}"${here_('pilot')}>Pilot programme</a></li><li><a href="${href('contact')}"${here_('contact')}>Contact</a></li><li><a href="${href('privacy')}"${here_('privacy')}>Privacy</a></li></ul></div>
</div>
<p class="fine">${esc(SITE.operator)} ${esc(SITE.nameNote)} This site uses no cookies and no tracking. Pictures show the Tropos demonstration with synthetic data.</p>
</div></footer>
</body>
</html>
`;
}

for (const p of PAGES) { const f = path.join(out, file(p.slug)); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, render(p)); }
// Which revision is online can be asked from outside (C.11E): until then it was found by comparing the files.
const git = (...a) => { try { return execFileSync('git', a, { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
writeFileSync(path.join(out, 'version.json'), `${JSON.stringify({ name: 'Tropos corporate website', commit: `${git('rev-parse', '--short=12', 'HEAD') || 'unknown'}${git('status', '--porcelain', '--', '.') ? ' with local changes' : ''}` }, null, 1)}\n`);
writeFileSync(path.join(out, 'robots.txt'), publish ? `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
if (publish) writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.filter((p) => !p.hidden).map((p) => `  <url><loc>${siteUrl}/${address(p.slug)}</loc></url>`).join('\n')}\n</urlset>\n`);
// Response headers for hosts that read this file (Cloudflare Pages, Netlify). Other hosts: deploy/.
writeFileSync(path.join(out, '_headers'), headersFile({ publish, assets: readdirSync(path.join(out, 'assets')).filter((f) => /\.[0-9a-f]{10}\.\w+$/.test(f)).sort().map((f) => `assets/${f}`) }));
const waits = [!Object.values(CONTACT).some(Boolean) && 'contact details not approved (OA-26)', /draft/.test(JSON.stringify(PAGES.find((p) => p.slug === 'privacy'))) && 'privacy statement not reviewed by counsel (OA-15)', !appLinks.length && 'no sign-in links', !demoUrl && 'no link to the demonstration (SITE_DEMO_URL)'].filter(Boolean);
console.log(`website: ${PAGES.length} pages → ${path.relative(process.cwd(), out) || out} (${publish ? `PUBLICATION build for ${siteUrl}` : 'not for publication: noindex, robots disallow'})`);
if (publish) console.log(`  before it goes online: ${waits.join('; ')}`);
