#!/usr/bin/env node
// Tropos Edge ingress (staging gap ST-02/ST-03): the ONLY public route for gateways. It exposes the four machine paths of
// Edge protocol 1 and nothing else, so the Core API stays private.
//
//   • Exact method + path allow-list; no query string, no encoded or alternative spellings. Everything else is 404.
//   • Method, path, body and the signed headers reach Tropos Core UNCHANGED: a gateway signs them, so a rewritten path or
//     body would (correctly) fail verification there. This server holds no key and decides nothing about identity.
//   • Only the protocol's headers are forwarded. Authorization, cookies and tenant headers never pass: a person's session
//     cannot be used through this host.
//   • Limits before Tropos Core is touched: body size, time to send it, requests per address (stricter for enrolment),
//     requests in progress. Refusals are answered here with a status the agent treats as "keep the data, try later",
//     except a body above the protocol limit (413), which the agent answers by sending smaller batches.
//   • If Tropos Core does not answer: 502/504, never a success. The gateway keeps its data.
//
// The per-address limits are per process and protect this process; Tropos Core enforces its own shared limits behind it.
// Usage: TROPOS_API_URL=http://api-lb:4000 node tools/edge-ingress.mjs   (PORT, default 5178)
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { keepAlive, stopOnSignal } from './bff.mjs';

/** Edge protocol 1 body limit (packages/edge-protocol MAX_BATCH_BYTES; a test keeps the two equal). */
export const MAX_BATCH_BYTES = 256 * 1024;
const SMALL = 8 * 1024;
/** A body above the limit is read and thrown away up to this size before 413 is answered. Closing while the proxy in front is still sending resets the
 *  connection, and the gateway is told 502 instead of 413: it would keep the batch and send the same one again (C.11E). Larger ones are cut off at once. */
export const DISCARD_BYTES = 1024 * 1024;
export const ROUTES = {
  'POST /v1/edge/enrol': { limit: SMALL, group: 'enrol' },
  'GET /v1/edge/config': { limit: 0, group: 'gateway' },
  'POST /v1/edge/telemetry': { limit: MAX_BATCH_BYTES, group: 'gateway' },
  'POST /v1/edge/health': { limit: MAX_BATCH_BYTES, group: 'gateway' },
};
export const FORWARDED_HEADERS = ['content-type', 'x-tropos-gateway', 'x-tropos-timestamp', 'x-tropos-nonce', 'x-tropos-signature', 'x-correlation-id'];
const SECURITY = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" };

/** Fixed one-minute windows per key, with a bound on how many addresses are remembered. */
export function createLimiter(perMinute, now = Date.now, maxKeys = 10_000) {
  let window = -1, counts = new Map();
  return (key) => {
    const w = Math.floor(now() / 60_000);
    if (w !== window) { window = w; counts = new Map(); }
    // Table full: unknown addresses share one entry instead of growing memory or being let through.
    const k = counts.has(key) || counts.size < maxKeys ? key : '*';
    const n = (counts.get(k) ?? 0) + 1;
    counts.set(k, n);
    return n <= perMinute;
  };
}
const positive = (v, d) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : d; };

