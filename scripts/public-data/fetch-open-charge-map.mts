// Fetch an Open Charge Map snapshot (Phase 6.7.3): public charging listings for registered territories.
//
//   OCM_API_KEY=… npx tsx scripts/public-data/fetch-open-charge-map.mts --out /path/ocm-snapshot.json [--country GD]
//
// NOT YET RUN: no API key exists (none was created; creating one needs the owner's authorisation), and
// api.openchargemap.io was refused by the development environment's egress proxy (6 December 2026). Before the first
// run, read https://openchargemap.org/develop/api and /about/terms and confirm the parameters and field names assumed in
// open-charge-map.ts, how the key is passed, rate limits and attribution.
//
// Key handling: OCM_API_KEY is read from the environment of the machine running this script (never from a file in
// the repository, never from a frontend). It is sent as a request HEADER, so it is not in the URL, the snapshot bundle
// or any log line; this script never prints it. Requests go only to api.openchargemap.io through safeFetch.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { buildOcmUrl, OCM_HOST, safeFetch, territoryByIso2 } from '../../packages/shared/src/public-data';

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const out = arg('--out');
const country = (arg('--country') ?? 'GD').toUpperCase();
if (!out) { console.error('usage: OCM_API_KEY=… --out <file> [--country GD]'); process.exit(2); }
if (!territoryByIso2(country)) { console.error(`${country} is not a registered territory`); process.exit(2); }
const key = process.env.OCM_API_KEY;
if (!key) { console.error('OCM_API_KEY is not set (server-side environment only). Nothing fetched.'); process.exit(2); }
const url = buildOcmUrl({ countryCode: country });
const retrievedAt = new Date().toISOString();
let request: Record<string, unknown>;
try {
  const r = await safeFetch(url, { allowedHosts: [OCM_HOST], timeoutMs: 30_000, maxBytes: 5_000_000, retries: 2, headers: { 'X-API-Key': key, accept: 'application/json', 'user-agent': 'tropos-public-data/1.0' } });
  request = { url, status: r.status, retrievedAt, sha256: createHash('sha256').update(r.body).digest('hex'), body: r.body };
} catch (e) {
  request = { url, status: 0, retrievedAt, sha256: null, body: null, error: (e as Error).message.replaceAll(key, '[redacted]') };
}
writeFileSync(out, JSON.stringify({ kind: 'tropos.public-data.snapshot', sourceId: 'openchargemap', createdAt: new Date().toISOString(), requests: [request] }, null, 1));
console.log(`wrote ${out}: HTTP ${String(request.status)}. This is retrieval only, not ingestion.`);
process.exit(request.status === 200 ? 0 : 1);
