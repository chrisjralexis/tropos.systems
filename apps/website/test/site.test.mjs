// C.9.0.14, C.10.6: the corporate website stays honest, private until approved, independent of the products, and complete.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADDRESS, ROUTES, mailto } from '../src/contact.mjs';
import { GROUPS, PAGES, PRODUCTS, SCREENS, SEGMENTS, STAGE, WORK } from '../src/content.mjs';
import { ECO, RELATIONS } from '../src/art.mjs';
import { CACHE, NOINDEX, SECURITY, cacheRules, sameCache } from '../deploy/headers.mjs';
import { createSiteServer } from '../scripts/serve.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const DOMAIN = 'https://tropos.systems';
const build = (env) => execFileSync(process.execPath, ['build.mjs'], { cwd: root, env: { ...process.env, SITE_PUBLISH: '', SITE_URL: '', SITE_APP_URLS: '', ...env }, stdio: 'pipe', encoding: 'utf8' });
/** Both builds are made once and kept apart; dist/ is left as the preview, for anyone looking at it. */
const kept = mkdtempSync(path.join(tmpdir(), 'tropos-site-'));
const said = build({ SITE_PUBLISH: 'yes', SITE_URL: DOMAIN });
cpSync(dist, path.join(kept, 'pub'), { recursive: true });
build({});
const pub = path.join(kept, 'pub');
after(() => rmSync(kept, { recursive: true, force: true }));

const walk = (d, at = '') => readdirSync(path.join(d, at), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d, path.posix.join(at, e.name)) : [path.posix.join(at, e.name)]));
const pages = (d) => walk(d).filter((f) => f.endsWith('.html')).map((f) => [f, readFileSync(path.join(d, f), 'utf8')]);
const fileOf = (p) => (p.slug === 'index' ? 'index.html' : p.slug === '404' ? '404.html' : `${p.slug}/index.html`);
const page = (d, slug) => readFileSync(path.join(d, fileOf({ slug })), 'utf8');
const words = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/\s+/g, ' ');

test('every page is built, and every internal link, picture and section it names exists, in both builds', () => {
  for (const d of [dist, pub]) {
    for (const p of PAGES) assert.ok(existsSync(path.join(d, fileOf(p))), p.slug);
    for (const [f, s] of pages(d)) for (const m of s.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^(https?:|mailto:|tel:|data:)/.test(m[1])) continue;
      const [to, hash] = m[1].split('#');
      const target = path.posix.normalize(to.startsWith('/') ? to.slice(1) || '.' : path.posix.join(path.posix.dirname(f), to || path.posix.basename(f)));
      const full = path.join(d, target), hit = existsSync(full) && statSync(full).isDirectory() ? path.join(full, 'index.html') : full;
      assert.ok(existsSync(hit), `${f} → ${m[1]}`);
      if (hash) assert.match(readFileSync(hit, 'utf8'), new RegExp(`id="${hash}"`), `${f} → ${m[1]}`);
    }
  }
});

test('seven products, each on the portfolio page, in the menus, with a page and a picture; the start page leads to the portfolio', () => {
  assert.deepEqual(PRODUCTS.map((x) => x.slug).sort(), ['driver', 'edge', 'energy', 'field', 'intelligence', 'operations', 'transition']);
  for (const x of PRODUCTS) {
    assert.ok(GROUPS.some((g) => g.id === x.group), x.slug);
    for (const s of [page(dist, 'products'), page(dist, 'index'), page(dist, 'privacy')]) assert.match(s, new RegExp(`href="[./]*${x.slug}/"`), x.slug);
    assert.match(page(dist, x.slug), /<figure class="shot[^"]*"><button type="button" class="zoom"[^>]*><img src="\.\.\/assets\//, x.slug);
    assert.match(page(dist, x.slug), new RegExp(`<h1[^>]*>${x.name}</h1>`));
  }
  assert.match(page(dist, 'index'), /<a class="btn" href="\.\/products\/">Explore the platform/);
  assert.match(words(page(dist, 'products')), /The common foundation of all seven products\. It is not offered separately/);
});

