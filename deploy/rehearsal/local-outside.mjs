#!/usr/bin/env node
// Stage 6A, rehearsal WITHOUT Docker only (scripts/staging-rehearsal-local.mjs): small stand-ins, each a program of its own, so that each can be stopped.
//   node deploy/rehearsal/local-outside.mjs front | balancer | storage | scanner
// They listen on this computer only and hold invented data. None of them is what runs on a server: there it is Traefik or Caddy, HAProxy, a rented bucket and
// ClamAV, which the rehearsal WITH Docker uses or comes close to. So what these show is how TROPOS behaves, never how those behave.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';

const E = process.env, HOST = '127.0.0.1', port = Number(E.PORT), certificate = () => ({ cert: readFileSync(E.TLS_CERT_FILE), key: readFileSync(E.TLS_KEY_FILE), minVersion: 'TLSv1.2' });
const up = (what) => () => console.log(`${what} (stand-in) on ${port}`);
/** Passes a request on. `lost` is asked when no connection could be made: only then may it be sent elsewhere, because nothing has arrived anywhere. */
function pass(req, res, to, headers, lost) {
  const r = http.request({ host: HOST, port: to, method: req.method, path: req.url, headers }, (a) => { res.writeHead(a.statusCode, a.headers); a.pipe(res); }); let sent = false;
  r.on('socket', (s) => { if (!s.connecting) sent = true; else s.once('connect', () => { sent = true; }); });
  r.on('error', () => { if (!sent && lost) return lost(); if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' }); res.end('no answer'); }); req.pipe(r);
}

const roles = {
  /** The reverse proxy: TLS, one name for each web server, http led to https. It writes X-Forwarded-For itself and never takes that of a visitor. */
  front() {
    const to = JSON.parse(E.ROUTES);
    https.createServer(certificate(), (req, res) => { const t = to[req.headers.host]; if (!t) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('no such host'); }
      pass(req, res, t, { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress.replace('::ffff:', ''), 'x-forwarded-proto': 'https' }); }).listen(port, HOST, up('reverse proxy'));
    http.createServer((req, res) => { res.writeHead(308, { location: `https://${req.headers.host}${req.url}` }); res.end(); }).listen(Number(E.HTTP_PORT), HOST);
  },
  /** The balancer in front of the two API copies: asks /readyz every second, two failures take a copy out, two successes bring it back (as api-lb). */
  balancer() {
    const copies = E.COPIES.split(',').map((p) => ({ port: Number(p), up: false, n: 0 })); let turn = 0;
    const look = (c) => { const r = http.get({ host: HOST, port: c.port, path: '/readyz', timeout: 5000 }, (a) => { a.resume(); note(c, a.statusCode === 200); }); r.on('error', () => note(c, false)); r.on('timeout', () => r.destroy()); }, note = (c, ok) => { c.n = ok === c.up ? 0 : c.n + 1; if (c.n >= 2) { c.up = ok; c.n = 0; } };
    for (const c of copies) { look(c); setInterval(look, 1000, c); }
    http.createServer((req, res) => { if (req.url === '/__state') return res.end(JSON.stringify(copies.map((c) => c.up)));
      const order = copies.filter((c) => c.up); if (!order.length) { res.writeHead(503, { 'content-type': 'text/plain' }); return res.end('no copy is ready'); }
      const first = order[turn++ % order.length], other = order.find((c) => c !== first); pass(req, res, first.port, req.headers, other && (() => pass(req, res, other.port, req.headers))); }).listen(port, HOST, up('balancer'));
  },
  /** A private bucket with versions: refuses what is not signed with its key, or asks for no encryption. It does not check the signature itself. */
  storage() {
    const root = E.STORAGE_DIR, kinds = new Map(), file = (k) => { const f = path.resolve(root, k); if (!f.startsWith(path.resolve(root) + path.sep)) throw new Error('key'); return f; };
    const all = (d, p = '') => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? all(path.join(d, x.name), `${p}${x.name}/`) : [`${p}${x.name}`])) : []);
    https.createServer(certificate(), async (req, res) => {
      const u = new URL(req.url, 'https://x'), k = decodeURIComponent(u.pathname.slice(1)), say = (status, code, h = {}, body) => { res.writeHead(status, h); res.end(req.method === 'HEAD' ? undefined : body ?? (code ? `<Error><Code>${code}</Code></Error>` : '')); };
      const parts = []; for await (const c of req) parts.push(c); const body = Buffer.concat(parts);
      if (!(req.headers.authorization ?? '').includes(`Credential=${E.STORAGE_KEY_ID}/`)) return say(403, 'AccessDenied');
      if (u.searchParams.has('versioning')) return say(200, null, {}, '<VersioningConfiguration><Status>Enabled</Status></VersioningConfiguration>');
      const tag = (f) => `"${createHash('md5').update(readFileSync(f)).digest('hex')}"`, head = (f) => ({ etag: tag(f), 'last-modified': statSync(f).mtime.toUTCString(), 'content-length': statSync(f).size, 'content-type': kinds.get(f) ?? 'application/octet-stream' });
      if (u.searchParams.has('list-type')) { const d = file(k); return say(200, null, {}, `<ListBucketResult><IsTruncated>false</IsTruncated>${all(d).map((n) => { const h = head(path.join(d, n)); return `<Contents><Key>${n}</Key><LastModified>${statSync(path.join(d, n)).mtime.toISOString()}</LastModified><ETag>${h.etag}</ETag><Size>${h['content-length']}</Size></Contents>`; }).join('')}</ListBucketResult>`); }
      const f = file(k), there = existsSync(f);
      if (req.method === 'PUT') { if (req.headers['x-amz-server-side-encryption'] !== 'AES256') return say(400, 'EncryptionNotAsked'); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(`${f}.part`, body); renameSync(`${f}.part`, f); kinds.set(f, req.headers['content-type']); return say(200, null, { etag: tag(f), 'x-amz-server-side-encryption': 'AES256' }); }
      if (!there) return say(req.method === 'DELETE' ? 204 : 404, 'NoSuchKey');
      if (req.method === 'DELETE') { if (req.headers['if-match'] && req.headers['if-match'] !== tag(f)) return say(412, 'PreconditionFailed'); rmSync(f); return say(204); }
      return say(200, null, head(f), readFileSync(f));
    }).listen(port, HOST, up('storage'));
  },
  /** Speaks as clamd does and knows one thing: the harmless test text of the makers of virus scanners. */
  scanner() {
    const test = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join('');
    net.createServer((s) => { let b = Buffer.alloc(0); s.on('error', () => {}); s.on('data', (d) => { b = Buffer.concat([b, d]); if (b.length < 14 || !b.subarray(-4).equals(Buffer.alloc(4))) return; let at = 10; const parts = [];
      while (at + 4 <= b.length) { const n = b.readUInt32BE(at); at += 4; if (!n) { s.end(`stream: ${Buffer.concat(parts).includes(test) ? 'Rehearsal-Test-Signature FOUND' : 'OK'}\0`); return; } if (at + n > b.length) return; parts.push(b.subarray(at, at + n)); at += n; } }); }).listen(port, HOST, up('scanner'));
  },
};
(roles[process.argv[2]] ?? (() => { console.error('usage: local-outside.mjs front | balancer | storage | scanner'); process.exit(2); }))();
