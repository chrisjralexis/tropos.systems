#!/usr/bin/env node
// Checks a running copy of the public demonstration from outside (docs/115 §7). Only reads; one line for each check; ends with 1 if one failed.
//   node tools/public-demo/check.mjs https://demo.tropos.systems           published
//   node tools/public-demo/check.mjs http://127.0.0.1:4700 --preview       a copy that is not to be indexed
import { CACHE, cacheRules, sameCache } from '../../apps/website/deploy/headers.mjs';
import { demoSecurity } from './headers.mjs';
import { DISCLOSURE, PREVIEWS, PREVIEW_DISCLOSURE } from './previews.mjs';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:4700'), preview = process.argv.includes('--preview'), tls = base.protocol === 'https:';
let failed = 0;
const say = (ok, what) => { if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${what}`); };
const get = async (p, init) => { const r = await fetch(new URL(p, base), { redirect: 'manual', signal: AbortSignal.timeout(15_000), headers: { 'user-agent': 'tropos-demo-check' }, ...init }); return { status: r.status, headers: r.headers, body: await r.text() }; };
try {
  const home = await get('/'), app = await get('/energy/'), csp = app.headers.get('content-security-policy') ?? '';
  say(home.status === 200 && home.body.includes(DISCLOSURE), `Experience Centre: ${home.status}, says what it is`);
  for (const [k, v] of Object.entries(demoSecurity())) { if (k === 'Content-Security-Policy' || (!tls && k === 'Strict-Transport-Security')) continue; say(app.headers.get(k) === v, `${k}: ${app.headers.get(k) ?? 'missing'}`); }
  const scripts = /script-src ([^;]*)/.exec(csp)?.[1] ?? '';
  say(["default-src 'none'", "connect-src 'self'", "frame-ancestors 'none'", "object-src 'none'"].every((x) => csp.includes(x)) && !/unsafe|\*|data:/.test(scripts) && (preview ? scripts === "'self'" : scripts.split(' ').includes(`${base.origin}/energy/assets/`)), `scripts only from: ${scripts || 'anywhere'}`);
  for (const k of Object.keys(PREVIEWS)) { const r = await get(`/${k}/`); say(r.status === 200 && r.body.includes(PREVIEW_DISCLOSURE) && !/<script/i.test(r.body), `/${k}/: ${r.status}, a preview, no script`); }
  say(/noindex/.test(home.body) === preview, preview ? 'not to be indexed' : 'the Experience Centre may be indexed');
  const tags = [...app.body.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
  say(app.status === 200 && tags.length > 0 && tags.every((s) => /^\.\/assets\/[\w-]+\.js$/.test(s)), `Energy demonstration: ${app.status}, scripts: ${tags.join(' ') || 'none'}`);
  const js = await get(`/energy/${tags.find((s) => s.startsWith('./'))?.slice(2)}`);
  say(js.status === 200 && sameCache(js.headers.get('cache-control'), CACHE.assets), `its files are kept for a year (${js.headers.get('cache-control') ?? 'no rule'})`);
  const lost = await get('/energy/assets/no-such-file.js'), rule = cacheRules(lost.headers.get('cache-control'));
  say(lost.status === 404 && !rule.immutable && Number(rule['max-age'] ?? 0) <= 600, `a missing file: ${lost.status}, not kept as missing (${lost.headers.get('cache-control') ?? 'no rule'})`);
  for (const p of ['/api/v1/me', '/v1/meta', '/bff/session', '/start.html', '/_headers', '/.env']) { const r = await get(p); say(r.status === 404, `${p}: ${r.status}, there is nothing`); }
  const post = await get('/api/v1/auth/dev-login', { method: 'POST', body: '{}' }); say(post.status >= 400, `nobody can sign in: ${post.status}`);
  say(![home, app, js].some((r) => r.headers.get('set-cookie')), 'no cookies');
  const v = await get('/version.json'); say(v.status === 200, `built from ${v.status === 200 ? JSON.parse(v.body).commit : '?'}`);
  if (tls) { const r = await fetch(`http://${base.host}/energy/`, { redirect: 'manual' }); say([301, 308].includes(r.status) && r.headers.get('location') === `${base.origin}/energy/`, `http leads to ${r.headers.get('location') ?? r.status}`); }
} catch (e) { say(false, `stopped: ${e.message}`); }
console.log(failed ? `${failed} check${failed === 1 ? '' : 's'} failed` : 'everything as expected');
process.exit(failed ? 1 : 0);