test('the preview is not indexed: meta tag, header, robots.txt; no sitemap, no canonical link', () => {
  for (const [f, s] of pages(dist)) { assert.match(s, /<meta name="robots" content="noindex, nofollow">/, f); assert.doesNotMatch(s, /rel="canonical"|og:url/, f); }
  assert.equal(readFileSync(path.join(dist, 'robots.txt'), 'utf8'), 'User-agent: *\nDisallow: /\n');
  assert.match(readFileSync(path.join(dist, '_headers'), 'utf8'), /X-Robots-Tag: noindex, nofollow/);
  assert.ok(!existsSync(path.join(dist, 'sitemap.xml')));
});

test('the publication build is indexable at one address: canonical links, sitemap, robots.txt, social picture; the 404 page is not', () => {
  assert.throws(() => build({ SITE_PUBLISH: 'yes' }));
  build({});
  const map = readFileSync(path.join(pub, 'sitemap.xml'), 'utf8');
  const listed = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(listed.sort(), PAGES.filter((p) => !p.hidden).map((p) => `${DOMAIN}/${p.slug === 'index' ? '' : `${p.slug}/`}`).sort());
  assert.equal(readFileSync(path.join(pub, 'robots.txt'), 'utf8'), `User-agent: *\nAllow: /\nSitemap: ${DOMAIN}/sitemap.xml\n`);
  assert.doesNotMatch(readFileSync(path.join(pub, '_headers'), 'utf8'), /X-Robots-Tag/);
  for (const p of PAGES) {
    const s = page(pub, p.slug);
    if (p.hidden) { assert.match(s, /noindex/); assert.doesNotMatch(s, /rel="canonical"/); continue; }
    assert.doesNotMatch(s, /name="robots"/, p.slug);
    assert.equal(/<link rel="canonical" href="([^"]+)">/.exec(s)?.[1], `${DOMAIN}/${p.slug === 'index' ? '' : `${p.slug}/`}`);
    const image = /property="og:image" content="([^"]+)"/.exec(s)?.[1] ?? '';
    assert.ok(image.startsWith(`${DOMAIN}/assets/`) && existsSync(path.join(pub, image.slice(DOMAIN.length + 1))), image);
  }
  assert.match(said, /before it goes online: .*not reviewed by counsel/, 'the build says what is still open');
});

test('titles and descriptions: each page has its own, none too long for a result list', () => {
  const seen = new Set();
  for (const p of PAGES) {
    const s = page(dist, p.slug), title = words(/<title>([^<]*)<\/title>/.exec(s)[1]), about = words(/name="description" content="([^"]*)"/.exec(s)[1]);
    assert.ok(title.length <= 75, `${title} (${title.length})`); assert.ok(p.hidden || (about.length >= 60 && about.length <= 165), // longer ones are cut in a result list (C.10.7)
      `${p.slug}: ${about.length}`);
    assert.ok(!seen.has(title) && !seen.has(about), p.slug); seen.add(title); seen.add(about);
  }
});

