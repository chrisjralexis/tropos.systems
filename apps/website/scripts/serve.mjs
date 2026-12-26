#!/usr/bin/env node
// Serves dist/ as a static host would: the headers of deploy/headers.mjs, 404.html with status 404, no directory listing.
//   node scripts/serve.mjs [port]      (npm run preview -w @tropos/website uses 4600)
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CACHE, headersFor, SECURITY } from '../deploy/headers.mjs';

export const DIST = process.env.SITE_OUT ? path.resolve(process.env.SITE_OUT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.woff': 'font/woff' };
/** Is this build meant for publication? The build says so itself; a preview server never guesses. */
const published = (dir) => /^Allow: \/$/m.test(readFileSync(path.join(dir, 'robots.txt'), 'utf8'));

export function createSiteServer(dir = DIST, security = SECURITY) {
  const publish = published(dir);
  return http.createServer((req, res) => {
    let name = '/', malformed = false;
    try { name = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { malformed = true; }
    const inside = (f) => f.startsWith(dir + path.sep) && existsSync(f) && statSync(f).isFile();
    const wanted = path.join(dir, name.endsWith('/') ? `${name}index.html` : name);
    if (!name.endsWith('/') && inside(path.join(dir, name, 'index.html'))) { res.writeHead(308, { Location: `${name}/` }); return res.end(); }
    const hit = malformed || name === '/_headers' || path.basename(wanted).startsWith('.') || !inside(wanted) ? null : wanted;
    const f = hit ?? path.join(dir, '404.html');
    const { 'Strict-Transport-Security': _s, 'Content-Security-Policy': csp, ...h } = headersFor(name, { publish, security }); // plain http on this computer
    res.writeHead(hit ? 200 : 404, { ...h, ...(hit ? {} : { 'Cache-Control': CACHE.lost }), 'Content-Security-Policy': csp.replace('; upgrade-insecure-requests', ''), 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : readFileSync(f));
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2] ?? 4600);
  const server = createSiteServer();
  server.listen(port, '127.0.0.1', () => console.log(`website preview: http://127.0.0.1:${server.address().port} (this computer only; ${published(DIST) ? 'PUBLICATION build' : 'not for publication'})`));
}
