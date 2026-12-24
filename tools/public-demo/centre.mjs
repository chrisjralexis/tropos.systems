// The pages of the public Experience Centre (docs/115): static, without scripts, in the design of the corporate website (its styles, icons and
// pictures are used, not copied). build.mjs writes them beside the Energy demonstration.
import { PRODUCTS, SCREENS, SCREEN_NOTE, SITE } from '../../apps/website/src/content.mjs';
import { LOGO, productIcon } from '../../apps/website/src/art.mjs';
import { DISCLOSURE, JOURNEYS, PREVIEWS, PREVIEW_DISCLOSURE } from './previews.mjs';

export const EXTRA_CSS = `
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.disclosure{background:#F7F3DC;color:#14151A;border-bottom:1px solid #D9D2A3;font-size:.9375rem;line-height:1.45}.disclosure p{margin:0;padding:10px 0;font-weight:600}
.badge{display:inline-block;font-size:.8125rem;font-weight:500;line-height:1.4;border-radius:999px;padding:4px 12px;margin:0 0 12px;align-self:flex-start}.b-try{background:var(--okBg);color:var(--ok)}.b-see{background:var(--infoBg);color:var(--info)}
.pstep{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:24px 60px;align-items:center;padding:36px 0;border-top:1px solid var(--line2)}.pstep.plain{grid-template-columns:1fr}.pstep p{color:var(--text2);max-width:58ch;margin:0}.pstep small{color:var(--accent);font-weight:600;font-size:.9375rem}.pstep h2{font-size:1.5rem;margin:4px 0 10px}
header.site .bar{padding-block:8px}
.top{color:var(--onDark);font-weight:600;font-size:.9375rem;min-height:44px;display:inline-flex;align-items:center}
@media (max-width:900px){.pstep{grid-template-columns:1fr}}`;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const arrow = '<span class="arrow" aria-hidden="true">→</span>';

