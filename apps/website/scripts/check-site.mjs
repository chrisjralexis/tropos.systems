#!/usr/bin/env node
// Checks a running copy of the corporate website from outside, after a trial or a publication (docs/106 §6).
//   node apps/website/scripts/check-site.mjs https://tropos.systems --www www.tropos.systems     (published)
//   node apps/website/scripts/check-site.mjs http://127.0.0.1:4600 --preview                     (a copy that must not be indexed)
//   --resolve 127.0.0.1:8443,8080   connect there instead of asking the DNS; --insecure   accept a local certificate (trial only)
// Only reads. Prints one line for each check and ends with 1 if one failed.
import http from 'node:http';
import https from 'node:https';
import { PAGES } from '../src/content.mjs';
import { ADDRESS } from '../src/contact.mjs';
import { CACHE, SECURITY, cacheRules, sameCache } from '../deploy/headers.mjs';

const args = process.argv.slice(2), opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const base = new URL(args[0] ?? 'http://127.0.0.1:4600'), preview = args.includes('--preview'), www = opt('--www');
const [host, ports] = opt('--resolve') ? [opt('--resolve').split(':')[0], opt('--resolve').split(':')[1].split(',').map(Number)] : [];
let failed = 0;
const say = (ok, what) => { if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${what}`); };
const get = (url, headers = {}) => new Promise((resolve, reject) => {
  const u = new URL(url), tls = u.protocol === 'https:';
  const r = (tls ? https : http).request({ host: host ?? u.hostname, port: ports ? ports[tls ? 0 : 1] : u.port || (tls ? 443 : 80), servername: u.hostname, path: u.pathname + u.search, headers: { host: u.host, 'user-agent': 'tropos-site-check', ...headers }, rejectUnauthorized: !args.includes('--insecure') },
    (res) => { const b = []; res.on('data', (x) => b.push(x)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(b).toString('utf8') })); });
  r.on('error', reject); r.setTimeout(15_000, () => r.destroy(new Error('no answer in 15 s'))); r.end();
});
const at = (p) => new URL(p, base).href;

try {
  const home = await get(at('/'));
  say(home.status === 200, `start page: ${home.status}`);
  for (const [k, v] of Object.entries(SECURITY)) {
    if (base.protocol === 'http:' && k === 'Strict-Transport-Security') continue;
    const got = home.headers[k.toLowerCase()] ?? '', want = base.protocol === 'http:' ? v.replace('; upgrade-insecure-requests', '') : v;
    say(got === want, `${k}${got === want ? '' : `: "${got}" instead of "${want}"`}`);
  }
  const version = await get(at('/version.json')); say(version.status === 200, `built from ${version.status === 200 ? JSON.parse(version.body).commit : 'an unknown revision: version.json is missing (a build from before C.11E)'}`);
  const robots = await get(at('/robots.txt')), tag = home.headers['x-robots-tag'] ?? '';
  if (preview) say(/noindex/.test(tag) && /Disallow: \/\n/.test(robots.body) && /name="robots" content="noindex/.test(home.body), 'not indexed: header, robots.txt and page say so');
  else {
    say(!/noindex/.test(tag) && !/noindex/.test(home.body), 'may be indexed');
    say(robots.body.includes(`Sitemap: ${base.origin}/sitemap.xml`) && !/Disallow: \/\n/.test(robots.body), 'robots.txt names the sitemap of this address');
    const map = [...(await get(at('/sitemap.xml'))).body.matchAll(/<loc>([^<]+)</g)].map((m) => m[1]);
    say(map.length === PAGES.filter((p) => !p.hidden).length && map.every((u) => u.startsWith(`${base.origin}/`)), `sitemap: ${map.length} pages of this address`);
    for (const u of map) { const r = await get(u); say(r.status === 200 && r.body.includes(`<link rel="canonical" href="${u}">`), `${new URL(u).pathname}: ${r.status}, canonical`); }
    const image = /property="og:image" content="([^"]+)"/.exec(home.body)?.[1], pic = image ? await get(image) : null;
    say(pic?.status === 200 && /^image\//.test(pic.headers['content-type'] ?? ''), 'picture for social networks');
  }
  const lost = await get(at('/no/such/page'));
  say(lost.status === 404 && /Page not found/.test(lost.body), `unknown address: ${lost.status}, own page`);
  say(['Content-Security-Policy', 'X-Content-Type-Options', 'X-Frame-Options'].every((k) => lost.headers[k.toLowerCase()]), 'unknown address: security headers');
  const gone = await get(at('/assets/no-such-file.css')), rule = cacheRules(gone.headers['cache-control']);
  say(gone.status === 404 && !rule.immutable && (rule['no-cache'] || rule['no-store'] || Number(rule['max-age'] ?? 0) <= 600), `a missing file is not kept as missing (${gone.headers['cache-control'] ?? 'no rule'})`);
  say((await get(at('/_headers'))).status === 404, 'notes for the host are not public');
  const css = /<link rel="stylesheet" href="([^"]+)"/.exec(home.body)?.[1] ?? '', style = await get(at(css), { 'accept-encoding': 'gzip' });
  say(style.status === 200 && sameCache(style.headers['cache-control'], CACHE.assets), `files in /assets are cached for a year (${style.headers['cache-control'] ?? 'no rule'})`);
  say(preview || ['gzip', 'br', 'zstd'].includes(style.headers['content-encoding']), `compressed: ${style.headers['content-encoding'] ?? 'no'}`);
  const contact = await get(at('/contact/')), written = new Set([...contact.body.matchAll(/mailto:([^?"]+)/g)].map((m) => m[1]));
  say(Object.values(ADDRESS).every((x) => written.has(x)) && [...written].every((x) => Object.values(ADDRESS).includes(x)), `contact page: ${[...written].join(', ') || 'no address'}`);
  say(!/<script|<form|set-cookie/i.test(home.body + JSON.stringify(home.headers)), 'no scripts, forms or cookies');
  // The free plan of Netlify writes its badge into every page. It stays a finding: the page is not as built. The policy above keeps it from running.
  if (/\/\.netlify\/scripts\//.test(home.body)) console.log(`    Netlify added its own script to the page (docs/106 §10). ${/script-src 'none'/.test(home.headers['content-security-policy'] ?? '') ? "script-src 'none' refuses it, so it does not run." : 'NOTHING STOPS IT: the policy is missing.'}`);
  if (base.protocol === 'https:') { const r = await get(`http://${base.host}/energy/`); say([301, 308].includes(r.status) && r.headers.location === `${base.origin}/energy/`, `http → ${r.headers.location ?? r.status}`); }
  if (www) { const r = await get(`https://${www}/energy/`); say([301, 308].includes(r.status) && r.headers.location === `${base.origin}/energy/`, `${www} → ${r.headers.location ?? r.status}`); }
} catch (e) { say(false, `stopped: ${e.message}`); }
console.log(failed ? `${failed} check${failed === 1 ? '' : 's'} failed` : 'everything as expected');
process.exit(failed ? 1 : 0);
