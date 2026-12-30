// Tropos Field production server: static build (dist/) with a strict CSP and security headers, same-origin API proxy
// (/api) and session-cookie endpoints (/bff). Usage: npm run build -w @tropos/field && node apps/field/server.mjs
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guarded, handleBff, hsts, listenHost, proxyApi, securityHeaders, keepAlive, stopOnSignal } from '../../tools/bff.mjs';

const DIST = fileURLToPath(new URL('./dist/', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.map': 'application/json' };
// No eval, no inline scripts. blob: images for local evidence previews; camera for label scanning (media-src blob:).
export const FIELD_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";
// Camera only for this origin (label scanning); no location, microphone or other sensors.
export const FIELD_PERMISSIONS = 'camera=(self), geolocation=(), microphone=(), payment=(), usb=(), serial=(), bluetooth=()';
const apiBase = () => process.env.TROPOS_API_URL || 'http://127.0.0.1:4000';

export function createServer({ env = process.env.TROPOS_ENV || 'development' } = {}) {
  const demo = env === 'development' || env === 'test';
  return http.createServer(guarded(async (req, res) => {
    const reply = (status, type, body, extra = {}) => { res.writeHead(status, { ...securityHeaders, ...hsts(), 'Permissions-Policy': FIELD_PERMISSIONS, 'Content-Type': type, ...extra }); res.end(req.method === 'HEAD' ? undefined : body); };
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { return reply(400, 'text/plain', 'Bad request'); }
    if (pathname === '/healthz') return reply(200, 'application/json', JSON.stringify({ status: 'ok', app: 'field', profile: demo ? 'demo' : env }), { 'Cache-Control': 'no-store' });
    if (pathname.startsWith('/api/') && ['GET', 'POST'].includes(req.method)) return proxyApi(req, res, pathname, apiBase());
    if (await handleBff(req, res, pathname, { apiBase: apiBase(), secureCookies: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'on' : !demo })) return;
    if (pathname.split('/').some((seg) => seg.startsWith('.'))) return reply(404, 'text/plain', 'Not found');
    if (!['GET', 'HEAD'].includes(req.method)) return reply(405, 'text/plain', 'Method not allowed', { Allow: 'GET, HEAD' });
    const f = path.resolve(DIST, '.' + pathname);
    if (f.startsWith(DIST) && pathname !== '/' && types[path.extname(f)]) {
      // The service worker must always be revalidated so a fixed version reaches devices promptly.
      const cache = pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store';
      try { return reply(200, types[path.extname(f)], await readFile(f), { 'Content-Security-Policy': FIELD_CSP, 'Cache-Control': cache, ...(pathname === '/sw.js' ? { 'Service-Worker-Allowed': '/' } : {}) }); } catch { /* fall through */ }
    }
    if (path.extname(pathname) && pathname !== '/') return reply(404, 'text/plain', 'Not found');
    try { return reply(200, types['.html'], await readFile(path.join(DIST, 'index.html')), { 'Content-Security-Policy': FIELD_CSP, 'Cache-Control': 'no-store' }); }
    catch { return reply(503, 'text/plain', 'Field app not built. Run: npm run build -w @tropos/field'); }
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 5177);
  stopOnSignal(keepAlive(createServer())).listen(port, listenHost(), () => console.log(`Tropos Field on port ${port} (app /, API proxy /api, sessions /bff)`));
}
