#!/usr/bin/env node
// C.9.2.8: longer, MIXED synthetic workload against a running Tropos API (local rehearsal stack; never production).
// Concurrent workers, each looping one kind of work:
//   portfolio  GET portfolio and site detail (hourly buckets)             — concurrent portfolio access
//   ingest     POST a day of 15-minute intervals as CSV to one site       — telemetry ingestion (real writes)
//   report     GET the site report                                        — report generation
//   upload     POST a small PDF through malware scanning                  — document uploads
//   failing    POST CSMS frames with an invalid token                     — integration failures (must be refused)
// Every 5 s it prints a timeline bucket (requests, errors, p95) so disruptions (API restart, database pause) injected
// from outside show up as an error window and a recovery time. Tokens come from the environment (OIDC rehearsal):
//   LOAD_TOKEN_ENERGY=… LOAD_ENERGY_SITE=esite_… node scripts/load-mixed.mjs http://127.0.0.1:4000 300 > out.json
const base = process.argv[2] ?? 'http://127.0.0.1:4000';
const seconds = Number(process.argv[3] ?? 300);
const tok = process.env.LOAD_TOKEN_ENERGY, site = process.env.LOAD_ENERGY_SITE;
if (!tok || !site) { console.error('LOAD_TOKEN_ENERGY and LOAD_ENERGY_SITE are required'); process.exit(2); }
const H = { authorization: `Bearer ${tok}` };
const t0 = Date.now(), end = t0 + seconds * 1000;
const stats = {}, timeline = [];
let bucket = { t: 0, n: 0, err: 0, lat: [] };
const rec = (kind, ms, status, okFn) => {
  const s = (stats[kind] ??= { lat: [], codes: {}, err: 0 });
  s.lat.push(ms); s.codes[status] = (s.codes[status] ?? 0) + 1;
  const ok = okFn(status); if (!ok) s.err++;
  bucket.n++; bucket.lat.push(ms); if (!ok) bucket.err++;
};
const timed = async (kind, fn, okFn = (s) => s >= 200 && s < 300) => {
  const t = performance.now(); let status = -1;
  try { const r = await fn(); status = r.status; await r.arrayBuffer(); } catch { status = -1; }
  rec(kind, performance.now() - t, status, okFn);
};
let day = 0;
const csvDay = () => {
  const d = new Date(Date.UTC(2025, 0, 1) + (day++ % 300) * 86_400_000).toISOString().slice(0, 10);
  const rows = ['timestamp,generation_kwh'];
  for (let i = 0; i < 96; i++) { const h = Math.floor(i / 4), m = (i % 4) * 15; rows.push(`${d} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')},${h >= 6 && h < 18 ? (Math.sin(((h - 6) / 12) * Math.PI) * 10).toFixed(2) : 0}`); }
  return rows.join('\n') + '\n';
};
const pdf = (n) => new TextEncoder().encode(`%PDF-1.4\n% Tropos load test document ${n} ${Date.now()}\n`);
const KINDS = {
  portfolio: [6, async () => { await timed('portfolio', () => fetch(`${base}/v1/energy/sites`, { headers: H })); await timed('site-detail', () => fetch(`${base}/v1/energy/sites/${site}?bucket=hour`, { headers: H })); }],
  ingest: [2, () => timed('ingest', () => fetch(`${base}/v1/energy/sites/${site}/import?interval=15&mode=interval`, { method: 'POST', headers: { ...H, 'content-type': 'text/csv' }, body: csvDay() }))],
  report: [2, () => timed('report', () => fetch(`${base}/v1/energy/sites/${site}/report`, { headers: H }))],
  upload: [1, () => timed('upload', () => fetch(`${base}/v1/documents/upload?ownerType=energy_site&ownerId=${site}&kind=commissioning_report`, { method: 'POST', headers: { ...H, 'content-type': 'application/pdf', 'x-filename': 'load.pdf' }, body: pdf(Math.random()) }))],
  failing: [1, () => timed('integration-failure', () => fetch(`${base}/v1/csms/citrineos/frames/not-a-valid-token-${'x'.repeat(24)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }), (s) => s >= 400 && s < 500)],
};
const ticker = setInterval(() => { timeline.push(summarise(bucket)); bucket = { t: Math.round((Date.now() - t0) / 1000), n: 0, err: 0, lat: [] }; }, 5000);
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]) : null; };
function summarise(b) { return { t: b.t, requests: b.n, errors: b.err, p95: pct(b.lat, 95) }; }
await Promise.all(Object.values(KINDS).flatMap(([n, fn]) => Array.from({ length: n }, async () => { while (Date.now() < end) await fn(); })));
clearInterval(ticker); timeline.push(summarise(bucket));
const out = { base, seconds, kinds: Object.fromEntries(Object.entries(stats).map(([k, s]) => [k, { requests: s.lat.length, errors: s.err, p50: pct(s.lat, 50), p95: pct(s.lat, 95), p99: pct(s.lat, 99), codes: s.codes }])), timeline };
const all = Object.values(stats);
out.total = { requests: all.reduce((a, s) => a + s.lat.length, 0), errors: all.reduce((a, s) => a + s.err, 0) };
out.total.rps = +(out.total.requests / seconds).toFixed(1);
console.log(JSON.stringify(out, null, 1));
