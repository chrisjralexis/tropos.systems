// Energy readings from before migration 0099 (docs/53 §1a): the check only reads, a correction keeps what stood there, and the rule is validated only when nothing is left.
// On PGlite through the functions; with TEST_DATABASE_URL also as the programs that an engineer starts.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { beforeNegativesWereRefused, harness, runtimeTestUrl } from './helpers';
// @ts-expect-error a program without types
import { failure, main, markSuspect, preflight, preflightText, validate } from '../../../scripts/energy-history.mjs';

const SITE = 'esite_harbour_cold', PG = process.env.TEST_DATABASE_URL, TWO = { by: 'usr_energymgr', approvedBy: 'usr_reviewer' };
let h: Awaited<ReturnType<typeof harness>>, q: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>, close = async () => {};
const rows = async (text: string, params: unknown[] = []) => (await q(text, params)).rows;
const all = async () => (await rows(`SELECT md5(string_agg(i::text, '|' ORDER BY energy_site_id, interval_start)) h FROM energy_intervals i`))[0].h;
const rule = async () => (await rows(`SELECT convalidated v FROM pg_constraint WHERE conname='energy_intervals_not_negative'`))[0]?.v;
const at = (iso: string) => rows(`SELECT generation_kwh::float8 g, consumption_kwh::float8 c, grid_export_kwh::float8 e, channel_provenance p, quality FROM energy_intervals WHERE energy_site_id=$1 AND interval_start=$2`, [SITE, iso]);
const program = (args: string[], url: string | undefined = PG) => { const r = spawnSync('node', [path.resolve(import.meta.dirname, '../../../scripts/energy-history.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, DATABASE_URL: url } }); return { code: r.status, out: r.stdout + r.stderr }; };
const why = (p: Promise<unknown>) => p.then(() => 'done', (e) => failure(e));

beforeAll(async () => {
  h = await harness();
  // 10:00: generation −1.5 beside a good consumption of 2. 10:15: generation is not a number and the export is −0.25. 10:30: a good reading. All of them invented.
  await beforeNegativesWereRefused(h, `INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, consumption_kwh, grid_export_kwh, source, quality, provider)
    SELECT tenant_id, id, t::timestamptz, g::numeric, 2, e::numeric, 'reported', 'good', 'csv_import' FROM energy_sites, (VALUES ('2025-03-01T10:00:00Z','-1.5','0'), ('2025-03-01T10:15:00Z','NaN','-0.25'), ('2025-03-01T10:30:00Z','1','0')) v(t, g, e) WHERE id='${SITE}'`);
  if (PG) { const { default: pg } = await import('pg'); const c = new pg.Client({ connectionString: PG }); await c.connect(); q = (t, p) => c.query(t, p); close = () => c.end(); }
  else { const o = await h.owner(); q = (t, p) => o.query(t, p) as never; }
});
afterAll(async () => { await close(); await h.close(); });

describe('energy readings from before the rule', () => {
  it('the check finds each channel with its organisation, facility and days, says no value, and changes nothing', async () => {
    const before = await all(), r = await preflight(q);
    expect(r).toMatchObject({ rule: 'not validated', intervals: 2 });
    expect(r.rows.map((x: any) => [x.organisation, x.site, x.channel, x.negative, x.not_a_number, x.first, x.last])).toEqual([['ten_harbour', SITE, 'generation', 1, 1, '2025-03-01T10:00Z', '2025-03-01T10:15Z'], ['ten_harbour', SITE, 'grid_export', 1, 0, '2025-03-01T10:15Z', '2025-03-01T10:15Z']]);
    expect(preflightText(r)).toContain(`REVIEW  ten_harbour  ${SITE}  generation: 1 below zero, 1 not a number`); expect(preflightText(r)).not.toMatch(/1\.5|0\.25/); expect(await all()).toBe(before);
  });

  it('the check runs in a transaction that cannot write', async () => {
    const said: string[] = []; await preflight((t: string, p?: unknown[]) => { said.push(t); return q(t, p); });
    expect(said[0]).toMatch(/READ ONLY/); expect(said.at(-1)).toBe('COMMIT'); expect(said.filter((t) => /\b(UPDATE|INSERT|DELETE|ALTER)\b/.test(t))).toEqual([]);
  });

  it('the rule is not validated while a reading is left, nor without the word, nor by one person', async () => {
    const before = await all();
    expect(await why(validate(q, { ...TWO, confirm: 'VALIDATE' }))).toMatch(/not clean: 2 interval/); expect(await why(validate(q, TWO))).toMatch(/--confirm VALIDATE/);
    expect(await why(validate(q, { by: TWO.by, approvedBy: TWO.by, confirm: 'VALIDATE' }))).toMatch(/two people/); expect(await rule()).toBe(false); expect(await all()).toBe(before);
  });

  it('a correction does nothing until it is confirmed with the right number, a reason and two accounts', async () => {
    const o = { site: SITE, from: '2025-03-01T10:00:00Z', to: '2025-03-01T11:00:00Z', reason: 'SYNTHETIC: the counter was reversed', ...TWO }, before = await all();
    expect(await markSuspect(q, o)).toEqual({ found: 2, changed: 0 });
    for (const [x, m] of [[{ confirm: true }, /--expect says nothing/], [{ confirm: true, expect: '3' }, /2 interval\(s\) are there/], [{ reason: 'short' }, /--reason/], [{ approvedBy: 'usr_nobody' }, /active account/], [{ approvedBy: TWO.by }, /two people/], [{ from: '2025-03-01' }, /offset/], [{ site: 'x; DROP' }, /--site/]] as const) expect(await why(markSuspect(q, { ...o, ...x }))).toMatch(m);
    expect(await all()).toBe(before); expect(await rows(`SELECT 1 FROM audit_events WHERE action='energy.reading.marked_suspect'`)).toEqual([]);
  });

  it('a correction takes out only the impossible channel and keeps the whole row as it was', async () => {
    const r = await markSuspect(q, { site: SITE, from: '2025-03-01T10:00:00Z', to: '2025-03-01T11:00:00Z', reason: 'SYNTHETIC: the counter was reversed', ...TWO, expect: '2', confirm: true });
    expect(r).toEqual({ found: 2, changed: 2 });
    expect(await at('2025-03-01T10:00:00Z')).toEqual([{ g: null, c: 2, e: 0, quality: 'good', p: { generation: { source: 'reported', quality: 'suspect', provider: 'csv_import' } } }]);
    expect((await at('2025-03-01T10:15:00Z'))[0]).toMatchObject({ g: null, c: 2, e: null, p: { generation: { quality: 'suspect' }, grid_export: { quality: 'suspect' } } }); expect(await at('2025-03-01T10:30:00Z')).toMatchObject([{ g: 1, c: 2, p: {} }]);
    const log = await rows(`SELECT tenant_id, actor_user_id, detail FROM audit_events WHERE action='energy.reading.marked_suspect' ORDER BY id`);
    expect(log.map((x) => [x.tenant_id, x.actor_user_id, x.detail.intervalStart, x.detail.channels, Number(x.detail.original.generation_kwh), x.detail.approvedBy])).toEqual([['ten_harbour', TWO.by, '2025-03-01T10:00:00Z', ['generation'], -1.5, TWO.approvedBy], ['ten_harbour', TWO.by, '2025-03-01T10:15:00Z', ['generation', 'grid_export'], NaN, TWO.approvedBy]]);
    expect(Number(log[1]!.detail.original.grid_export_kwh)).toBe(-0.25);
  });

  it.skipIf(!PG)('as a program: exit codes, no word about the connection, and a login that does not see everything is refused', async () => {
    expect(program(['preflight'])).toMatchObject({ code: 0 }); expect(program(['preflight'], runtimeTestUrl(PG!))).toMatchObject({ code: 2, out: expect.stringMatching(/sees only a part/) });
    const wrong = new URL(PG!); wrong.username = 'nobody_here'; wrong.password = 'hidden-word'; wrong.hostname = '127.0.0.1'; const r = program(['preflight'], wrong.toString()); expect(r.code).toBe(2); expect(r.out).not.toMatch(/nobody_here|hidden-word|127\.0\.0\.1|tropos_test|postgres:/);
    expect(program(['validate', '--by', TWO.by, '--approved-by', TWO.approvedBy, '--confirm', 'yes'])).toMatchObject({ code: 2 });
  });

  it('with nothing left the rule is validated once; the readings are untouched, and it still refuses a new one', async () => {
    expect(preflightText(await preflight(q))).toMatch(/clean/); const before = await all();
    expect(await validate(q, { ...TWO, confirm: 'VALIDATE' })).toEqual({ already: false }); expect(await rule()).toBe(true); expect(await all()).toBe(before);
    expect(await validate(q, { ...TWO, confirm: 'VALIDATE' })).toEqual({ already: true }); expect(await rows(`SELECT actor_user_id a FROM audit_events WHERE action='energy.rule.validated'`)).toEqual([{ a: TWO.by }]);
    await expect(q(`UPDATE energy_intervals SET generation_kwh=-1 WHERE energy_site_id=$1 AND interval_start='2025-03-01T10:30:00Z'`, [SITE])).rejects.toThrow(/not_negative/);
  });

  it('refuses the address of a database as an argument, and says nothing of it', async () => {
    const said: string[] = []; expect(await main(['preflight', 'postgres://somebody:secret@db.example.invalid/x'], {}, (x: string) => said.push(x))).toBe(2); expect(said.join()).not.toMatch(/secret|example/);
    expect(await main(['preflight'], {}, (x: string) => said.push(x))).toBe(2); expect(said.at(-1)).toBe('DATABASE_URL is not set');
    expect(failure(Object.assign(new Error('connect to 10.0.0.1 as owner failed'), { code: 'ECONNREFUSED' }))).toBe('the database could not be asked or refused (ECONNREFUSED). Nothing was changed.');
  });
});
