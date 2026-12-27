// The pages of the public Experience Centre (docs/115): static, without scripts, in the design of the corporate website (its styles, icons, pictures,
// cards and enquiry links are used, not copied). build.mjs writes them beside the Energy demonstration.
import { PRODUCTS, SCREENS, SITE, STAGE, WORK } from '../../apps/website/src/content.mjs';
import { COMPANY, PRODUCT_ENQUIRY, addressOf, mailto } from '../../apps/website/src/contact.mjs';
import { LOGO, productIcon } from '../../apps/website/src/art.mjs';
import { esc, figures } from '../../apps/website/src/figure.mjs';
import { DISCLOSURE, JOURNEYS, PREVIEWS, PREVIEW_DISCLOSURE } from './previews.mjs';

export const EXTRA_CSS = `
.disclosure{background:#F7F3DC;color:#14151A;border-bottom:1px solid #D9D2A3;font-size:.9375rem;line-height:1.45}.disclosure p{margin:0;padding:10px 0;font-weight:600}
.cards.seven{grid-template-columns:repeat(4,minmax(0,1fr))}.cards.seven .card:first-child{grid-column:span 2}.cards.seven .card:first-child .pic{aspect-ratio:auto;flex:1 1 150px;min-height:150px}@media (max-width:1040px){.cards.seven{grid-template-columns:repeat(2,minmax(0,1fr))}.cards.seven .card:first-child .pic{aspect-ratio:16/8}}@media (max-width:620px){.cards.seven{grid-template-columns:1fr}.cards.seven .card:first-child{grid-column:auto}}
header.site .bar{padding-block:8px}header.site .brand{white-space:normal;min-width:0}.top{display:flex;flex-wrap:wrap;gap:0 24px;list-style:none;margin:0;padding:0}.top a{color:var(--onDark);font-weight:500;font-size:.9375rem;min-height:44px;display:inline-flex;align-items:center;gap:7px;text-decoration:none}.top a:hover{text-decoration:underline;text-decoration-color:var(--lime)}
.journeys.two{grid-template-columns:repeat(2,minmax(0,1fr))!important}@media (max-width:900px){.journeys.two{grid-template-columns:1fr!important}}
.journeys{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}@media (max-width:900px){.journeys{grid-template-columns:1fr}}
.journey{border-radius:18px;padding:26px;display:flex;flex-direction:column}.journey .len{display:flex;align-items:center;gap:12px;font-size:.875rem;color:var(--muted);margin:0 0 18px}.journey .dots{display:flex;gap:5px}.journey .dots i{width:16px;height:5px;border-radius:3px;background:var(--line2);transition:background var(--base) var(--ease)}
.journey h3{font-size:1.3125rem}.journey p{color:var(--text2);margin:0 0 18px}.journey .go{margin-top:auto}
@media (hover:hover) and (pointer:fine){.journey:hover .dots i{background:var(--accent)}}
@media (prefers-reduced-motion:no-preference){.journey .dots i:nth-child(2){transition-delay:50ms}.journey .dots i:nth-child(3){transition-delay:100ms}.journey .dots i:nth-child(4){transition-delay:150ms}.journey .dots i:nth-child(5){transition-delay:200ms}.journey .dots i:nth-child(6){transition-delay:250ms}}
.pstep{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:24px 60px;align-items:center;padding:44px 0;border-top:1px solid var(--line2)}.pstep:first-of-type{border-top:0;padding-top:0}.pstep.plain{grid-template-columns:1fr}.pstep p{color:var(--text2);max-width:58ch;margin:0}.pstep small{color:var(--accent);font-weight:600;font-size:.9375rem}.pstep h2{font-size:clamp(1.375rem,2.4vw,1.75rem);margin:4px 0 10px}
@media (max-width:900px){.pstep{grid-template-columns:1fr}}
.stepnav{list-style:none;margin:26px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:8px}.stepnav a{display:inline-flex;align-items:center;gap:9px;min-height:40px;padding:0 16px 0 8px;border-radius:999px;border:1px solid rgba(246,245,242,.3);color:var(--onDark);font-size:.9375rem;font-weight:500;text-decoration:none;transition:border-color var(--base) var(--ease),background var(--base) var(--ease)}.stepnav a:hover{border-color:var(--lime);background:rgba(255,255,255,.06)}.stepnav b{width:24px;height:24px;border-radius:50%;background:rgba(227,229,44,.16);color:var(--lime);display:grid;place-items:center;font-size:.8125rem}
.pager{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}@media (max-width:620px){.pager{grid-template-columns:1fr}}.pager li{border-radius:14px;padding:18px 22px}.pager small{color:var(--muted);font-size:.875rem;display:block}.pager h3{margin:2px 0 0}.pager li:last-child{text-align:right}@media (max-width:620px){.pager li:last-child{text-align:left}}
.why{border-left:2px solid var(--lime);padding-left:16px;color:var(--onDarkMuted);max-width:60ch;margin:22px 0 0;font-size:.9688rem}`;

const arrow = '<span class="arrow" aria-hidden="true">→</span>';

