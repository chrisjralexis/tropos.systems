#!/usr/bin/env node
// Rehearses the publication on this computer (docs/106): builds the preview and the publication, serves both with the real Caddy
// configuration and certificates made here, and checks them from outside. Also the two mistakes that are easy to make.
//   npm run rehearse -w @tropos/website            needs `caddy` (v2) in the PATH; nothing leaves this computer
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SITE = 'https://tropos.systems', WWW = 'www.tropos.systems', PORTS = [8443, 8080];
const tmp = mkdtempSync(path.join(tmpdir(), 'tropos-website-')); let failed = 0;
const run = (args, env = {}) => spawnSync(process.execPath, args, { cwd: HERE, env: { ...process.env, SITE_PUBLISH: '', SITE_URL: '', SITE_APP_URLS: '', ...env }, encoding: 'utf8' });
const step = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `\n${more}`}`); };
const build = (dir, env) => { const r = run(['build.mjs'], env); if (r.status !== 0) throw new Error(`the build failed: ${r.stderr}`); cpSync(path.join(HERE, 'dist'), path.join(tmp, dir), { recursive: true }); };
/** Serve one build with the unchanged deploy/Caddyfile and run check-site.mjs against it. */
async function served(dir, env, args) {
  const conf = path.join(tmp, 'Caddyfile');
  writeFileSync(conf, `{\n\tadmin off\n\tlocal_certs\n\tskip_install_trust\n\thttp_port ${PORTS[1]}\n\thttps_port ${PORTS[0]}\n\tstorage file_system ${path.join(tmp, 'caddy')}\n}\n${readFileSync(path.join(HERE, 'deploy/Caddyfile'), 'utf8')}`);
  const c = spawn('caddy', ['run', '--config', conf, '--adapter', 'caddyfile'], { env: { PATH: process.env.PATH, HOME: tmp, SITE_HOST: 'tropos.systems', SITE_WWW: WWW, SITE_ROOT: path.join(tmp, dir), ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
  let log = ''; c.stderr.on('data', (x) => { log += x; }); const ended = new Promise((ok) => { c.on('error', (e) => { log += e.message; ok(); }); c.on('exit', ok); });
  try {
    for (let i = 0; i < 60; i++) { // certificates are made at the first start
      const r = run(['scripts/check-site.mjs', SITE, '--resolve', `127.0.0.1:${PORTS.join(',')}`, '--insecure', ...args]);
      if (!/stopped: (connect|.*(ECONN|SSL|TLS|alert|internal error))/i.test(r.stdout) || c.exitCode !== null) return { ok: r.status === 0, out: r.stdout + (c.exitCode === null ? '' : log) };
      await new Promise((ok) => setTimeout(ok, 500));
    }
    return { ok: false, out: `Caddy did not answer.\n${log}` };
  } finally { c.kill(); await ended; }
}
try {
  if (spawnSync('caddy', ['version']).status !== 0) { console.error('caddy (version 2) was not found. https://caddyserver.com/docs/install'); process.exit(2); }
  step('a publication without an address does not build', run(['build.mjs'], { SITE_PUBLISH: 'yes' }).status === 2);
  build('publication', { SITE_PUBLISH: 'yes', SITE_URL: SITE }); build('preview', {}); // the preview last: dist must not hold a publication afterwards
  const a = await served('publication', { SITE_ROBOTS: 'all' }, ['--www', WWW]); step('publication: headers, sitemap, canonical addresses, redirects, 404', a.ok, a.out);
  const b = await served('preview', {}, ['--preview', '--www', WWW]); step('preview: refuses search engines in the page, in robots.txt and in the header', b.ok, b.out);
  const x = await served('publication', {}, ['--www', WWW]); step('mistake 1, SITE_ROBOTS forgotten: the check says that the site is hidden', !x.ok && /✗ may be indexed/.test(x.out), x.out);
  const y = await served('preview', { SITE_ROBOTS: 'all' }, ['--www', WWW]); step('mistake 2, a preview put online: the check says so, and the pages still refuse search engines', !y.ok && /✗ may be indexed/.test(y.out), y.out);
} finally { rmSync(tmp, { recursive: true, force: true }); }
console.log(failed ? `${failed} step${failed === 1 ? '' : 's'} failed` : 'The publication can be repeated as described in docs/106. Nothing was published.');
process.exit(failed ? 1 : 0);
