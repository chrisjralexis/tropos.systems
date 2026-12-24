// C.11B (docs/114 §3): what 1.0.0-rc.4 left behind when a file without a column relabelled that column. The check before an upgrade names the readings whose
// origin cannot be proved, changes nothing and does not stop the upgrade. It names no others. It needs a real PostgreSQL, as the script does.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';

const URL_ = process.env.TEST_DATABASE_URL, SITE = 'esite_harbour_cold', OTHER = 'esite_reap_office';
let h: Awaited<ReturnType<typeof harness>>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const check = () => execFileSync('node', [path.resolve(import.meta.dirname, '../../../scripts/upgrade-preflight.mjs'), URL_!], { encoding: 'utf8' });
const reading = (site: string, at: string, consumption: number | null, marks = '{}') => sys(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, consumption_kwh, source, quality, provider, received_at, channel_provenance)
  SELECT tenant_id, id, $2::timestamptz, 1, $3::numeric, 'reported', 'good', 'csv_import', now(), $4::jsonb FROM energy_sites WHERE id=$1`, [site, at, consumption, marks]);
const imported = (site: string, first: string, last: string, corrected: number, when: string) => sys(`INSERT INTO audit_events (tenant_id, action, category, target_type, target_id, correlation_id, detail, occurred_at)
  SELECT tenant_id, 'energy.import.csv', 'energy', 'energy_site', id, 'synthetic', $2::jsonb, $3::timestamptz FROM energy_sites WHERE id=$1`, [site, JSON.stringify({ first, last, corrected }), when]);

describe.skipIf(!URL_)('readings that an earlier release may have relabelled', () => {
  beforeAll(async () => { h = await harness(); });
  afterAll(async () => { await h.close(); });

  it('nothing was replaced: every origin can be relied on', async () => {
    await reading(SITE, '2025-03-01T12:00:00Z', 1); await imported(SITE, '2025-03-01T00:00:00Z', '2025-03-01T23:45:00Z', 0, '2025-04-01T00:00:00Z');
    expect(check()).toContain('PASS  the origin of every imported reading can be relied on');
  });

  it('names only readings with several channels, in days that a file replaced, before this version; and changes nothing', async () => {
    await reading(SITE, '2025-03-02T12:00:00Z', 1); await reading(SITE, '2025-03-02T12:15:00Z', null); // one channel: its origin is that of the file
    await reading(SITE, '2025-03-02T12:30:00Z', 1, '{"consumption":{"source":"calculated","quality":"good","provider":"csv_import"}}'); await reading(OTHER, '2025-03-02T12:00:00Z', 1);
    await imported(SITE, '2025-03-02T04:00:00Z', '2025-03-03T03:45:00Z', 2, '2025-04-01T00:00:00Z'); await imported(OTHER, '2025-03-02T04:00:00Z', '2025-03-03T03:45:00Z', 2, '2999-01-01T00:00:00Z'); // written by this version: every channel has its own mark
    const before = await sys('SELECT md5(string_agg(i::text, $1 ORDER BY energy_site_id, interval_start)) h FROM energy_intervals i', ['|']), said = check();
    expect(said.split('\n').filter((l) => l.startsWith('NOTE'))).toEqual([expect.stringMatching(new RegExp(`^NOTE  ${SITE}: 1 imported readings from 2025-03-02 to 2025-03-02 whose origin cannot be proved`))]);
    expect(said).toContain('preflight: safe to migrate'); expect(await sys('SELECT md5(string_agg(i::text, $1 ORDER BY energy_site_id, interval_start)) h FROM energy_intervals i', ['|'])).toEqual(before);
  });
});
