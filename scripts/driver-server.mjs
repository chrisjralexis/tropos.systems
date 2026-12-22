// Serves the exported Tropos Driver web build with a same-origin /api proxy to the Core API, so the
// demo needs no CORS or build-time host. Local / private preview only: never deploy publicly.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { proxyApi, securityHeaders } from '../tools/bff.mjs';

const dir = path.resolve(process.argv[2] ?? 'apps/driver/dist-demo-live');
const port = Number(process.argv[3] ?? process.env.DRIVER_PORT ?? 8081);
const apiBase = process.env.TROPOS_API_URL || 'http://127.0.0.1:4000';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.json': 'application/json', '.svg': 'image/svg+xml', '.map': 'application/json' };

/** Resolve a request path inside `root`, or null. Rejects traversal, NUL bytes and dot-files. */
export function resolveStatic(root, pathname) {
  if (pathname.includes('\0') || pathname.split('/').some((seg) => seg.startsWith('.'))) return null;
  const p = path.resolve(root, '.' + pathname);
  return p === root || p.startsWith(root + path.sep) ? p : null;
}

export function createDriverServer(root = dir) {
  return http.createServer(async (req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400, securityHeaders); return res.end('Bad request'); }
    if (pathname.startsWith('/api/')) return proxyApi(req, res, pathname, apiBase);
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { ...securityHeaders, Allow: 'GET, HEAD' }); return res.end(); }
    const p = resolveStatic(root, pathname);
    if (!p) { res.writeHead(404, securityHeaders); return res.end(); }
    // Known asset types only; anything else falls back to the app shell (client-side routes).
    const candidates = types[path.extname(p)] ? [p, path.join(root, 'index.html')] : [path.join(root, 'index.html')];
    for (const f of candidates) {
      try {
        const b = await readFile(f);
        res.writeHead(200, { ...securityHeaders, 'X-Frame-Options': 'SAMEORIGIN', 'content-type': types[path.extname(f)] ?? 'application/octet-stream', 'Cache-Control': f.includes(`${path.sep}_expo${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-store' });
        return res.end(req.method === 'HEAD' ? undefined : b);
      } catch { /* next */ }
    }
    res.writeHead(404, securityHeaders); res.end();
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createDriverServer().listen(port, '0.0.0.0', () => console.log(`Tropos Driver (web) on port ${port}, API proxy /api`));
}
