#!/usr/bin/env node
// Tropos Systems corporate website: static build (C.9.0.14; redesigned C.9.2.6; seven products and tropos.systems C.10.6).
// Writes dist/ (HTML, CSS, fonts, pictures, icons, robots.txt, sitemap.xml, _headers). Independent of the products: no API
// calls, no cookies, no secrets, no scripts and no third-party requests (the typeface is self-hosted, OFL-1.1; pictures are
// our own, of synthetic demonstration data).
// Online on tropos.systems since 24 December 2026 (docs/106); this program publishes nothing by itself. By default every page is `noindex` and robots.txt disallows all crawling. A publication build needs
//   SITE_PUBLISH=yes SITE_URL=https://tropos.systems   (and the owner's approval: docs/106, OA-09, OA-15, OA-26)
// Product sign-in links appear only when SITE_APP_URLS is set, e.g. '{"energy":"https://energy.<domain>/"}'. Enquiry links come from src/contact.mjs.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPANY, PRODUCT_ENQUIRY, addressOf, mailto } from './src/contact.mjs';
import { GROUPS, PAGES, PARTNERS, PRODUCTS, SCREENS, SCREEN_NOTE, SEGMENTS, SITE, STAGE, STATUS, WALK, WORK } from './src/content.mjs';
import { esc, figures } from './src/figure.mjs';
import { CSS } from './src/styles.mjs';
import { LAYERS, architectureSvg, ecosystemSvg, icon, ICON, LOGO, productIcon } from './src/art.mjs';
import { headersFile } from './deploy/headers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.env.SITE_OUT ? path.resolve(process.env.SITE_OUT) : path.join(here, 'dist'); // SITE_OUT: a folder of its own for a test that runs beside others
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

  const { shot, views } = figures((k) => src(pictures[k]));
  const tag = (st) => `<span class="tag t-${st}">${esc(STATUS[st].label)}</span>`;
  const stage = (x) => `<span class="tag g-${x.stage}">${esc(STAGE[x.stage].label)}</span>`;
  const opens = (x) => `<span class="tag g-demo">${x.demo === 'open' ? 'Interactive demo' : 'Guided preview'}</span>`;
  const paras = (x) => (Array.isArray(x) ? x : x ? [x] : []).map((t) => `<p>${esc(t)}</p>`).join('\n');
  /** What exists and what does not, under one explained label each. */
  const states = (items) => `<div class="states">${Object.keys(STATUS).filter((st) => items.some(([x]) => x === st)).map((st) => `<div class="state"><div>${tag(st)}<p class="note">${esc(STATUS[st].note)}</p></div><ul>${items.filter(([x]) => x === st).map(([, t]) => `<li>${esc(t)}</li>`).join('')}</ul></div>`).join('')}</div>`;
  const button = (to, label, ghost) => `<a class="btn${ghost ? ' ghost' : ''}" href="${esc(to)}">${esc(label)} ${arrow}</a>`;
  /** An action of content.mjs: ['page', slug, label], ['mail', route, label] ['hash', id, label] or ['demo', path, label]. Without a demonstration online the last one is left out. */
  const target = ([kind, x]) => (kind === 'page' ? href(x) : kind === 'hash' ? `#${x}` : kind === 'mail' ? mailto(x) : demoUrl ? `${demoUrl}/${x}` : null);
  const actions = (list) => list.filter((a) => target(a)).map((a, i) => button(target(a), a[2], i > 0)).join('');
  /** The address in words, for a visitor without a mail program: it can be selected and copied. */
  const written = (route) => `<p class="addr-line">Email <span class="addr">${esc(addressOf(route))}</span></p>`;

  const section = (s) => {
    const id = idOf(s.h ?? s.type), head = s.h ? `<h2 id="${id}">${esc(s.h)}</h2>` : '';
    const wrap = (inner, cls = '') => `<section class="s-${s.type}${cls ? ` ${cls}` : ''}"${s.h ? ` aria-labelledby="${id}"` : ''}><div class="wrap">${inner}</div></section>`;
    const more = s.link ? `<p><a class="textlink" href="${href(s.link[0])}">${esc(s.link[1])}${arrow}</a></p>` : '';
    switch (s.type) {
      case 'challenge':
        return wrap(`<div class="challenge"><div class="head">${head}<p class="intro">${esc(s.p)}</p></div><ul class="rows">${s.items.map((x) => `<li><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p><a class="textlink" href="${href('products', `#${x.to}`)}">${esc(x.label)}${arrow}</a></li>`).join('')}</ul></div>`);
      case 'work':
        return wrap(`${head}<p class="intro">${esc(s.p)}</p><div class="walk scenes">${WORK.map((x, i) => `<details name="work"${i === 0 ? ' open' : ''}><summary><span class="t">${esc(x.h)}<small>${esc(x.tag)}</small></span></summary><div class="panel">${shot(x.screen)}<div class="panel-text"><p class="case">${esc(x.p)}</p><ol>${x.steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol><p class="onward">${demoUrl ? `<a class="textlink" href="${esc(`${demoUrl}/${x.demo[0]}`)}">${esc(x.demo[1])}${arrow}</a>` : ''}<a class="textlink" href="${href(x.page[0])}">${esc(x.page[1])}${arrow}</a></p></div></div></details>`).join('')}<p class="walk-none">Select a situation to see how it is resolved.</p></div>`, 'tinted');
      case 'invite':
        return wrap(`<div class="split"><div class="head">${head}</div><div class="prose">${paras(s.p)}<p class="onward"><a class="textlink" href="${href(s.link[0])}">${esc(s.link[1])}${arrow}</a><a class="textlink" href="${href(s.also[0])}">${esc(s.also[1])}${arrow}</a></p></div></div>`);
      case 'sequence':
        return wrap(`${head}<p class="intro">${esc(s.p)}</p><ol class="sequence">${s.items.map((x) => `<li><div><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></div><p class="uses">${x.products.map((k) => `<a href="${href(k)}">${productIcon(k)}${esc(bySlug[k].name)}</a>`).join('')}</p><span class="tag g-${x.stage}">${esc(STAGE[x.stage].label)}</span></li>`).join('')}</ol>`, 'tinted');
      case 'table': // On a phone each row is a block; the roles keep it a table for a screen reader when the display changes.
        return wrap(`${head}<p class="intro">${esc(s.p)}</p><table class="offers" role="table"><thead role="rowgroup"><tr role="row">${s.head.map((x) => `<th role="columnheader" scope="col">${esc(x)}</th>`).join('')}</tr></thead><tbody role="rowgroup">${s.rows.map(([first, ...rest]) => `<tr role="row"><th role="rowheader" scope="row">${esc(first)}</th>${rest.map((x, i) => `<td role="cell"><span class="lab" aria-hidden="true">${esc(s.head[i + 1])}</span>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      case 'columns':
        return wrap(`${head}<p class="intro">${esc(s.p)}</p><div class="columns">${s.items.map((x) => `<div><h3>${esc(x.h)}</h3><ul>${x.list.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`).join('')}</div>`, 'dark');
      case 'collaborate':
        return wrap(`${head}<ul class="contacts">${s.items.map((x) => `<li class="contact lift"><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p><a class="go" href="${esc(mailto(x.route))}">${esc(x.label)} ${arrow}</a></li>`).join('')}</ul>`, 'tinted');
      case 'information':
        return `<section class="s-information" aria-labelledby="information"><div class="wrap"><h2 id="information">${esc(s.h)}</h2><p class="intro">${esc(s.p)}</p><div class="info"><div><h3>Public</h3><ul>${s.open.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div><div><h3>On request</h3><ul>${s.request.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div></div><p class="info-note">${esc(s.note)}</p><p class="onward"><a class="btn solid" href="${esc(mailto(s.route))}">${esc(s.label)} ${arrow}</a><span>or write to <span class="addr">${esc(addressOf(s.route))}</span></span></p></div></section>`;
      case 'notice':
        return `<section class="s-notice" aria-labelledby="${id}"><div class="wrap">${head}<p>${esc(s.p)}</p></div></section>`;
      case 'problem':
      case 'feature':
        return wrap(`<div class="feature${s.flip ? ' flip' : ''}${s.screen && SCREENS[s.screen].w < SCREENS[s.screen].h ? ' narrow' : ''}"><div>${head}${paras(s.p)}${more}</div><div class="reveal">${shot(s.screen)}</div></div>`, s.type === 'feature' && !s.flip ? 'tinted' : '');
      case 'service':
        return wrap(`<div class="service"><div>${head}<p class="intro">${esc(s.p)}</p><div class="service-note"><span class="tag g-pilot">${esc(STAGE.pilot.label)}</span><p>${esc(s.note)}</p></div>${more}</div><ol class="offer">${s.items.map((x) => `<li class="reveal"><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></li>`).join('')}</ol></div>`, 'dark');
      case 'portfolio':
        return wrap(`${head}<p class="intro">${esc(s.p)}</p><ul class="tiles">${PRODUCTS.map((x) => `<li class="tile lift${x.slug === 'energy' ? ' lead' : ''}"><div class="tile-top">${productIcon(x.slug)}${stage(x)}</div><h3><a href="${href(x.slug)}">${esc(x.name)}</a></h3><p>${esc(x.short)}</p><span class="go" aria-hidden="true"><span class="w">View product</span> ${arrow}</span>${x.slug === 'energy' ? `<span class="tile-pic"><img src="${src(pictures[x.screen])}" width="1600" height="1000" alt="" loading="lazy" decoding="async"></span>` : ''}</li>`).join('')}</ul>`);
      case 'walk':
        return wrap(`${head}<p class="intro">${esc(s.p)}</p><div class="walk">${WALK.map((x, i) => `<details name="walk"${i === 0 ? ' open' : ''}><summary><span class="n" aria-hidden="true">${i + 1}</span><span class="t">${esc(x.h)}</span></summary><div class="panel">${shot(x.screen)}<div class="panel-text"><p>${esc(x.p)}</p><dl><div><dt>Responsible</dt><dd>${esc(x.who)}</dd></div><div><dt>Result</dt><dd>${esc(x.result)}</dd></div></dl></div></div></details>`).join('')}<p class="walk-none">Select a stage to see what happens and who is responsible.</p></div>`);
      case 'cap':
        return wrap(`${head}${s.p ? `<p class="intro">${esc(s.p)}</p>` : ''}<div class="caps">${s.items.map((x) => `<div class="capability reveal"><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p>${x.mail ? `<p class="cap-mail"><a class="textlink" href="${esc(mailto(x.mail[0]))}">${esc(x.mail[1])}${arrow}</a></p>` : ''}</div>`).join('')}</div>`, s.tinted ? 'tinted' : '');
      case 'catalogue':
        return `<section class="s-catalogue" aria-label="Products"><div class="wrap">${GROUPS.map((g) => { const list = PRODUCTS.filter((x) => x.group === g.id); return `<div class="cgroup"><h2 id="${g.id}">${esc(g.h)}</h2><p>${esc(g.p)}</p><ul class="cards${list.length === 2 ? ' two' : ''}">${list.map((x) => { const pic = SCREENS[x.screen]; return `<li class="card lift"><span class="pic${pic.w < pic.h ? ' phone' : ''}"><img src="${src(pictures[x.screen])}" alt="" width="${pic.w}" height="${pic.h}" loading="lazy" decoding="async"></span><div class="txt"><p class="tags">${stage(x)}${demoUrl ? opens(x) : ''}</p><h3>${productIcon(x.slug)}<a href="${href(x.slug)}">${esc(x.name)}</a></h3><p>${esc(x.p)}</p><p class="who">${esc(x.who)}</p><span class="go" aria-hidden="true">View product ${arrow}</span></div></li>`; }).join('')}</ul></div>`; }).join('')}<p class="picnote">${esc(SCREEN_NOTE)}</p></div></section>`;
      case 'steps':
        return wrap(`${head}<ol class="steps">${s.items.map((x) => `<li class="reveal"><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></li>`).join('')}</ol>`);
      case 'values':
        return wrap(`${head}${s.p ? `<p class="intro">${esc(s.p)}</p>` : ''}<div class="values">${s.items.map((x) => `<div class="value reveal"><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></div>`).join('')}</div>`, 'dark');
      case 'segments-teaser':
        return wrap(`<div class="who-row">${head}<ul class="chips">${SEGMENTS.map((x) => `<li><a href="${href('solutions', `#${x.id}`)}">${esc(x.h)}</a></li>`).join('')}</ul></div>`, 'slim');
      case 'segments':
        return `<section class="s-segments" aria-label="Sectors"><div class="wrap"><div class="segments">${SEGMENTS.map((x) => `<article class="segment" id="${x.id}" aria-labelledby="h-${x.id}">
<h2 id="h-${x.id}">${esc(x.h)}</h2><p class="need">${esc(x.need)}</p><ul>${x.offer.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>
<p class="uses">${x.products.map((k) => `<a href="${href(k)}">${productIcon(k)}${esc(bySlug[k].name)}</a>`).join('')}</p>${target(x.next) ? `<p class="next"><a class="textlink" href="${esc(target(x.next))}">${esc(x.next[2])}${arrow}</a></p>` : ''}</article>`).join('')}</div></div></section>`;
      case 'items':
        return wrap(`<div class="split"><div class="head">${head}</div><div>${states(s.items)}</div></div>`, 'tinted');
      case 'related':
        return wrap(`${head}<ul class="related">${s.items.map(([k, t]) => `<li class="lift">${productIcon(k)}<h3><a href="${href(k)}">${esc(bySlug[k].name)}</a></h3><p>${esc(t)}</p>${arrow}</li>`).join('')}</ul>`);
      case 'relation':
        return wrap(`${head}<div class="relation">${s.items.map((x) => `<div class="reveal"><h3>${esc(x.h)}</h3><p class="sub">${esc(x.sub)}</p><p>${esc(x.p)}</p></div>`).join('')}</div>`, 'tinted');
      case 'architecture':
        return wrap(`${head}<div class="diagram" tabindex="0" role="region" aria-label="Diagram (scrolls sideways on a small screen)">${architectureSvg()}</div><dl class="layers">${LAYERS.map(([h, x]) => `<div><dt>${esc(h)}</dt><dd>${esc(x.join(', '))}</dd></div>`).join('')}</dl>`);
      case 'partners':
        return `<section class="s-partners tinted" aria-labelledby="partnerships"><div class="wrap"><h2 id="partnerships">${esc(PARTNERS.h)}</h2><p class="intro">${esc(PARTNERS.p)}</p><ul class="contacts three">${PARTNERS.items.map((x) => `<li class="contact lift"><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p><a class="go" href="${esc(mailto(x.route))}">${esc(x.label)} ${arrow}</a></li>`).join('')}</ul></div></section>`;
      case 'contact':
        return wrap(`<h2 id="${id}" class="vh">${esc(s.h)}</h2><ul class="contacts">${s.items.map((x) => `<li class="contact lift"><span class="cicon">${icon(x.icon)}</span><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p><span class="addr" id="a-${x.route}">${esc(addressOf(x.route))}</span><a class="go" href="${esc(mailto(x.route))}" aria-describedby="a-${x.route}">${esc(x.label)} ${arrow}</a></li>`).join('')}</ul><p class="after">${esc(s.after)}</p><address><b>${esc(COMPANY.sender)}</b><br>${esc(COMPANY.name)}<br>${esc(COMPANY.place)}</address>`);
      case 'lost':
        return wrap(`${head}<ul class="related">${PRODUCTS.map((x) => `<li class="lift">${productIcon(x.slug)}<h3><a href="${href(x.slug)}">${esc(x.name)}</a></h3><p>${esc(x.kicker)}</p>${arrow}</li>`).join('')}</ul><p class="after"><a class="textlink" href="${href('index')}">Return to the home page${arrow}</a></p>`);
      case 'enquiry': {
        const e = PRODUCT_ENQUIRY[p.slug];
        return `<section class="s-cta" aria-labelledby="enquire"><div class="wrap"><div class="cta reveal"><div><h2 id="enquire">${esc(e.h)}</h2><p>${esc(e.p)}</p>${written(p.slug)}</div><div class="ctas">${button(mailto(p.slug), e.label)}${e.also ? button(mailto(e.also[0]), e.also[1], true) : ''}</div></div></div></section>`;
      }
      case 'closing': {
        const mail = s.actions.find(([k]) => k === 'mail');
        return `<section class="s-cta" aria-labelledby="${id}"><div class="wrap"><div class="cta reveal"><div>${head}<p>${esc(s.p)}</p>${mail ? written(mail[1]) : ''}</div><div class="ctas">${actions(s.actions)}</div></div>${s.signin && appLinks.length ? `<ul class="signin">${appLinks.map(([u, l]) => `<li><a href="${esc(u)}" rel="noopener">${esc(l)} sign-in</a></li>`).join('')}</ul>` : ''}</div></section>`;
      }
      case 'text':
        return wrap(`<div class="split"><div class="head">${head}</div><div class="prose">${paras(s.p)}${s.mail ? `<p><a class="textlink" href="${esc(mailto(s.mail))}">${esc(addressOf(s.mail))}</a></p>` : ''}</div></div>`);
      default: throw new Error(`unknown section: ${s.type}`);
    }
  };

  const product = bySlug[p.slug];
  const phoneHero = p.heroScreen && SCREENS[p.heroScreen].w < SCREENS[p.heroScreen].h;
  const art = p.heroArt === 'ecosystem' ? `<div class="hero-art">${ecosystemSvg(href)}</div>` : p.heroScreen ? `<div class="hero-art">${shot(p.heroScreen, 'framed')}</div>` : '';
  const crumbs = product ? `<nav aria-label="Breadcrumb"><ol class="crumbs"><li><a href="${href('products')}">Products</a></li><li><span aria-current="page">${esc(product.name)}</span></li></ol></nav>` : '';
  const heroActions = p.slug === 'index' ? `${demoUrl ? button(`${demoUrl}/`, 'Experience Tropos') : ''}${button(href('products'), 'Explore the platform', !!demoUrl)}`
    : product ? `${demoUrl ? button(`${demoUrl}/${p.slug}/`, product.demo === 'open' ? 'Open the interactive demo' : 'View the guided preview') : ''}${button(mailto(p.slug), PRODUCT_ENQUIRY[p.slug].label, !!demoUrl)}`
      : p.heroPage ? actions(p.heroPage) : p.heroMail ? button(mailto(p.heroMail[0]), p.heroMail[1]) : '';
  // The brand line of the home page: its last word stands on a line of its own.
  const heroTitle = p.slug === 'index' ? esc(p.title).replace(/ (\w+)$/, ' <span class="hl">$1</span>') : esc(p.title).replace(/\b\w+-\w+/g, (w) => `<span class="nb">${w}</span>`);
  const hero = `<div class="hero${art ? (phoneHero ? ' with-phone' : ' with-art') : ''}${p.slug === 'index' ? ' home' : ''}"><div class="wrap hero-grid"><div>
${crumbs}<p class="eyebrow rise">${product ? `${productIcon(p.slug)}${esc(product.kicker)}` : esc(p.eyebrow ?? '')}</p><h1 class="rise">${heroTitle}</h1>${p.strap ? `<p class="strap rise">${esc(p.strap)}</p>` : ''}<p class="lede rise">${esc(p.lede)}</p>${p.by ? `<p class="by rise">${esc(p.by)}</p>` : ''}${product ? `<p class="hero-stage">${stage(product)}<span>${esc(STAGE[product.stage].note)}</span></p>` : ''}${heroActions ? `<p class="ctas rise">${heroActions}</p>` : ''}${p.slug === 'index' ? `<p class="hero-more"><a href="${href('pilot')}">Discuss a pilot${arrow}</a><a href="${href('partners')}">Partners and investors${arrow}</a></p>` : ''}</div>${art}</div></div>`.replace('<p class="eyebrow rise"></p>', '');
  const body = p.sections.map(section).join('\n'); // before the views are written: the sections name their pictures

  const main = ['solutions', 'pilot', 'about', 'partners', 'contact'].map((slug) => PAGES.find((x) => x.slug === slug));
  const plist = (g) => `<ul>${PRODUCTS.filter((x) => x.group === g.id).map((x) => `<li><a class="p" href="${href(x.slug)}"${here_(x.slug)}>${productIcon(x.slug)}<b>${esc(x.name)}</b><span>${esc(x.kicker)}</span></a></li>`).join('')}</ul>`;
  const groups = GROUPS.map((g) => `<div><h2>${esc(g.h)}</h2>${plist(g)}</div>`).join('');
  const inProducts = product ? ' aria-current="true"' : here_('products');
  const navDesktop = `<nav aria-label="Main" class="desktop"><ul><li><a href="${href('products')}"${inProducts}>Products</a><button type="button" class="more-btn" popovertarget="menu-products" aria-label="Show the seven products"><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2 4.2l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></li>${main.map((n) => `<li><a${n.slug === 'contact' ? ' class="pill"' : ''} href="${href(n.slug)}"${here_(n.slug)}>${esc(n.nav)}</a></li>`).join('')}</ul></nav>`;
  const menus = `<div popover id="menu-products" class="menu"><nav aria-label="Products" class="wrap groups">${groups}<p class="all"><a href="${href('products')}">Compare all products&nbsp;${arrow}</a></p></nav></div>
<div popover id="menu-site" class="menu phone"><nav aria-label="Menu" class="groups"><div class="plain">${main.map((n) => `<a${n.slug === 'contact' ? ' class="btn"' : n.slug === 'partners' ? ' class="long"' : ''} href="${href(n.slug)}"${here_(n.slug)}>${esc(n.nav)}</a>`).join('')}</div><p class="all"><a href="${href('products')}"${here_('products')}>All products&nbsp;${arrow}</a></p>${groups}</nav></div>`;

  const title = p.seo ? (p.seo.includes('Tropos') ? p.seo : `${p.seo} · ${SITE.name}`) : `${p.title} · ${SITE.name}`;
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
<a class="brand" href="${href('index')}" aria-label="Tropos Systems, home">${LOGO}<span>TROPOS <b>SYSTEMS</b></span></a>
${navDesktop}
<button type="button" class="menu-btn" popovertarget="menu-site"><svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true" focusable="false"><path d="M1 1.5h14M1 6h14M1 10.5h14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>Menu</button>
</div></header>
${menus}
<main id="main" tabindex="-1">
${hero}
${body}
</main>
<footer class="site"><div class="wrap">
<div class="cols">
<div class="about"><a class="brand" href="${href('index')}" aria-label="Tropos Systems, home">${LOGO}<span>TROPOS <b>SYSTEMS</b></span></a><p>${esc(SITE.tagline)}</p><p><a class="mail" href="${esc(mailto('general'))}">${esc(addressOf('general'))}</a><br>${esc(COMPANY.place)}</p></div>
<div><h2>Products</h2><ul>${PRODUCTS.map((x) => `<li><a href="${href(x.slug)}"${here_(x.slug)}>${esc(x.name)}</a></li>`).join('')}</ul></div>
<div><h2>Solutions</h2><ul>${SEGMENTS.map((x) => `<li><a href="${href('solutions', `#${x.id}`)}">${esc(x.h)}</a></li>`).join('')}</ul></div>
<div><h2>Company</h2><ul><li><a href="${href('about')}"${here_('about')}>About REAP and Tropos</a></li>${demoUrl ? `<li><a href="${esc(demoUrl)}/">Demonstration</a></li>` : ''}<li><a href="${href('privacy')}"${here_('privacy')}>Privacy</a></li></ul>
<h2>Contact</h2><ul><li><a href="${href('contact')}"${here_('contact')}>All contacts</a></li><li><a href="${esc(mailto('commercial'))}">Product enquiries</a></li><li><a href="${esc(mailto('general'))}">General information</a></li><li><a href="${href('pilot')}"${here_('pilot')}>Pilot programme</a></li><li><a href="${href('partners')}"${here_('partners')}>Partners and investors</a></li></ul></div>
</div>
<p class="fine">${esc(SITE.operator)} ${esc(SITE.nameNote)} This website uses no cookies or tracking.</p>
</div></footer>
${[...views.values()].join('\n')}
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
const waits = [/not been reviewed by a lawyer/.test(JSON.stringify(PAGES.find((p) => p.slug === 'privacy'))) && 'privacy statement not reviewed by counsel (OA-15)', !appLinks.length && 'no sign-in links', !demoUrl && 'no link to the demonstration (SITE_DEMO_URL)'].filter(Boolean);
console.log(`website: ${PAGES.length} pages → ${path.relative(process.cwd(), out) || out} (${publish ? `PUBLICATION build for ${siteUrl}` : 'not for publication: noindex, robots disallow'})`);
if (publish) console.log(`  before it goes online: ${waits.join('; ')}`);