export function createIngress({ apiBase = process.env.TROPOS_API_URL, env = process.env, now = Date.now, log = (o) => console.log(JSON.stringify(o)) } = {}) {
  const upstream = new URL(apiBase ?? 'missing:'); // throws or fails below: no silent default for the private API
  if (!['http:', 'https:'].includes(upstream.protocol) || upstream.username || upstream.password || upstream.pathname !== '/' || upstream.search) throw new Error('TROPOS_API_URL must be the private API origin, e.g. http://api-lb:4000');
  const enrol = createLimiter(positive(env.EDGE_ENROL_PER_MIN, 5), now), gateway = createLimiter(positive(env.EDGE_REQUESTS_PER_MIN, 120), now);
  const maxInFlight = positive(env.EDGE_MAX_IN_FLIGHT, 64), timeoutMs = positive(env.EDGE_UPSTREAM_TIMEOUT_MS, 15_000), bodyMs = positive(env.EDGE_BODY_TIMEOUT_MS, 15_000);
  // The proxy in front (Traefik/Caddy) records the peer it saw as the LAST X-Forwarded-For entry; earlier entries can be
  // written by the client. EDGE_PROXY_HOPS=2 when Cloudflare proxies this host as well (compose.edge-cloudflare.yml).
  const hops = positive(env.EDGE_PROXY_HOPS, 1);
  const address = (req) => (String(req.headers['x-forwarded-for'] ?? '').split(',').at(-hops) ?? '').trim() || req.socket.remoteAddress || 'unknown';
  let inFlight = 0;

  const server = http.createServer(async (req, res) => {
    const t0 = now();
    const answer = (status, code, message, extra = {}) => {
      const close = !req.complete; // the client may still be sending: this connection cannot be reused
      res.writeHead(status, { ...SECURITY, ...(env.HSTS === 'on' ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}), 'Content-Type': 'application/json', ...(close ? { Connection: 'close' } : {}), ...extra });
      res.end(JSON.stringify({ error: { code, message, correlationId: 'edge-ingress' } }));
      if (status !== 404) log({ level: status >= 500 ? 'warn' : 'info', msg: 'edge ingress refused', status, code, path: req.url.slice(0, 64), ms: now() - t0 });
    };
    if (req.url === '/healthz' && ['GET', 'HEAD'].includes(req.method)) { res.writeHead(200, { ...SECURITY, 'Content-Type': 'application/json' }); return res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ status: 'ok', app: 'edge-ingress' })); }
    // The raw request target is compared, so nothing is decoded, normalised or stripped on the way.
    const route = Object.hasOwn(ROUTES, `${req.method} ${req.url}`) ? ROUTES[`${req.method} ${req.url}`] : null;
    if (!route) return answer(404, 'not_found', 'not found');
    if (!(route.group === 'enrol' ? enrol : gateway)(address(req))) return answer(429, 'rate_limited', 'too many requests', { 'Retry-After': '60' });
    if (inFlight >= maxInFlight) return answer(503, 'busy', 'too many requests in progress', { 'Retry-After': '5' });
    if (req.headers['content-encoding']) return answer(415, 'unsupported', 'compressed bodies are not accepted');
    const declared = Number(req.headers['content-length'] ?? 0), refuseLarge = () => answer(413, 'payload_too_large', `request body above ${route.limit} bytes`);
    if (declared > DISCARD_BYTES) return refuseLarge();
    let tooLarge = declared > route.limit;

    inFlight += 1;
    const slow = setTimeout(() => { if (tooLarge) refuseLarge(); else answer(408, 'timeout', 'the request took too long to arrive'); req.destroy(); }, bodyMs);
    try {
      const chunks = []; let size = 0;
      for await (const c of req) {
        size += c.length;
        if (size > DISCARD_BYTES) return refuseLarge();
        if (size > route.limit) tooLarge = true;
        if (tooLarge) chunks.length = 0; else chunks.push(c);
      }
      clearTimeout(slow);
      if (res.headersSent) return;
      if (tooLarge) return refuseLarge();
      const headers = { 'x-forwarded-for': [req.headers['x-forwarded-for'], req.socket.remoteAddress].filter(Boolean).join(', ') };
      for (const h of FORWARDED_HEADERS) if (typeof req.headers[h] === 'string') headers[h] = req.headers[h];
      const r = await fetch(new URL(req.url, upstream), { method: req.method, headers, body: req.method === 'GET' ? undefined : Buffer.concat(chunks), redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
      const body = Buffer.from(await r.arrayBuffer());
      const out = { ...SECURITY, 'Content-Type': 'application/json' };
      for (const h of ['x-correlation-id', 'retry-after', 'x-ratelimit-remaining']) { const v = r.headers.get(h); if (v) out[h] = v; }
      res.writeHead(r.status, out);
      res.end(body);
    } catch (e) {
      if (res.headersSent) return res.destroy();
      if (req.destroyed && !req.complete) return; // the gateway went away; nothing was forwarded
      const timedOut = e?.name === 'TimeoutError' || e?.cause?.name === 'TimeoutError';
      answer(timedOut ? 504 : 502, timedOut ? 'upstream_timeout' : 'upstream_unavailable', 'Tropos Core did not answer');
    } finally { clearTimeout(slow); inFlight -= 1; }
  });
  server.maxHeadersCount = 40;
  return keepAlive(server); // longer than the reverse proxy's idle time, so it never reuses a closing connection
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 5178);
  stopOnSignal(createIngress()).listen(port, '0.0.0.0', () => console.log(JSON.stringify({ level: 'info', msg: 'Tropos Edge ingress listening', port })));
}