test('independent and private: no scripts, forms, cookies, inline styles, third-party requests or product APIs', () => {
  for (const d of [dist, pub]) for (const [f, s] of pages(d)) {
    assert.doesNotMatch(s, /<script|<form|<iframe|<input|document\.cookie|\son\w+="/i, f);
    assert.doesNotMatch(s, /\sstyle="/, `${f}: the style policy allows no inline style`);
    assert.doesNotMatch(s.replace(/<(meta|link rel="canonical")[^>]*>/g, ''), /(src|href)="https?:\/\//i, `${f}: no third-party requests (sign-in links appear only when configured)`);
    assert.doesNotMatch(s, /\/v1\/|localhost|127\.0\.0\.1/, f);
    assert.match(s, /style-src 'self';.*script-src 'none'; form-action 'none'/, f);
  }
  const css = readFileSync(path.join(dist, 'assets', readdirSync(path.join(dist, 'assets')).find((f) => f.endsWith('.css'))), 'utf8');
  assert.doesNotMatch(css, /url\((?!archivo-)|@import|https?:/, 'the stylesheet asks for nothing but its own fonts');
  assert.match(readFileSync(path.join(dist, 'assets', 'ARCHIVO-OFL-LICENSE.txt'), 'utf8'), /SIL Open Font License/);
});

test('no invented claims: no testimonials, customers, partners, prices, certification or hardware of our own', () => {
  const banned = /testimonial|trusted by|our customers|our clients include|partnered with|in partnership with|endorse|certified|ISO \d|award|\$\s?\d|EC\$\s?\d|XCD\s?\d|per month|guarantee|100% uptime|AI-powered savings|autonomous|our gateway|our hardware|we manufacture|\+1[ -(]*473/i;
  for (const [f, s] of pages(pub)) assert.doesNotMatch(words(s).replace('An expression of interest does not guarantee selection', ''), banned, f);
  assert.match(words(page(dist, 'edge')), /Tropos does not make or sell gateway hardware/);
  assert.match(words(page(dist, 'transition')), /All country figures in the demonstration are fictional.*No institution has adopted the platform or supplied data to it/);
  assert.match(words(page(dist, 'intelligence')), /External AI services, which are disabled/);
});

// C.11A: an audit found sentences that were true of a part and said of the whole. The words are kept here so that they do not come back.
test('no absolute statement that the software cannot keep: security, loss, gaps, provenance, chargers, competitors', () => {
  const absolute = /secure platform|on every figure|for every figure|nothing is lost|do not make gaps|never leaves it|does not switch[^.]*chargers|large(?: off-the-shelf)? platforms|fully secure|unbreakable|always available|every application (?:has|shows) (?:a|its) privacy notice|save[sd]? (?:you|money|costs)|\d+ ?% (?:less|more|savings)/i;
  for (const [f, s] of pages(pub)) assert.doesNotMatch(words(s), absolute, f);
  const home = words(page(dist, 'index')), edge = words(page(dist, 'edge')), field = words(page(dist, 'field')), privacy = words(page(dist, 'privacy'));
  assert.match(home, /REAP Solar Asset Performance Service.*has not yet been delivered to a customer.*requires investigation on site/);
  assert.match(words(page(dist, 'about')), /not yet been used by customers or examined by an independent security company/); assert.match(edge, /Nothing can be read during this period/); assert.match(edge, /Compatibility with physical equipment has not yet been demonstrated/);
  assert.match(field, /exists only on that phone.*unsent work is lost with it/); assert.match(privacy, /hosted for REAP by Netlify, a company in the United States/);
  assert.match(words(page(dist, 'operations')), /no real payment has been processed/); assert.match(words(page(dist, 'driver')), /not available for download/); assert.match(words(page(dist, 'pilot')), /The pilot has not yet started/);
});

// C.11F: what the editorial guide (docs/handbook/17-editorial-guide.md) retired, and the marketing language it rules out.
test('the retired phrases and generic marketing language do not come back', () => {
  const retired = /needs a person|sends a person|customer allows it|someone else checks|how a visit goes|supervisor.s side|go and see|off means off|not a box|charger that fits|by a person who may|said, not drawn|outages and doubt|island realities|revolutionary|game.chang|cutting.edge|seamless|unlock the power|empowering|rapidly evolving|transforming the landscape|redefining|where innovation|comprehensive suite|unleash|synthetic|built tropos for|built for the people|not just .{0,40}\bbut\b|rapidly|stakeholder/i;
  for (const [f, s] of pages(pub)) assert.doesNotMatch(words(s), retired, f);
  const shown = page(pub, 'index').replace(/<div class="hero-art">[\s\S]*?<\/svg><\/div>/, ' ').replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/(<\/summary>)[\s\S]*?<\/details>/g, '$1').replace(/<figcaption>[\s\S]*?<\/figcaption>/g, ' ');
  const count = words(shown.slice(shown.indexOf('<main'), shown.indexOf('</main>'))).trim().split(' ').length; assert.ok(count < 640, `the home page shows ${count} words`);
});

test('no other company is named: the sample network of the demonstration has real brands and places in it, and they need permission first', () => {
  for (const [slug, page] of pages(path.join(kept, 'pub'))) assert.doesNotMatch(page, /Green Power|Radisson|Ariza|Spiceland|Le Phare Bleu/i, slug);
  assert.ok(!Object.values(SCREENS).some((x) => /map/.test(x.file)), 'the Driver map and list name them: show another screen');
});

// ── Contact (C.11F) ── The owner approved four addresses, each for its purpose. A link opens the visitor's own mail program; the site sends nothing.
const links = (html) => [...html.matchAll(/href="(mailto:[^"]+)"/g)].map((m) => { const u = new URL(m[1].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n))); return { to: u.pathname, subject: u.searchParams.get('subject'), body: u.searchParams.get('body'), keys: [...u.searchParams.keys()], raw: u.search }; });
test('enquiries: every route goes to the approved address with the approved subject', () => {
  const [E, I, P, N] = ['enquiries', 'info', 'pilots', 'partnerships'].map((x) => `${x}@tropos.systems`);
  assert.deepEqual(Object.values(ADDRESS), [E, I, P, N]);
  assert.deepEqual(Object.fromEntries(Object.entries(ROUTES).map(([k, [a, t]]) => [k, `${ADDRESS[a]} ${t}`])), {
    commercial: `${E} Tropos Systems | Commercial Enquiry`, demonstration: `${E} Tropos Systems | Demonstration Request`, general: `${I} Tropos Systems | General Information`, privacy: `${I} Tropos Systems | Privacy Question`,
    energy: `${E} Tropos Energy | Solar Asset Performance`, field: `${E} Tropos Field | Service and Maintenance`, edge: `${E} Tropos Edge | Equipment Monitoring`, operations: `${E} Tropos Operations | EV Charging and Fleets`,
    driver: `${E} Tropos Driver | General Enquiry`, intelligence: `${E} Tropos Intelligence | Energy Analytics`, transition: `${E} Tropos Transition | Energy Reporting`, transitionPartner: `${N} Tropos Transition | Institutional Collaboration`,
    pilot: `${P} Tropos Systems | Pilot Programme Interest`, pilotSolar: `${P} Tropos Energy | Pilot Expression of Interest`, pilotField: `${P} Tropos Field | Pilot Expression of Interest`, pilotInstitution: `${P} Tropos Transition | Institutional Pilot`,
    partnerBusiness: `${N} Tropos Systems | Commercial Partnership`, partnerTechnology: `${N} Tropos Systems | Technology Partnership`, partnerInstitution: `${N} Tropos Systems | Institutional Partnership`, investor: `${N} Tropos Systems | Investor and Finance Enquiry`, information: `${N} Tropos Systems | Request for Information`,
  });
  assert.throws(() => mailto('nobody'), /unknown enquiry route/);
});
test('enquiries: every link on every page is one of these routes, encoded, with nothing about the visitor or a record in it', () => {
  const known = new Set(Object.values(ROUTES).map(([a, t]) => `${ADDRESS[a]} ${t}`)); const used = new Set();
  for (const d of [dist, pub]) for (const [f, s] of pages(d)) {
    for (const l of links(s)) {
      assert.ok(known.has(`${l.to} ${l.subject}`), `${f}: ${l.to} ${l.subject}`); used.add(`${l.to} ${l.subject}`);
      assert.doesNotMatch(l.raw, /[ |]|\+/, `${f}: a space or a bar that is not encoded`); assert.ok(l.keys.every((k) => ['subject', 'body'].includes(k)), f);
      assert.equal(!!l.body, l.to.startsWith('pilots@') || /Request for Information$/.test(l.subject), f); if (l.body) assert.match(l.body, /leave out whatever you prefer/i); if (l.to.startsWith('pilots@')) { assert.match(l.body, /leave out whatever you prefer/); assert.match(l.body, /Name:\r\n.*Organisation:\r\n.*Country:/s); assert.match(l.body, /do not send passwords/); }
    }
    for (const [a] of s.matchAll(/[\w.+-]+@[\w-]+\.[\w.]*\w/g)) assert.ok(Object.values(ADDRESS).includes(a), `${f}: ${a}`);
    assert.doesNotMatch(words(s), /not open yet|contact details (?:will )?appear|awaiting approval|coming soon|currently unavailable|sign-in is not available/i, f);
  }
  assert.equal(used.size, known.size, 'every route is offered somewhere');
  for (const file of ['content.mjs', '../build.mjs', 'art.mjs']) assert.doesNotMatch(readFileSync(path.join(root, 'src', file), 'utf8'), /@tropos\.systems/, `${file}: addresses stand in contact.mjs only`);
});
test('enquiries: the pages offer what they should', () => {
  const on = (slug) => { const s = page(pub, slug); return links(s.slice(s.indexOf('<main'), s.indexOf('</main>'))).map((l) => `${l.to.split('@')[0]} ${l.subject}`); };
  for (const x of PRODUCTS) assert.ok(on(x.slug).includes(`enquiries ${ROUTES[x.slug][1]}`), x.slug);
  assert.ok(on('energy').includes('pilots Tropos Energy | Pilot Expression of Interest')); assert.ok(on('field').includes('pilots Tropos Field | Pilot Expression of Interest')); assert.ok(on('transition').includes('partnerships Tropos Transition | Institutional Collaboration'));
  assert.deepEqual(on('index'), [], 'the home page leads to the pages where an enquiry is explained'); assert.match(page(pub, 'index'), /<a class="btn" href="\.\/contact\/">Get in touch/);
  assert.ok(on('about').includes('info Tropos Systems | General Information')); for (const k of ['investor', 'information', 'partnerInstitution', 'partnerBusiness', 'partnerTechnology']) assert.ok(on('partners').includes(`partnerships ${ROUTES[k][1]}`), k); assert.ok(on('partners').every((x) => x.startsWith('partnerships ')));
  assert.ok(on('pilot').every((x) => x.startsWith('pilots '))); assert.equal(new Set(on('pilot')).size, 4);
  const contact = page(pub, 'contact'); for (const a of Object.values(ADDRESS)) assert.match(contact, new RegExp(`<span class="addr" id="a-\\w+">${a}</span>`), a);
  for (const [f, s] of pages(pub)) assert.match(s.slice(s.indexOf('<footer')), /class="mail" href="mailto:info@tropos\.systems/, f);
});

// C.11G: what stands on the page for partners and investors is for everyone, and for good.
test('partners and investors: proposals are called proposals, nothing is offered for sale, and nothing confidential is on the page', () => {
  const s = page(pub, 'partners'), w = words(s);
  assert.doesNotMatch(w, /Tropos in daily use|REAP engineers use Tropos Energy|Every such access is recorded/i);
  assert.match(w, /Proposed for the first pilots in Grenada/); assert.match(w, /only through a role the customer has granted or support approved for a limited period/);
  assert.match(w, /proposals to be tested in the first pilots.*None of them is on sale yet/); assert.match(w, /No customer has used it and no independent company has examined it/);
  assert.match(w, /not an offer of securities, an invitation to invest or financial advice, and REAP is not announcing a fundraising/); assert.match(w, /programme-level monitoring and verification is a development objective\. It has not been built, and no institution has approved it/);
  assert.doesNotMatch(w, /\bvaluation|equity|shareholder|return on|\bROI\b|market size|TAM\b|projection|forecast revenue|raising (?:capital|funds)|seed round|our (?:partners|investors|revenue)|proven|market.ready|bankable|International Solar Alliance|\bISA\b|UNFCCC|(?:USD|US\$|EC\$|XCD|€|£)\s?\d|\d+(?:\.\d+)? ?(?:%|per cent|million|billion)/i);
  assert.doesNotMatch(s, /log ?in|sign ?in|password"|data room/i, 'no door that leads nowhere'); assert.match(w, /no public registration and no shared password/);
  for (const [f, x] of pages(pub)) if (f !== '404.html') assert.match(x.slice(x.indexOf('<header'), x.indexOf('</header>')), /href="[./]*partners\/"/, `${f}: in the main navigation`);
});
test('the picture of the platform and the three situations name real products, and lead to steps that exist', async () => {
  const slugs = PRODUCTS.map((x) => x.slug).sort(); assert.deepEqual(ECO.map(([k]) => k).sort(), slugs); for (const r of RELATIONS) for (const k of r) assert.ok(slugs.includes(k), k);
  const { PREVIEWS, JOURNEYS } = await import('../../../tools/public-demo/previews.mjs'), exists = (to) => { const [, slug, rest] = /^(\w+)\/(.*)$/.exec(to); if (slug === 'energy') return !rest || JOURNEYS.some(([k]) => rest === `?journey=${k}`); return !!PREVIEWS[slug] && (!rest || Number(/^#step-(\d)$/.exec(rest)?.[1]) <= PREVIEWS[slug].steps.length); };
  for (const x of WORK) assert.ok(exists(x.demo[0]), x.demo[0]); for (const x of SEGMENTS) { assert.ok(x.next, x.id); if (x.next[0] === 'demo') assert.ok(exists(x.next[1]), x.next[1]); }
  const files = pages(pub).map(([f]) => f); assert.ok(!files.some((f) => /room|prototype|confidential/i.test(f)), 'no draft and no restricted page in the public build');
});

test('sign-in links appear only for addresses that were given, and only to https; without one nothing is said', () => {
  assert.doesNotMatch(words(page(dist, 'contact')), /sign.in/i);
  build({ SITE_APP_URLS: '{"energy":"https://energy.example.invalid/","driver":"http://driver.example.invalid/"}' });
  const s = page(dist, 'contact');
  build({});
  assert.match(s, /href="https:\/\/energy\.example\.invalid\/"[^>]*>Tropos Energy sign-in/); assert.doesNotMatch(s, /driver\.example/);
});

test('cards: one link each, over the whole card; what has no destination does not look like one', () => {
  for (const [f, s] of pages(pub)) {
    for (const [, cls, body] of s.matchAll(/<li class="([^"]*\blift\b[^"]*)">([\s\S]*?)<\/li>/g)) { assert.equal((body.match(/<a /g) ?? []).length, 1, `${f}: ${cls}`); assert.doesNotMatch(body, /<button/, f); }
    assert.doesNotMatch(s, /class="(?:capability|value|segment)[^"]*lift/, f);
  }
  const home = page(pub, 'index'); for (const x of PRODUCTS) assert.match(home, new RegExp(`<li class="tile lift[^"]*">[\\s\\S]*?<h3><a href="\\./${x.slug}/">${x.name}</a></h3>`));
});

test('pictures: each opens a large view of its own, with a way to close it', () => {
  for (const [f, s] of pages(pub)) {
    const asked = new Set([...s.matchAll(/class="zoom" popovertarget="([^"]+)"/g)].map((m) => m[1])), views = [...s.matchAll(/<div popover id="(view-[^"]+)" class="view" role="dialog" aria-label="[^"]+">([\s\S]*?)<\/div><\/div>/g)];
    assert.deepEqual(views.map((m) => m[1]).sort(), [...asked].sort(), f);
    for (const [, id, body] of views) assert.match(body, new RegExp(`<button type="button" autofocus popovertarget="${id}" popovertargetaction="hide">`), f);
  }
});

test('every capability stands under a state, and the state is explained where it stands', () => {
  for (const p of PAGES) for (const s of p.sections) if (s.type === 'items') for (const [st] of s.items) assert.ok(['live', 'lab', 'verify', 'planned'].includes(st));
  for (const [f, s] of pages(dist)) for (const m of s.matchAll(/<div class="state">([\s\S]*?)<ul>/g)) assert.match(m[1], /<span class="tag t-\w+">[^<]+<\/span><p class="note">[^<]{15,}<\/p>/, f);
  for (const slug of ['field', 'edge', 'operations', 'energy', 'driver', 'transition', 'intelligence']) { const s = words(page(dist, slug)); assert.match(page(dist, slug), /class="tag t-verify"/, `${slug} says what is not verified`); assert.ok(s.includes(STAGE[PRODUCTS.find((x) => x.slug === slug).stage].note), `${slug}: how far it has come, in words, at the top`); assert.doesNotMatch(s.replace(/when they are available|how many are available now|storage|not available for download|remain available|available (?:storage|to the reviewer|records)|no longer listed as available|sufficient operating data is available/g, ''), /\b(?:now|commercially|generally) available\b/i, slug); }
});

test('accessibility basics: language, a skip link into the page with its heading, one h1, named navigation, current page marked', () => {
  for (const [f, s] of pages(dist)) {
    assert.match(s, /<html lang="en-GB">/, f);
    assert.match(s, /class="skip" href="#main"/, f);
    assert.equal((s.match(/<h1[ >]/g) ?? []).length, 1, f);
    assert.ok(s.indexOf('<h1') > s.indexOf('<main id="main"'), `${f}: the heading is inside the page the skip link leads to`);
    assert.match(s, /<nav aria-label="Main"[ >]/, f);
    assert.match(s, /<button type="button" class="menu-btn" popovertarget="menu-site">/, f);
    if (!['index.html', '404.html'].includes(f)) assert.match(s, /aria-current="page"/, f);
    let level = 1; // no heading level is left out
    for (const m of s.slice(s.indexOf('<main'), s.indexOf('</main>')).matchAll(/<h([1-6])/g)) { assert.ok(Number(m[1]) <= level + 1, `${f}: h${m[1]} after h${level}`); level = Number(m[1]); }
  }
});

test('a privacy statement is linked from every footer and claims nothing it cannot support', () => {
  assert.match(words(page(dist, 'privacy')), /REAP receives your email address and whatever you include/); assert.doesNotMatch(words(page(dist, 'privacy')), /collects no personal information|GDPR|compliant/i);
  for (const [f, s] of pages(dist)) assert.match(s, /<footer[^>]*>[\s\S]*href="[./]*privacy\/"/, f);
  assert.match(words(page(dist, 'privacy')), /The pages REAP publishes contain no cookies, scripts, forms or visitor statistics.*Netlify, adds a small script.*instructs your browser not to run it/);
  assert.match(words(page(dist, 'privacy')), /has not been reviewed by a lawyer/);
});

test('every picture is our own, marked as sample data, described, and listed in the provenance record', () => {
  const prov = readFileSync(path.join(root, 'assets', 'PROVENANCE.md'), 'utf8');
  for (const [f, s] of pages(dist)) {
    for (const m of s.matchAll(/<img ([^>]+)>/g)) {
      const src = /src="([^"]+)"/.exec(m[1])?.[1] ?? '';
      const name = /assets\/([a-z-]+)\.[0-9a-f]{10}\.jpg$/.exec(src)?.[1];
      assert.ok(name && prov.includes(`${name}.jpg`), `${f}: ${src}`);
      assert.match(m[1], /alt="/, `${f}: alt attribute on ${src}`); assert.match(m[1], /width="\d+" height="\d+"/);
    }
    const figs = [...s.matchAll(/<figure[\s\S]*?<\/figure>/g)]; for (const fig of figs) assert.match(fig[0], /<figcaption><span class="sample">Sample data<\/span>[^<]+<\/figcaption>/, f);
    if (figs.length) assert.match(figs[0][0], /organisations, sites and figures shown are fictional/, `${f}: said beside the first picture`);
  }
  for (const k of Object.keys(SCREENS)) assert.ok(existsSync(path.join(root, 'assets', 'screens', SCREENS[k].file)), SCREENS[k].file);
});

test('the solutions page covers all seven sectors', () => {
  assert.equal(SEGMENTS.length, 7);
  for (const x of SEGMENTS) { assert.match(page(dist, 'solutions'), new RegExp(`id="${x.id}"`), x.id); for (const k of x.products) assert.ok(PRODUCTS.some((y) => y.slug === k)); }
});

test('the Caddy configuration sends exactly the headers of deploy/headers.mjs, and stays unindexed unless told otherwise', () => {
  const caddy = readFileSync(path.join(root, 'deploy', 'Caddyfile'), 'utf8');
  for (const [k, v] of Object.entries(SECURITY)) assert.ok(caddy.includes(`${k} "${v}"`), k);
  assert.ok(caddy.includes(`Cache-Control "${CACHE.pages}"`) && caddy.includes(`Cache-Control "${CACHE.assets}"`));
  assert.ok(caddy.includes(`X-Robots-Tag "{$SITE_ROBOTS:${NOINDEX['X-Robots-Tag']}}"`));
  assert.match(caddy, /\{\$SITE_WWW:www\.localhost\} \{\s*redir https:\/\/\{\$SITE_HOST:localhost\}\{uri\} permanent/);
  assert.match(SECURITY['Content-Security-Policy'], /frame-ancestors 'none'/);
  // An unknown address: the same headers, and never kept for long (C.10.7).
  assert.match(caddy, /handle_errors \{\s*import secured\s*header Cache-Control "no-cache"/); assert.equal(CACHE.lost, 'no-cache');
});

test('served as a host would: pages, a real 404 at any depth, long caching only for named files, nothing outside the site', async () => {
  for (const [dir, indexed] of [[dist, false], [pub, true]]) {
    const srv = createSiteServer(dir); await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const at = `http://127.0.0.1:${srv.address().port}`, get = (p) => fetch(at + p, { redirect: 'manual' });
    try {
      const home = await get('/'); assert.equal(home.status, 200); assert.equal(home.headers.get('x-robots-tag'), indexed ? null : 'noindex, nofollow');
      for (const k of Object.keys(SECURITY)) if (k !== 'Strict-Transport-Security') assert.ok(home.headers.get(k), k);
      assert.equal(home.headers.get('cache-control'), CACHE.pages);
      const moved = await get('/energy'); assert.equal(moved.status, 308); assert.equal(moved.headers.get('location'), '/energy/');
      const lost = await get('/a/b/nothing'), body = await lost.text(); assert.equal(lost.status, 404); assert.match(body, /Page not found/); assert.ok(lost.headers.get('content-security-policy'));
      assert.equal((await get('/assets/no-such-file.css')).headers.get('cache-control'), CACHE.lost);
      const css = /href="(\/assets\/styles[^"]+)"/.exec(body)[1], style = await get(css); assert.equal(style.status, 200); assert.equal(style.headers.get('cache-control'), CACHE.assets);
      for (const bad of ['/_headers', '/../package.json', '/%2e%2e/package.json', '/assets/', '/%']) assert.equal((await get(bad)).status, 404, bad);
    } finally { srv.close(); }
  }
});

test('the rules for a host that reads _headers keep every existing file for a year, and nothing that is missing (C.11D)', () => {
  for (const dir of [dist, pub]) {
    const rules = readFileSync(path.join(dir, '_headers'), 'utf8').split(/\n\n+/).map((b) => b.trim().split('\n')).map(([p, ...h]) => [p, h.map((x) => x.trim())]);
    // As Netlify does it: a rule holds for a path whether the file exists or not.
    const cache = (at) => rules.filter(([p]) => (p.endsWith('*') ? at.startsWith(p.slice(0, -1)) : p === at)).flatMap(([, h]) => h).find((x) => /^cache-control:/i.test(x));
    const named = readdirSync(path.join(dir, 'assets')).filter((f) => !f.endsWith('.txt')); assert.ok(named.length > 10);
    for (const f of named) assert.ok(sameCache(cache(`/assets/${f}`)?.replace(/^[^:]+:/, ''), CACHE.assets), f);
    for (const at of ['/assets/no-such-file.css', '/assets/', '/no/such/page', '/']) assert.equal(cache(at), undefined, at);
  }
});

test('cache rules are compared by what they say, not by how they are written (C.11D)', () => {
  assert.ok(sameCache('public,max-age=31536000,immutable', CACHE.assets)); assert.ok(sameCache('Immutable, max-age=31536000 , public', CACHE.assets));
  for (const other of ['public, max-age=3153600, immutable', 'public, max-age=31536000', 'private, max-age=31536000, immutable', '', undefined]) assert.ok(!sameCache(other, CACHE.assets), String(other));
  assert.deepEqual(cacheRules('no-cache'), { 'no-cache': true });
});

test('the public demonstration is named only in a build that is given its address, and then on every page that offers it (C.11D)', () => {
  const url = 'https://demo.example.invalid', offers = ['index', 'energy', 'field', 'pilot', 'contact', 'solutions'], open = path.join(kept, 'open');
  for (const dir of [dist, pub]) for (const slug of offers) assert.ok(!/demo\.|Explore the demonstration|Try Tropos Energy|Experience Tropos|undefined/.test(page(dir, slug)), slug);
  try { build({ SITE_DEMO_URL: url }); cpSync(dist, open, { recursive: true }); assert.throws(() => build({ SITE_DEMO_URL: 'javascript:alert(1)' })); } finally { build({}); }
  for (const slug of offers) assert.ok(page(open, slug).includes(`href="${url.replace(/&/g, '&#38;')}/${['energy', 'field'].includes(slug) ? `${slug}/` : ''}"`), slug);
  for (const [f, s] of pages(open)) assert.ok(s.slice(s.indexOf('<footer')).includes(`href="${url}/">Demonstration`), f);
});

test('the build says from which revision it is, and nothing else about this computer (C.11E)', () => {
  for (const dir of [dist, pub]) { const v = JSON.parse(readFileSync(path.join(dir, 'version.json'), 'utf8')); assert.deepEqual(Object.keys(v), ['name', 'commit']); assert.match(v.commit, /^([0-9a-f]{12}( with local changes)?|unknown)$/); }
});
