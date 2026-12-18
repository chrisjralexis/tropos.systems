// Fetch a NASA POWER snapshot (Phase 6.7.3): long-term monthly climatology for every registered point (nasa-power.ts)
// and the registered parameters. Writes one bundle recording, for every request, the URL, HTTP status, retrieval
// time, SHA-256 and body as received; Core ingests only such bundles (npm run public-data:ingest).
//
//   npx tsx scripts/public-data/fetch-nasa-power.mts --out /path/nasa-power-snapshot.json
//
// NOT YET RUN: power.larc.nasa.gov was refused by the development environment's egress proxy (6 December 2026).
// Before the first live run, read https://power.larc.nasa.gov/docs/services/ and /docs/referencing/ and confirm the
// endpoint, parameter names, units, fill value and request limits assumed in nasa-power.ts; the parser refuses
// responses whose units differ, so a wrong assumption fails instead of storing mislabelled values.
//
// Security: requests are built only from registered points and parameters (no user input), sent through safeFetch
// (HTTPS, host allowlist, no redirects, 30 s timeout, 2 MB limit, at most 3 attempts), one at a time with a pause.
// No API key is needed or sent. Ingestion still refuses the data until the source's licence review is recorded.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { buildPowerUrl, POWER_PARAMETERS, POWER_POINTS, safeFetch, sourceById } from '../../packages/shared/src/public-data';

const src = sourceById('nasa.power')!;
const i = process.argv.indexOf('--out');
const out = i > 0 ? process.argv[i + 1] : undefined;
if (!out) { console.error('usage: --out <file>'); process.exit(2); }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const requests: unknown[] = [];
for (const p of POWER_POINTS) {
  const url = buildPowerUrl({ temporal: 'climatology', pointId: p.id, parameters: POWER_PARAMETERS.map((x) => x.code) });
  const retrievedAt = new Date().toISOString();
  try {
    const r = await safeFetch(url, { allowedHosts: src.allowedHosts, timeoutMs: 30_000, maxBytes: 2_000_000, retries: 2, headers: { accept: 'application/json', 'user-agent': 'tropos-public-data/1.0' } });
    requests.push({ url, status: r.status, retrievedAt, sha256: createHash('sha256').update(r.body).digest('hex'), body: r.body });
  } catch (e) {
    requests.push({ url, status: 0, retrievedAt, sha256: null, body: null, error: (e as Error).message });
  }
  await sleep(1000);
}
writeFileSync(out, JSON.stringify({ kind: 'tropos.public-data.snapshot', sourceId: src.id, createdAt: new Date().toISOString(), requests }, null, 1));
const ok = requests.filter((r) => (r as { status: number }).status === 200).length;
console.log(`wrote ${out}: ${requests.length} requests, ${ok} HTTP 200. This is retrieval only, not ingestion.`);
process.exit(ok === requests.length ? 0 : 1);
