// Fetch a World Bank snapshot (Phase 6.7): the in-scope indicators for every Caribbean territory the World Bank covers,
// plus each indicator's metadata (which states its licence). Writes one bundle that records, for every request, the
// exact URL, HTTP status, retrieval time, SHA-256 and the body as received. Ingestion (Core) reads only such bundles,
// so what was imported can always be traced back to what was retrieved.
//
//   npx tsx scripts/public-data/fetch-worldbank.mts --out /path/worldbank-snapshot.json
//
// Security: requests go only to the source's allowed hosts (sources.ts); no credentials are used (the API is open);
// one request at a time with a pause, retries with backoff on 429/5xx, a timeout per request.
// Used by .github/workflows/public-data-snapshot.yml because development sessions may not reach the API.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { CARIBBEAN_TERRITORIES, sourceById, WB_INDICATORS } from '../../packages/shared/src/public-data';

const src = sourceById('worldbank.wdi')!;
const out = process.argv[process.argv.indexOf('--out') + 1];
if (!out || process.argv.indexOf('--out') < 0) { console.error('usage: --out <file>'); process.exit(2); }
const FROM = 2000, TO = new Date().getUTCFullYear();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !src.allowedHosts.includes(u.hostname)) throw new Error(`host not allowed for ${src.id}: ${u.hostname}`);
  for (let attempt = 1; ; attempt++) {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 30_000);
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers: { accept: 'application/json', 'user-agent': 'tropos-public-data/1.0' } });
      const body = await res.text();
      if ((res.status === 429 || res.status >= 500) && attempt < 4) { await sleep(1000 * 2 ** attempt); continue; }
      return { url, status: res.status, retrievedAt: new Date().toISOString(), sha256: createHash('sha256').update(body).digest('hex'), body };
    } catch (e) {
      if (attempt >= 4) return { url, status: 0, retrievedAt: new Date().toISOString(), sha256: null, body: null, error: String(e) };
      await sleep(1000 * 2 ** attempt);
    } finally { clearTimeout(t); }
  }
}

const requests: unknown[] = [];
for (const ind of WB_INDICATORS) {
  requests.push(await get(`https://api.worldbank.org/v2/sources/2/series/${ind.code}/metadata?format=json`)); await sleep(250);
  for (const t of CARIBBEAN_TERRITORIES.filter((x) => x.wbCode)) {
    requests.push(await get(`https://api.worldbank.org/v2/country/${t.wbCode}/indicator/${ind.code}?format=json&date=${FROM}:${TO}&per_page=200`));
    await sleep(250);
  }
}
const bundle = { kind: 'tropos.public-data.snapshot', sourceId: src.id, createdAt: new Date().toISOString(), requests };
writeFileSync(out, JSON.stringify(bundle));
const failed = (requests as { status: number }[]).filter((r) => r.status !== 200).length;
console.log(`World Bank snapshot: ${requests.length} requests, ${failed} not HTTP 200 → ${out}`);