export function pages({ files, pictures, site, url, commit }) {
  const by = Object.fromEntries(PRODUCTS.map((x) => [x.slug, x])), name = (k) => by[k].name;
  const button = (to, label, ghost) => `<a class="btn${ghost ? ' ghost' : ''}" href="${esc(to)}">${esc(label)} ${arrow}</a>`;
  const ask = (h, p, route, actions) => `<section class="s-cta" aria-labelledby="enquire"><div class="wrap"><div class="cta"><div><h2 id="enquire">${esc(h)}</h2><p>${esc(p)}</p><p class="addr-line">Email REAP: <span class="addr">${esc(addressOf(route))}</span></p></div><div class="ctas">${actions}</div></div></div></section>`;
  const shell = (slug, title, summary, body) => {
    const root = slug === '404' ? '/' : slug ? '../' : './', src = (f) => root + f, { shot, views } = figures((k) => src(pictures[k])), content = body(root, shot, src);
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
<header class="site"><div class="wrap bar"><a class="brand" href="${root}" aria-label="Tropos Experience Centre, home">${LOGO}<span>TROPOS <b>EXPERIENCE CENTRE</b></span></a><nav aria-label="Tropos Systems"><ul class="top"><li><a href="${esc(site)}/">Corporate website</a></li><li><a href="${esc(site)}/contact/">Contact</a></li></ul></nav></div></header>
<div class="disclosure"><div class="wrap"><p>${esc(PREVIEWS[slug] ? PREVIEW_DISCLOSURE : DISCLOSURE)}</p></div></div>
<main id="main" tabindex="-1">
${content}
</main>
<footer class="site"><div class="wrap">
<div class="cols">
<div><a class="brand" href="${root}" aria-label="Tropos Experience Centre, home">${LOGO}<span>TROPOS <b>SYSTEMS</b></span></a><p>${esc(SITE.tagline)}</p><p><a class="mail" href="${esc(mailto('general'))}">${esc(addressOf('general'))}</a><br>${esc(COMPANY.place)}</p></div>
<div><h2>Experience Centre</h2><ul><li><a href="${root}energy/">Tropos Energy, interactive</a></li>${Object.keys(PREVIEWS).map((k) => `<li><a href="${root}${k}/">${esc(name(k))}, preview</a></li>`).join('')}</ul></div>
<div><h2>Corporate website</h2><ul><li><a href="${esc(site)}/products/">Products</a></li><li><a href="${esc(site)}/solutions/">Solutions</a></li><li><a href="${esc(site)}/about/">About REAP and Tropos</a></li><li><a href="${esc(site)}/pilot/">Pilot programme</a></li><li><a href="${esc(site)}/partners/">Partners and investors</a></li><li><a href="${esc(site)}/privacy/">Privacy</a></li></ul></div>
<div><h2>Contact REAP</h2><ul><li><a href="${esc(mailto('demonstration'))}">Request a demonstration</a></li><li><a href="${esc(mailto('commercial'))}">Discuss your requirements</a></li><li><a href="${esc(mailto('pilot'))}">Pilot programme</a></li><li><a href="${esc(site)}/partners/#information">Request further information</a></li></ul></div>
</div>
<p class="fine">${esc(SITE.operator)} ${esc(SITE.nameNote)} No account, cookies or tracking. Version ${esc(commit)}.</p>
</div></footer>
${[...views.values()].join('\n')}
</body>
</html>
`;
  };
  const card = (x, src) => { const s = SCREENS[x.screen], open = x.demo === 'open'; return `<li class="card lift"><span class="pic${s.w < s.h ? ' phone' : ''}"><img src="${src(pictures[x.screen])}" width="${s.w}" height="${s.h}" alt="" loading="lazy" decoding="async"></span><div class="txt"><p class="tags"><span class="tag ${open ? 'g-pilot' : 'g-demo'}">${open ? 'Interactive demo' : 'Guided preview'}</span></p><h3>${productIcon(x.slug)}<a href="./${x.slug}/">${esc(x.name)}</a></h3><p>${esc(x.short)}</p><span class="go" aria-hidden="true">${open ? 'Open the demo' : 'View the preview'} ${arrow}</span></div></li>`; };

  const out = { 'index.html': shell('', 'Experience Tropos: solar, EV charging and energy reporting', 'Explore Tropos Energy with fictional solar facilities, and view guided previews of six further products for field service, EV charging and energy reporting.', (root, shot, src) => `
<div class="hero with-art"><div class="wrap hero-grid"><div><p class="eyebrow">Experience Centre</p><h1>Experience Tropos</h1>
<p class="lede">Follow a solar fault from the first lost output to the approved report, in the application itself. Charging, fleets and national reporting are shown as guided previews. Every organisation and figure is fictional.</p>
<p class="ctas">${button('./energy/', 'Open Tropos Energy')}${button('#products', 'View all products', true)}</p></div>
<div class="hero-art">${shot('energyPortfolio', 'framed')}</div></div></div>
<section aria-labelledby="journeys"><div class="wrap"><h2 id="journeys">Three guided journeys in Tropos Energy</h2><p class="intro">Each journey opens the relevant pages of the application and explains what they show. You can leave it at any point and continue on your own.</p>
<ol class="journeys">${JOURNEYS.map(([k, h, p, n]) => `<li class="journey lift"><p class="len"><span class="dots" aria-hidden="true">${'<i></i>'.repeat(n)}</span>${n} steps</p><h3><a href="./energy/?journey=${k}">${esc(h)}</a></h3><p>${esc(p)}</p><span class="go" aria-hidden="true">Start the journey ${arrow}</span></li>`).join('')}</ol></div></section>
<section class="tinted" aria-labelledby="situations"><div class="wrap"><h2 id="situations">Beyond solar: two more situations</h2><p class="intro">These open at the relevant step of a guided preview, which explains the application with images from it.</p>
<ul class="journeys two">${WORK.filter((x) => !x.demo[0].startsWith('energy/')).map((x) => `<li class="journey lift"><p class="len">${esc(x.tag)}</p><h3><a href="./${x.demo[0]}">${esc(x.h)}</a></h3><p>${esc(x.p)}</p><span class="go" aria-hidden="true">${esc(x.demo[1])} ${arrow}</span></li>`).join('')}</ul></div></section>
<section aria-labelledby="products"><div class="wrap"><h2 id="products">Explore the products</h2><p class="intro">Tropos Energy can be used here. The guided previews explain the other products with images from their applications.</p>
<ul class="cards seven">${PRODUCTS.map((x) => card(x, src)).join('')}</ul></div></section>
<section class="tinted" aria-labelledby="about"><div class="wrap"><div class="split"><div class="head"><h2 id="about">About this demonstration</h2></div><div class="prose">
<p>The Energy demonstration is the actual application, with results that Tropos calculated from simulated readings for fictional facilities. It is not connected to equipment, a payment provider or an external AI service.</p>
<p>Nothing you select or type is sent or stored by REAP. Records cannot be changed, and the application says so if you try. Tropos has not yet been used by customers.</p></div></div></div></section>
${ask('Would you like a closer look?', 'REAP can present Tropos in more detail and discuss how it might apply to your organisation.', 'demonstration', button(mailto('demonstration'), 'Request a demonstration') + button(mailto('pilot'), 'Express interest in a pilot', true))}`) };
  const order = PRODUCTS.map((x) => x.slug);
  for (const [k, v] of Object.entries(PREVIEWS)) out[`${k}/index.html`] = shell(k, `${name(k)}: guided preview`, `${by[k].p} Guided preview with sample data.`, (root, shot) => {
    const i = order.indexOf(k), prev = order[i - 1], next = order[i + 1], e = PRODUCT_ENQUIRY[k], step = (x, label) => `<li class="lift"><small>${label}</small><h3><a href="${root}${x}/">${esc(name(x))}</a></h3></li>`;
    return `
<div class="hero"><div class="wrap"><nav aria-label="Breadcrumb"><ol class="crumbs"><li><a href="${root}">Experience Centre</a></li><li><span aria-current="page">${esc(name(k))}</span></li></ol></nav>
<p class="eyebrow">${productIcon(k)}Guided preview</p><h1>${esc(name(k))}</h1><p class="lede">${esc(v.lede)}</p><p class="hero-stage"><span class="tag g-${by[k].stage}">${esc(STAGE[by[k].stage].label)}</span><span>${esc(v.why)}</span></p>
<ol class="stepnav" aria-label="Steps of this preview">${v.steps.map((s, n) => `<li><a href="#step-${n + 1}"><b aria-hidden="true">${n + 1}</b>${esc(s.h)}</a></li>`).join('')}</ol></div></div>
<section><div class="wrap">${v.steps.map((s, n) => `<article class="pstep${s.screen ? '' : ' plain'}" id="step-${n + 1}"><div><small>Step ${n + 1} of ${v.steps.length}</small><h2>${esc(s.h)}</h2><p>${esc(s.p)}</p></div>${s.screen ? shot(s.screen) : ''}</article>`).join('\n')}
<p class="after">${v.try ? `<a class="textlink" href="${v.try[0]}">${esc(v.try[1])}${arrow}</a><br>` : ''}<a class="textlink" href="${esc(site)}/${k}/">Read about ${esc(name(k))} on the corporate website${arrow}</a></p></div></section>
<section class="tinted" aria-label="Other products"><div class="wrap"><ul class="pager">${prev ? step(prev, prev === 'energy' ? 'Interactive demo' : 'Previous product') : ''}${next ? step(next, 'Next product') : step('energy', 'Interactive demo')}</ul></div></section>
${ask(e.h, e.p, k, button(mailto(k), e.label) + (e.also ? button(mailto(e.also[0]), e.also[1], true) : button(root, 'Return to the Experience Centre', true)))}`; });
  out['404.html'] = shell('404', 'Page not found', 'The address may have been mistyped.', (root) => `
<div class="hero"><div class="wrap"><h1>Page not found</h1><p class="lede">The address may have been mistyped, or the page may have moved.</p><p class="ctas">${button(root, 'Go to the Experience Centre')}</p></div></div>`);
  return out;
}
