#!/usr/bin/env node
// C.10.8, rehearsal only: receives what ALERT_WEBHOOK_URL and ERROR_REPORT_URL send, keeps the last 500 in memory and lists
// them again, so that a rehearsal can show that an alert really left Tropos and arrived somewhere. Holds nothing else.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';

const kept = [];
createServer({ cert: readFileSync(process.env.TLS_CERT_FILE), key: readFileSync(process.env.TLS_KEY_FILE) }, async (req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (req.url === '/healthz') return send(200, { status: 'ok' });
  if (!['/alerts', '/errors'].includes(req.url)) return send(404, {});
  if (req.method === 'GET') return send(200, { data: kept.filter((k) => k.to === req.url) });
  let text = ''; for await (const c of req) { text += c; if (text.length > 64_000) return send(413, {}); }
  let body; try { body = JSON.parse(text); } catch { return send(400, {}); }
  kept.push({ to: req.url, at: new Date().toISOString(), body }); if (kept.length > 500) kept.shift();
  send(202, {});
}).listen(Number(process.env.PORT ?? 443), process.env.HOST ?? '0.0.0.0');
