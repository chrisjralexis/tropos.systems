#!/usr/bin/env node
// C.10.8, rehearsal only: what a few people do at the same time, through the public hosts, while something is restarted or stopped.
// Reads, a report, a CSV import and an upload with its key, and the renewal of a session. Paced below the limits that Tropos has
// for one address and one person: a limit is not relaxed for a test, and an answer 429 is counted apart from a failure.
//   LOAD_SECONDS LOAD_DOMAIN LOAD_TOKENS (JSON: [{ token, site }]) → one JSON line with counts, the failures and the longest gap
const E = process.env, seconds = Number(E.LOAD_SECONDS ?? 60), ops = `https://operations.${E.LOAD_DOMAIN}`, people = JSON.parse(E.LOAD_TOKENS), t0 = Date.now(), end = t0 + seconds * 1000;
const n = {}, failures = [], ok = []; let limited = 0;
const hit = async (kind, p, o = {}, good = (s) => s < 400) => {
  const t = Date.now(); let status, why = '';
  try { const r = await fetch(`${ops}${p}`, { ...o, signal: AbortSignal.timeout(20_000) }); status = r.status; const b = await r.text(); if (!good(status)) why = b.slice(0, 120); } catch (e) { status = 0; why = e.cause?.code ?? e.message; }
  if (status === 429) { limited++; return; }
  const k = (n[kind] ??= { requests: 0, failed: 0, slowest: 0 }); k.requests++; k.slowest = Math.max(k.slowest, Date.now() - t);
  if (good(status)) ok.push(Date.now()); else { k.failed++; failures.push({ at: Math.round((t - t0) / 1000), kind, status, why }); }
};
let day = 0; const csv = () => { const d = new Date(Date.UTC(2025, 0, 1) + (day++ % 300) * 86_400_000).toISOString().slice(0, 10); return ['timestamp,generation_kwh', ...Array.from({ length: 96 }, (_, i) => `${d} ${String(i >> 2).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')},${(i >= 24 && i < 72 ? 1.5 : 0).toFixed(2)}`)].join('\n') + '\n'; };
const work = people.flatMap(({ token, site }) => { const h = { authorization: `Bearer ${token}` }; return [
  [800, () => hit('list of facilities', '/api/v1/energy/sites', { headers: h })], [1000, () => hit('facility', `/api/v1/energy/sites/${site}?bucket=hour`, { headers: h })],
  [2500, () => hit('report', `/api/v1/energy/sites/${site}/report`, { headers: h })], [3000, () => hit('import', `/api/v1/energy/sites/${site}/import?interval=15&mode=interval`, { method: 'POST', headers: { ...h, 'content-type': 'text/csv' }, body: csv() })],
  [6000, () => hit('upload', `/api/v1/documents/upload?ownerType=energy_site&ownerId=${site}&kind=commissioning_report`, { method: 'POST', headers: { ...h, 'content-type': 'application/pdf', 'x-filename': 'load.pdf', 'idempotency-key': `load-${Math.random().toString(36).slice(2)}` }, body: `%PDF-1.4\n% SYNTHETIC ${Math.random()}\n%%EOF\n` })],
  [2000, () => hit('page', '/')]]; });
await Promise.all(work.map(async ([every, f]) => { await new Promise((r) => setTimeout(r, Math.random() * every)); while (Date.now() < end) { const t = Date.now(); await f(); await new Promise((r) => setTimeout(r, Math.max(0, every - (Date.now() - t)))); } }));
ok.sort((a, b) => a - b); const gap = Math.max(0, ...ok.slice(1).map((t, i) => t - ok[i]));
console.log(JSON.stringify({ seconds, requests: Object.values(n).reduce((a, k) => a + k.requests, 0), failed: failures.length, limited, longestGapMs: gap, kinds: n, failures: failures.slice(0, 20) }));
