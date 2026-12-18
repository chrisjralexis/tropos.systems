// Phase 6.7.3 finding A, restoration: the version decision depends only on rows in the database (observations,
// their confirmations and the runs), so a database restored from a logical backup decides exactly as the original.
// Two embedded databases stand in for "production" and "restored copy". The PostgreSQL drill (scripts/backup-drill.mjs,
// pg_dump/pg_restore) covers the physical path and counts confirmations in scripts/backup-verify.mjs.
// SYNTHETIC data only (dataset versions in 2099).
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ingestWorldBankBundle, syncRegister } from '../src/services/public-data';
import { harness } from './helpers';

const at = '2099-02-01T00:00:00.000Z';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const I = 'EG.ELC.ACCS.ZS';
const withBody = (url: string, body: string) => ({ url, status: 200, retrievedAt: at, sha256: sha(body), body });
const meta = withBody(`https://api.worldbank.org/v2/sources/2/series/${I}/metadata?format=json`, JSON.stringify({ page: 1, source: [{ id: '2', concept: [{ id: 'Series', variable: [{ id: I, metatype: [{ id: 'License_Type', value: 'CC BY-4.0' }, { id: 'Source', value: 'Synthetic statistics office (fixture)' }] }] }] }] }));
const resp = (version: string, value: number) => withBody(`https://api.worldbank.org/v2/country/GD/indicator/${I}?format=json&date=2000:2099&per_page=200`, JSON.stringify([
  { page: 1, pages: 1, per_page: 200, total: 1, sourceid: '2', lastupdated: version },
  [{ indicator: { id: I, value: I }, country: { id: 'GD', value: 'GD' }, countryiso3code: '', date: '2079', value, unit: '', obs_status: '', decimal: 1 }]]));
const bundle = (version: string, value: number) => ({ kind: 'tropos.public-data.snapshot', sourceId: 'worldbank.wdi', createdAt: at, requests: [meta, resp(version, value)] });

const cell = (x: unknown) => (x !== null && typeof x === 'object' && !(x instanceof Date) && !Array.isArray(x) ? JSON.stringify(x) : x);

// Two harnesses on one shared PostgreSQL database would drop each other's schema, so this case runs on PGlite.
describe.skipIf(!!process.env.TEST_DATABASE_URL)('Phase 6.7.3: version integrity survives backup and restore', () => {
  it('a restored database still refuses a late, older snapshot that the original had out-dated by a confirmation', async () => {
    const src = await harness();
    const dst = await harness();
    try {
      const ing = (h: typeof src, v: string, x: number) => h.deps.db.sys((q) => ingestWorldBankBundle(q, bundle(v, x), { mode: 'fixture' }));
      await ing(src, '2099-01-01', 70);
      await ing(src, '2099-03-01', 70); // recorded as a confirmation only
      // Logical backup of the public-data tables, restored in dependency order with ids preserved.
      const dump = await src.deps.db.sys(async (q) => ({
        ind: (await q.query<any>(`SELECT * FROM public_indicators WHERE source_id='worldbank.wdi'`)).rows,
        runs: (await q.query<any>(`SELECT * FROM public_ingestion_runs ORDER BY id`)).rows,
        obs: (await q.query<any>(`SELECT * FROM public_observations ORDER BY id DESC`)).rows,
        conf: (await q.query<any>(`SELECT * FROM public_observation_confirmations`)).rows,
      }));
      expect(dump.conf).toHaveLength(1);
      await dst.deps.db.sys(async (q) => {
        const put = async (table: string, rows: any[]) => {
          for (const r of rows) {
            const cols = Object.keys(r);
            const params = cols.map((_, i) => '$' + String(i + 1)).join(',');
            await q.query(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${params})`, cols.map((c) => cell(r[c])));
          }
        };
        await syncRegister(q); // a restore carries the register rows too
        for (const i of dump.ind) {
          await q.query(`UPDATE public_indicators SET licence_status=$1, licence_name=$2, customer_visible=$3 WHERE source_id=$4 AND code=$5`, [i.licence_status, i.licence_name, i.customer_visible, i.source_id, i.code]);
        }
        await put('public_ingestion_runs', dump.runs);
        await put('public_observations', dump.obs);
        await put('public_observation_confirmations', dump.conf);
        await q.query(`SELECT setval(pg_get_serial_sequence('public_ingestion_runs','id'), (SELECT max(id) FROM public_ingestion_runs))`);
        await q.query(`SELECT setval(pg_get_serial_sequence('public_observations','id'), (SELECT max(id) FROM public_observations))`);
      });
      const late = await ing(dst, '2099-02-01', 88);
      expect(late).toMatchObject({ older: 1, revised: 0, inserted: 0 });
      const cur = await dst.deps.db.sys((q) => q.query<any>(`SELECT value::text AS v FROM public_observations WHERE territory='GD' AND period='2079' AND superseded_by IS NULL`));
      expect(cur.rows).toEqual([{ v: '70' }]);
    } finally {
      await src.close();
      await dst.close();
    }
  });
});
