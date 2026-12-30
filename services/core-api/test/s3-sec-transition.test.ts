// Independent security review of stage 3: Tropos Transition as evidence. What each role can learn, and what it is told about others.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PERIOD_QUESTIONS } from '@tropos/shared';
import { TRANSITION_DATASETS } from '@tropos/shared/fixtures';
import { U } from './helpers';
import { bench3, type Bench } from './s3-bench';

const T = (x: string) => `transition.${x}@example.invalid`, GD = 'transition.periods:GD', Q = PERIOD_QUESTIONS; let b: Bench;
beforeAll(async () => { b = await bench3({ AI_PROVIDER: 'mock', AUTH_RATE_LIMIT_PER_MIN: '60' }); await b.budget('transition'); await b.replaced('GD'); /* CHANGED after the correction: a model is asked only where there is a choice */ }, 60_000); afterAll(async () => { await b.h.close(); });
const member = async (id: string, roles: [string, string][]) => { const as = `${id.replace(/_/g, '.')}@example.invalid`; await b.sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC',false)`, [id, as]); for (const [agency, role] of roles) await b.sys(`INSERT INTO transition_members (user_id, jurisdiction, agency_id, role) VALUES ($1,'GD',$2,$3)`, [id, agency, role]); return as; };
const submitEv = async (year: string) => { const f = TRANSITION_DATASETS.find((d) => d.id === 'tds_gd_ev_2025')! as any; const r = await b.h.req('POST', '/v1/transition/submissions', { as: T('stats-data'), body: { jurisdiction: 'GD', agencyId: 'tag_gd_stats', kind: 'ev', title: `Vehicles ${year} (synthetic)`, period: year, sourceStatement: 'SYNTHETIC test file for the review', csv: f.csv.replaceAll('2025', year), synthetic: true } }); expect(r.status, JSON.stringify(r.json)).toBe(201); return r.json.id as string; };

describe('what is said of an institution', () => {
  it('a submission in review: its agency and the reviewers hear of it, a viewer and another agency do not', async () => {
    const before = await b.said(GD, T('viewer')), other = await b.said(GD, T('contributor')), id = await submitEv('2024');
    expect((await b.said(GD, T('viewer'))).statements).toEqual(before.statements); expect((await b.said(GD, T('contributor'))).statements).toEqual(other.statements); expect((await b.said(GD, T('regulator-data'))).text('value:review:late')).toBeNull();
    expect((await b.said(GD, T('stats-data'))).text('value:review:late')).toMatch(/electric vehicles 2024/); expect((await b.said(GD, T('reviewer'))).text('value:review:late')).toMatch(/electric vehicles 2024/);
    // was FINDING 6: sent back for a correction is not "not submitted". Whoever reads this sentence can see the submission.
    expect((await b.h.req('POST', `/v1/transition/submissions/${id}/decision`, { as: T('reviewer'), body: { action: 'return', note: 'SYNTHETIC: a figure is missing' } })).status).toBe(200);
    const late = (await b.said(GD, T('reviewer'))).text('value:overdue')!; expect(late).toMatch(/^Past the deadline and not submitted: /); expect(late).not.toMatch(/electric vehicles 2024/);
  });
});

describe('a role that changes while the assistant works', () => {
  const during = async (as: string, change: () => Promise<unknown>, q: string = Q[0]) => { const real = b.h.deps.aiProvider!; let sent = 0; b.h.deps.aiProvider = { ...real, complete: async (r, s) => { sent++; await change(); return real.complete(r, s); } } as typeof real; try { const r = await b.ask(GD, q, as); expect(sent).toBe(1); return r; } finally { b.h.deps.aiProvider = real; } };
  it('a reviewer who becomes a viewer gets what a viewer gets', async () => {
    await submitEv('2023'); const as = await member('usr_sec_rev', [['tag_gd_regulator', 'reviewer']]); expect((await b.said(GD, as)).text('value:review')).not.toBeNull();
    const r = await during(as, () => b.sys(`UPDATE transition_members SET role='viewer' WHERE user_id='usr_sec_rev'`)); expect(r.status).toBe(200); expect(r.json.by).toBe('tropos'); expect(JSON.stringify(r.json)).not.toMatch(/that you can see|in review|not submitted/);
  });
  it('somebody who is no member any more gets nothing, and not from the cache either', async () => {
    const as = await member('usr_sec_gone', [['tag_gd_stats', 'viewer']]), as2 = await member('usr_sec_same', [['tag_gd_stats', 'viewer']]); b.h.advance(11 * 60_000);
    const r = await during(as, () => b.sys(`DELETE FROM transition_members WHERE user_id='usr_sec_gone'`)); expect(r.status).toBe(403); expect(JSON.stringify(r.json)).not.toMatch(/published|statements/);
    expect((await b.ask(GD, Q[0], as)).status).toBe(404); expect((await b.ask(GD, Q[0], as2)).status).toBe(200);
  });
});

describe('the cache', () => {
  it('the choice kept for one person is only used for somebody who gets the very same statements', async () => {
    const one = await member('usr_sec_c1', [['tag_gd_stats', 'viewer']]), two = await member('usr_sec_c2', [['tag_gd_ministry', 'viewer']]), rev = await member('usr_sec_c3', [['tag_gd_regulator', 'reviewer']]); b.h.advance(11 * 60_000);
    const a = await b.ask(GD, Q[0], one), c = await b.ask(GD, Q[0], two), r = await b.ask(GD, Q[0], rev); expect(a.json.ai).toMatchObject({ status: 'ok', cached: false }); expect(c.json.ai).toMatchObject({ status: 'ok', cached: true }); expect(r.json.ai.cached).not.toBe(true);
    const own = new Set((await b.said(GD, two)).statements.map((x) => x.id)); expect(c.json.statements.every((x: any) => own.has(x.id))).toBe(true); expect(JSON.stringify([a.json, c.json])).not.toMatch(/that you can see|not submitted/);
  });
});

describe('who else', () => {
  it('a member who is also a commercial user: neither side gives a right to the other', async () => {
    const as = await member('usr_sec_both', [['tag_gd_stats', 'viewer']]); await b.person('usr_sec_both', 'ten_reap', 'charge_operator');
    expect((await b.open(GD, as)).status).toBe(200); expect((await b.open('operations.chargers:ten_reap', as)).status).toBe(200); for (const no of ['transition.periods:BB', 'operations.chargers:ten_greenpwr', 'core.work:platform']) expect((await b.open(no, as)).status, no).toBe(404);
    expect(JSON.stringify(await b.said(GD, as))).not.toMatch(/ten_|chg_/);
  });
  it('regional staff alone: nothing, in any spelling; a country in small letters is no country', async () => { for (const ref of [GD, 'transition.periods:gd', 'transition.periods:regional', 'transition.periods:tag_regional', 'transition.periods:XX', 'transition.periods:GDX']) expect((await b.open(ref, T('regional'))).status, ref).toBe(404); expect((await b.open('transition.periods:gd', T('viewer'))).status).toBe(404); });
  it('a real submission can never lie beside synthetic data, so "synthetic" is true of all that is said', async () => {
    await expect(b.sys(`INSERT INTO transition_datasets (id,jurisdiction,agency_id,kind,title,period_label,methodology_version,series_key,version,state,synthetic,source_statement,submitted_by) VALUES ('tds_sec','GD','tag_gd_stats','ev','x','2022','r','GD|ev|2022',1,'submitted',false,'x','usr_tr_contrib_stats')`)).rejects.toThrow(/demonstration/);
  });
  it('opening and asking change nothing but the use of the assistant', async () => {
    await b.h.token(T('viewer')); await b.h.token(U.driver); const all = async () => (await b.sys(`SELECT (SELECT md5(string_agg(d::text,'|' ORDER BY id)) FROM transition_datasets d) a, (SELECT count(*)::int FROM transition_reviews) b, (SELECT count(*)::int FROM audit_events WHERE action <> 'ai.request') c, (SELECT count(*)::int FROM jobs) d`))[0], before = await all();
    await b.open(GD, T('viewer')); for (const q of Q) await b.ask(GD, q, T('viewer')); await b.open(GD, U.driver); expect(await all()).toEqual(before);
  });
});

describe('the cost of a country', () => {
  it('thirty years, every month reported: still an answer within a second or two', async () => {
    const one = async () => { const t = performance.now(); expect((await b.open(GD, T('viewer'))).status).toBe(200); return Math.round(performance.now() - t); }; await one(); const seeded = await one(); if (b.h.deps.db.kind !== 'pglite') return; // the rules of the tables are set aside for this set-up only: needs the owner of the server
    await b.h.deps.db.sys(async (q) => { await q.query('SET LOCAL session_replication_role = replica');
      await q.query(`INSERT INTO transition_datasets (id,jurisdiction,agency_id,kind,title,period_label,methodology_version,series_key,version,state,synthetic,source_statement,submitted_by) SELECT 'tds_sec_' || y || '_' || m, 'GD', agency_id, kind, title, y || '-' || lpad(m::text, 2, '0'), methodology_version, 'GD|generation|' || y || '-' || lpad(m::text, 2, '0'), 1, 'published', true, 'x', submitted_by FROM transition_datasets, generate_series(1994, 2022) y, generate_series(1, 12) m WHERE id=(SELECT id FROM transition_datasets WHERE jurisdiction='GD' AND kind='generation' AND period_label='2025-06' AND state='published')`);
      await q.query(`INSERT INTO transition_observations (dataset_id,jurisdiction,system_id,period_label,metric,technology,value,data_status,coverage) SELECT 'tds_sec_' || y || '_' || m, 'GD', o.system_id, y || '-' || lpad(m::text, 2, '0'), o.metric, o.technology, o.value, o.data_status, o.coverage FROM transition_observations o, generate_series(1994, 2022) y, generate_series(1, 12) m WHERE o.dataset_id=(SELECT id FROM transition_datasets WHERE jurisdiction='GD' AND kind='generation' AND period_label='2025-06' AND state='published')`); });
    const long = await one(); console.log(`GD as seeded ${seeded} ms, with 29 years of months more ${long} ms`); expect(long).toBeLessThan(2500);
  });
});
