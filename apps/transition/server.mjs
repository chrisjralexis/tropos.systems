// Tropos Transition production server: static build (dist/) with a strict CSP and security headers,
// same-origin API proxy (/api) and session-cookie endpoints (/bff). Replaces `vite preview` outside
// development. Usage: npm run build -w @tropos/transition && node apps/transition/server.mjs
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guarded, handleBff, hsts, listenHost, proxyApi, securityHeaders, keepAlive, stopOnSignal } from '../../tools/bff.mjs';

const DIST = fileURLToPath(new URL('./dist/', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.json': 'application/json', '.map': 'application/json' };
// React build: no eval, no inline scripts. Inline style attributes are used by the ported design.
export const TRANSITION_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";
const apiBase = () => process.env.TROPOS_API_URL || 'http://127.0.0.1:4000';

export function createServer({ env = process.env.TROPOS_ENV || 'development' } = {}) {
  const demo = env === 'development' || env === 'test';
  return http.createServer(guarded(async (req, res) => {
    const reply = (status, type, body, extra = {}) => { res.writeHead(status, { ...securityHeaders, ...hsts(), 'Content-Type': type, ...extra }); res.end(req.method === 'HEAD' ? undefined : body); };
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { return reply(400, 'text/plain', 'Bad request'); }
    if (pathname === '/healthz') return reply(200, 'application/json', JSON.stringify({ status: 'ok', app: 'transition', profile: demo ? 'demo' : env }), { 'Cache-Control': 'no-store' });
    if (pathname.startsWith('/api/') && ['GET', 'POST'].includes(req.method)) return proxyApi(req, res, pathname, apiBase());
    if (await handleBff(req, res, pathname, { apiBase: apiBase(), secureCookies: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'on' : !demo })) return;
    if (pathname.split('/').some((seg) => seg.startsWith('.'))) return reply(404, 'text/plain', 'Not found');
    if (!['GET', 'HEAD'].includes(req.method)) return reply(405, 'text/plain', 'Method not allowed', { Allow: 'GET, HEAD' });
    const f = path.resolve(DIST, '.' + pathname);
    if (f.startsWith(DIST) && pathname !== '/' && types[path.extname(f)]) {
      try { return reply(200, types[path.extname(f)], await readFile(f), { 'Content-Security-Policy': TRANSITION_CSP, 'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store' }); } catch { /* fall through */ }
    }
    if (path.extname(pathname) && pathname !== '/') return reply(404, 'text/plain', 'Not found');
    try { return reply(200, types['.html'], await readFile(path.join(DIST, 'index.html')), { 'Content-Security-Policy': TRANSITION_CSP, 'Cache-Control': 'no-store' }); }
    catch { return reply(503, 'text/plain', 'Transition app not built. Run: npm run build -w @tropos/transition'); }
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 5176);
  stopOnSignal(keepAlive(createServer())).listen(port, listenHost(), () => console.log(`Tropos Transition on port ${port} (app /, API proxy /api, sessions /bff)`));
}
