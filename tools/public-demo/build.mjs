#!/usr/bin/env node
// Builds the public demonstration into public-demo/: the Experience Centre and the interactive Energy demonstration, as static files (docs/115).
//   npm run build:public-demo                                                     for this computer, not to be indexed
//   DEMO_PUBLISH=yes DEMO_URL=https://demo.tropos.systems npm run build:public-demo    for publication (needs the owner's approval)
//   DEMO_ALSO=https://name.pages.dev   a second address that may run it, for a trial before the DNS
// Publishes nothing. Needs no database, no network and no secret: the recorder runs Tropos Core in memory.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { headersFile } from '../../apps/website/deploy/headers.mjs';
import { ICON } from '../../apps/website/src/art.mjs';
import { SCREENS } from '../../apps/website/src/content.mjs';
import { CSS } from '../../apps/website/src/styles.mjs';
import { EXTRA_CSS, pages } from './centre.mjs';
import { demoSecurity } from './headers.mjs';
import { PREVIEWS } from './previews.mjs';

const root = path.resolve(import.meta.dirname, '../..'), out = path.join(root, 'public-demo'), env = process.env;
const publish = env.DEMO_PUBLISH === 'yes', url = (env.DEMO_URL ?? '').replace(/\/$/, ''), site = (env.SITE_URL ?? 'https://tropos.systems').replace(/\/$/, '');
const hosts = [url, ...(env.DEMO_ALSO ?? '').split(',').map((x) => x.trim().replace(/\/$/, ''))].filter(Boolean);
if (publish && !url || hosts.some((h) => !/^https:\/\/[a-z0-9.-]+$/i.test(h))) { console.error('DEMO_PUBLISH=yes needs DEMO_URL=https://<approved address>; DEMO_ALSO takes addresses of the same form'); process.exit(2); }
const git = (...a) => { try { return execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim(); } catch { return ''; } };
const commit = `${git('rev-parse', '--short=12', 'HEAD') || 'unknown'}${git('status', '--porcelain') ? ' with local changes' : ''}`;
if (publish && /unknown|changes/.test(commit)) { console.error(`A publication is built from a commit, not from: ${commit}`); process.exit(2); }

rmSync(out, { recursive: true, force: true }); mkdirSync(path.join(out, 'assets'), { recursive: true });
const run = (file, args) => execFileSync(process.execPath, [file, ...args], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', env: { ...env, NODE_ENV: 'production', LOG_LEVEL: 'error' } });
const bin = createRequire(import.meta.url);
if (!process.argv.includes('--keep-recording')) console.log(run(path.join(path.dirname(bin.resolve('tsx/package.json')), 'dist/cli.mjs'), ['tools/public-demo/record.mts', 'apps/energy/demo/recorded/answers.json']).split('\n').filter((l) => !l.startsWith('{')).join('\n').trim());
run(path.join(path.dirname(bin.resolve('vite/package.json')), 'bin/vite.js'), ['build', '-c', 'apps/energy/demo/vite.config.ts', '--logLevel', 'warn']);

const asset = (name, body) => { const ext = path.extname(name), f = `assets/${path.basename(name, ext)}.${createHash('sha256').update(body).digest('hex').slice(0, 10)}${ext}`; writeFileSync(path.join(out, f), body); return f; };
const fonts = path.join(path.dirname(bin.resolve('@fontsource/archivo/package.json')));
const font = Object.fromEntries([400, 500, 600, 700].map((w) => [w, asset(`archivo-${w}.woff2`, readFileSync(path.join(fonts, 'files', `archivo-latin-${w}-normal.woff2`)))]));
cpSync(path.join(fonts, 'LICENSE'), path.join(out, 'assets/ARCHIVO-OFL-LICENSE.txt'));
cpSync(path.join(path.dirname(bin.resolve('@fontsource/jetbrains-mono/package.json')), 'LICENSE'), path.join(out, 'assets/JETBRAINS-MONO-OFL-LICENSE.txt'));
const css = asset('styles.css', (CSS + EXTRA_CSS).replace(/\{\{font-(\d+)\}\}/g, (_, w) => path.basename(font[w])));
const pictures = Object.fromEntries(Object.entries(SCREENS).map(([k, s]) => [k, asset(s.file, readFileSync(path.join(root, 'apps/website/assets/screens', s.file)))]));
writeFileSync(path.join(out, 'favicon.svg'), ICON);
for (const [f, html] of Object.entries(pages({ files: { css }, pictures, site, url: publish ? url : '', commit }))) { mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); writeFileSync(path.join(out, f), html); }
writeFileSync(path.join(out, 'robots.txt'), publish ? `User-agent: *\nAllow: /\nSitemap: ${url}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
if (publish) writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', ...Object.keys(PREVIEWS).map((k) => `${k}/`)].map((p) => `  <url><loc>${url}/${p}</loc></url>`).join('\n')}\n</urlset>\n`);
writeFileSync(path.join(out, 'version.json'), `${JSON.stringify({ name: 'Tropos public demonstration', commit, synthetic: true }, null, 1)}\n`);
const hashed = (dir, re) => readdirSync(path.join(out, dir)).filter((f) => re.test(f)).sort().map((f) => `${dir}/${f}`);
const assets = [...hashed('assets', /\.[0-9a-f]{10}\.\w+$/), ...hashed('energy/assets', /-[\w-]{8}\.\w+$/)];
if (assets.length > 99) { console.error(`${assets.length} header rules: Cloudflare Pages reads 100 (docs/115 §6)`); process.exit(1); }
writeFileSync(path.join(out, '_headers'), headersFile({ publish, assets, security: demoSecurity(hosts) }));
console.log(`public demonstration: ${path.relative(process.cwd(), out)}/ from ${commit} (${publish ? `PUBLICATION build for ${hosts.join(', ')}` : 'not for publication'}), ${assets.length} cached files`);