export function pages({ files, pictures, site, url, commit }) {
  const shell = (slug, title, summary, body) => {
    const root = slug === '404' ? '/' : slug ? '../' : './', src = (f) => root + f;
    return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(summary)}">
${url && slug !== '404' ? `<link rel="canonical" href="${esc(`${url}/${slug ? `${slug}/` : ''}`)}">` : '<meta name="robots" content="noindex, nofollow">'}
<meta name="theme-color" content="#0B2627">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; script-src 'none'; form-action 'none'; base-uri 'none'">
<meta name="referrer" content="no-referrer">
<link rel="icon" href="${src('favicon.svg')}" type="image/svg+xml">
<link rel="stylesheet" href="${src(files.css)}">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site"><div class="wrap bar"><a class="brand" href="${root}" aria-label="Tropos Experience Centre, start page">${LOGO}<span>TROPOS <b>EXPERIENCE CENTRE</b></span></a><a class="top" href="${esc(site)}/">tropos.systems</a></div></header>
<div class="disclosure"><div class="wrap"><p>${esc(PREVIEWS[slug] ? PREVIEW_DISCLOSURE : DISCLOSURE)}</p></div></div>
<main id="main" tabindex="-1">
${body(root, src)}
</main>
<footer class="site"><div class="wrap">
<div class="cols">
<div><a class="brand" href="${root}" aria-label="Tropos Experience Centre, start page">${LOGO}<span>TROPOS <b>SYSTEMS</b></span></a><p>${esc(SITE.tagline)}</p></div>
<div><h2>See</h2><ul><li><a href="${root}energy/">Tropos Energy, interactive</a></li>${Object.keys(PREVIEWS).map((k) => `<li><a href="${root}${k}/">${esc(name(k))}, preview</a></li>`).join('')}</ul></div>
<div><h2>Read</h2><ul><li><a href="${esc(site)}/products/">Products</a></li><li><a href="${esc(site)}/solutions/">Solutions by sector</a></li><li><a href="${esc(site)}/pilot/">Pilot programme</a></li><li><a href="${esc(site)}/about/">About Tropos and REAP</a></li></ul></div>
</div>
<p class="fine">${esc(SITE.operator)} ${esc(SITE.nameNote)} No cookies, no tracking, no account. Everything shown is invented or simulated. Version ${esc(commit)}.</p>
</div></footer>
</body>
</html>
`;
  };
  const by = Object.fromEntries(PRODUCTS.map((x) => [x.slug, x])), name = (k) => by[k].name;
  const shot = (k, src, first) => { const s = SCREENS[k]; return `<figure class="shot${s.w < s.h ? ' phone' : ''}"><img src="${src(pictures[k])}" width="${s.w}" height="${s.h}" alt="${esc(s.alt)}"${first ? '' : ' loading="lazy"'} decoding="async"><figcaption><b>${esc(s.caption)}</b>${esc(SCREEN_NOTE)}</figcaption></figure>`; };
  const card = (x, src) => { const s = SCREENS[x.screen], open = x.slug === 'energy'; return `<a class="card" href="./${x.slug}/"><span class="pic${s.w < s.h ? ' phone' : ''}"><img src="${src(pictures[x.screen])}" width="${s.w}" height="${s.h}" alt="" loading="lazy" decoding="async"></span><span class="txt"><span class="badge ${open ? 'b-try' : 'b-see'}">${open ? 'Interactive' : 'Guided preview'}</span><h3>${productIcon(x.slug)}${esc(x.name)}</h3><p>${esc(x.p)}</p><span class="go">${open ? 'Open the demonstration' : 'See the preview'} ${arrow}</span></span></a>`; };

  const out = { 'index.html': shell('', 'Tropos Experience Centre', 'Try Tropos Energy with invented facilities, and see the other six products in pictures. No account, no installation.', (root, src) => `
<div class="hero with-art"><div class="wrap hero-grid"><div><p class="eyebrow">Experience Centre</p><h1>See Tropos at work</h1>
<p class="lede">Open Tropos Energy in the browser and follow a fault from the alarm to the repair and the report. The facilities, people and figures are invented. No account and no installation.</p>
<div class="ctas"><a class="btn" href="./energy/">Open the Energy demonstration ${arrow}</a><a class="btn ghost" href="#products">All seven products</a></div></div>
<div class="hero-art">${shot('energyPortfolio', src, true)}</div></div></div>
<section aria-labelledby="journeys"><div class="wrap"><h2 id="journeys">Three guided journeys in Tropos Energy</h2><p class="intro">Each takes a few minutes. The guide opens the pages of the application and says what to look at.</p>
<ol class="steps">${JOURNEYS.map(([k, h, p]) => `<li><h3>${esc(h)}</h3><p>${esc(p)}</p><p class="after"><a class="textlink" href="./energy/?journey=${k}">Start ${arrow}<span class="vh"> ${esc(h)}</span></a></p></li>`).join('')}</ol></div></section>
<section class="tinted" aria-labelledby="products"><div class="wrap"><h2 id="products">All seven products</h2><p class="intro">Tropos Energy can be used here. The other six are shown in pictures of the demonstration, with what they do and what they do not do yet.</p>
<div class="cards">${PRODUCTS.map((x) => card(x, src)).join('')}</div>
<div class="corebar"><b>Tropos Core</b><span>Is behind all of them and has no page of its own: identity and roles, separate organisations, the origin of every figure, and the record of who did what. The answers in the Energy demonstration were calculated by it.</span></div></div></section>
<section aria-labelledby="limits"><div class="wrap"><div class="split"><div class="head"><h2 id="limits">What this demonstration is not</h2></div><div class="prose">
<p>It is not connected to equipment, to a payment provider or to an external AI service, and no customer uses Tropos yet. The performance figures come from a simulator. They say nothing about a real facility.</p>
<p>Nothing you do here is stored or sent. Changes are not possible, and the application says so when you try one.</p>
<p><a class="textlink" href="${esc(site)}/pilot/">How a pilot would work ${arrow}</a></p></div></div></div></section>`) };
  for (const [k, v] of Object.entries(PREVIEWS)) out[`${k}/index.html`] = shell(k, `${name(k)}: guided preview`, by[k].p, (root, src) => `
<div class="hero"><div class="wrap"><nav aria-label="Breadcrumb"><ol class="crumbs"><li><a href="${root}">Experience Centre</a></li><li><span aria-current="page">${esc(name(k))}</span></li></ol></nav>
<p class="eyebrow">${productIcon(k)}Guided preview, not interactive</p><h1>${esc(name(k))}</h1><p class="lede">${esc(v.lede)}</p></div></div>
<section><div class="wrap">${v.steps.map((s, i) => `<article class="pstep${s.screen ? '' : ' plain'}"><div><small>${i + 1} of ${v.steps.length}</small><h2>${esc(s.h)}</h2><p>${esc(s.p)}</p></div>${s.screen ? shot(s.screen, src, i === 0) : ''}</article>`).join('\n')}
<p class="after">${v.try ? `<a class="textlink" href="${v.try[0]}">${esc(v.try[1])} ${arrow}</a><br>` : ''}<a class="textlink" href="${esc(site)}/${k}/">${esc(name(k))}: what is built, tested and planned ${arrow}</a></p></div></section>`);
  out['404.html'] = shell('404', 'This page does not exist', 'The address may be mistyped.', (root) => `
<div class="hero"><div class="wrap"><h1>This page does not exist</h1><p class="lede">The address may be mistyped, or the page may have moved.</p><div class="ctas"><a class="btn" href="${root}">To the Experience Centre</a></div></div></div>`);
  return out;
}
