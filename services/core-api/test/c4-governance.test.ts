// Phase C.4.3: the institutional journey end to end, and negative cases not covered by transition*.test.ts.
// SYNTHETIC data only; no real institution, agreement or access is implied.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GENERATION_TECH } from '@tropos/shared';
import { harness, U } from './helpers';

const T = { contrib: 'transition.contributor@example.invalid', review: 'transition.reviewer@example.invalid', publish: 'transition.publisher@example.invalid',
  viewer: 'transition.viewer@example.invalid', xa: 'transition.islanda@example.invalid', regional: 'transition.regional@example.invalid' };
const G = 'system_id,period,metric,technology,value,data_status,note';
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const SYSTEMS = ['GD-MAIN', 'GD-CARRIACOU', 'GD-PM'];
/** A complete generation file for one period: every technology declared for every system. */
const fullGen = (period: string, note = '') => [`${G},coverage`, ...SYSTEMS.flatMap((s) => (GENERATION_TECH as readonly string[]).map((t) =>
  t === 'diesel' ? `${s},${period},generation_mwh,diesel,1000,reported,${note.includes(',') ? `"${note.replace(/"/g, '""')}"` : note},complete`
  : t === 'solar_utility' ? `${s},${period},generation_mwh,solar_utility,100,measured,,complete` : `${s},${period},generation_mwh,${t},,reported,,not_applicable`))].join('\n');
const sub = (body: Record<string, unknown>, as = T.contrib) => h.req('POST', '/v1/transition/submissions', { as, body: { jurisdiction: 'GD', agencyId: 'tag_gd_utility', kind: 'generation', sourceStatement: 'Utility returns (synthetic C.4 test)', synthetic: true, ...body } });
const dec = (id: string, as: string, action: string, note?: string) => h.req('POST', `/v1/transition/submissions/${id}/decision`, { as, body: { action, note } });

describe('C.4.3 institutional journey (synthetic)', () => {
  let id = '';
  it('template → preview with problems → corrected preview → submit → return → corrected version → review → approve → publish → report and evidence', async () => {
    const tpl = await h.req('GET', '/v1/transition/jurisdictions/GD/templates/generation?period=2027-01', { as: T.contrib });
    expect(tpl.status).toBe(200);
    // Duplicate and contradictory rows are reported in the preview and nothing is stored.
    const dup = `${fullGen('2027-01')}\nGD-MAIN,2027-01,generation_mwh,diesel,900,reported,,complete`;
    const pv = await h.req('POST', '/v1/transition/submissions/preview', { as: T.contrib, body: { jurisdiction: 'GD', kind: 'generation', period: '2027-01', csv: dup, synthetic: true } });
    expect(pv.status).toBe(200);
    expect(pv.json.ok).toBe(false);
    expect(JSON.stringify(pv.json.issues)).toMatch(/duplicate|more than once|repeated/i);
    const clean = await h.req('POST', '/v1/transition/submissions/preview', { as: T.contrib, body: { jurisdiction: 'GD', kind: 'generation', period: '2027-01', csv: fullGen('2027-01'), synthetic: true } });
    expect(clean.json.ok).toBe(true);
    // Submit; a reviewer returns it with a note; the contributor submits a corrected version (a new version, not an edit).
    const s1 = await sub({ period: '2027-01', title: 'Generation January 2027 (synthetic C.4)', csv: fullGen('2027-01') });
    expect(s1.status).toBe(201);
    expect((await dec(s1.json.id, T.review, 'return')).status).toBe(400); // a return needs a note
    expect((await dec(s1.json.id, T.review, 'return', 'Carriacou diesel looks high; please confirm')).json.state).toBe('returned');
    const s2 = await sub({ period: '2027-01', title: 'Generation January 2027, corrected (synthetic C.4)', csv: fullGen('2027-01') });
    expect(s2.json.version).toBeGreaterThan(s1.json.version);
    id = s2.json.id;
    expect((await dec(id, T.review, 'review')).json.state).toBe('reviewed');
    expect((await dec(id, T.publish, 'approve')).json.state).toBe('approved');
    const pub = await dec(id, T.publish, 'publish');
    expect(pub.json).toMatchObject({ state: 'published', manifestSha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    // Report and evidence package for the period; the evidence names the release and its manifest.
    const rep = await h.req('GET', '/v1/transition/jurisdictions/GD/report?period=2027-01', { as: T.viewer });
    expect(rep.status).toBe(200);
    const ev = await h.req('GET', '/v1/transition/jurisdictions/GD/report?period=2027-01&format=evidence', { as: T.viewer });
    expect(ev.status).toBe(200);
    expect(JSON.stringify(ev.json)).toContain(pub.json.manifestSha256);
    // The returned version stays in history and was never published.
    expect((await h.req('GET', `/v1/transition/submissions/${s1.json.id}`, { as: T.contrib })).json.state).toBe('returned');
  });

  it('a retried decision is refused (409) and never applied twice; the history has one entry per transition', async () => {
    expect((await dec(id, T.publish, 'publish')).status).toBe(409);
    const d = (await h.req('GET', `/v1/transition/submissions/${id}`, { as: T.viewer })).json;
    expect(d.history.filter((x: any) => x.to === 'published')).toHaveLength(1);
  });

  it('simultaneous approvals (and approve racing publish) leave exactly one transition each', async () => {
    const s = await sub({ period: '2027-02', title: 'Generation February 2027 (synthetic C.4)', csv: fullGen('2027-02') });
    await dec(s.json.id, T.review, 'review');
    const results = await Promise.all([dec(s.json.id, T.publish, 'approve'), dec(s.json.id, T.publish, 'approve'), dec(s.json.id, T.publish, 'publish')]);
    const codes = results.map((r) => r.status);
    expect(codes.filter((c) => c === 200).length).toBeGreaterThanOrEqual(1);
    expect(codes.every((c) => c === 200 || c === 409)).toBe(true);
    // C.9V: read as the publisher, who sees every state. If the publish request is processed before the approvals it is
    // correctly refused (409) and the submission stays approved and unpublished, which a viewer may not see (404): reading
    // as the viewer made this test fail on that legitimate ordering (CI run 50070438332). Assertions unchanged.
    const hist = (await h.req('GET', `/v1/transition/submissions/${s.json.id}`, { as: T.publish })).json.history.map((x: any) => x.to);
    expect(hist.filter((x: string) => x === 'approved')).toHaveLength(1);
    expect(hist.filter((x: string) => x === 'published').length).toBeLessThanOrEqual(1);
  });

  it('formula-like text in a submitted note is stored as text and neutralised in every CSV export', async () => {
    const s = await sub({ period: '2027-03', title: 'Generation March 2027 (synthetic C.4)', csv: fullGen('2027-03', '"=HYPERLINK(""http://x.invalid"")"') }); // as a spreadsheet writes it
    expect(s.status).toBe(201);
    // C.10.8A: the remark is there as it was written. Until then no note on an observation was stored at all, and this test did not see it.
    const kept = await h.req('GET', `/v1/transition/submissions/${s.json.id}`, { as: T.review }); expect(kept.json.rows.map((x: any) => x.note).filter(Boolean)).toContain('=HYPERLINK("http://x.invalid")');
    await dec(s.json.id, T.review, 'review'); await dec(s.json.id, T.publish, 'approve'); await dec(s.json.id, T.publish, 'publish');
    for (const path of ['/v1/transition/jurisdictions/GD/report?period=2027-03&format=csv', '/v1/transition/jurisdictions/GD/series?granularity=monthly&from=2027-01&to=2027-03&format=csv']) {
      const csv = String((await h.req('GET', path, { as: T.viewer })).json);
      expect(csv, path).not.toMatch(/(^|,)=HYPERLINK/m);
    }
  });

  it('GOV-01 REPRODUCED: a file over 64 KB but within the documented 2 MB CSV limit is accepted; above 2 MB is a clear refusal', async () => {
    const pv = (csv: string) => h.req('POST', '/v1/transition/submissions/preview', { as: T.contrib, body: { jurisdiction: 'GD', kind: 'generation', period: '2027-04', csv, synthetic: true } });
    // ~100 KB: a complete file plus long free-text notes. Before C.4: 400 "request body too large" from a 64 KB limit.
    const padded = `${fullGen('2027-04')}\n${Array.from({ length: 25 }, () => `GD-MAIN,2027-04,diesel_litres,diesel,10,reported,${'n'.repeat(4000)},complete`).join('\n')}`;
    expect(JSON.stringify(padded).length).toBeGreaterThan(64 * 1024);
    const ok = await pv(padded);
    expect(ok.status, JSON.stringify(ok.json).slice(0, 200)).toBe(200); // validated (issues, if any, are per row), not refused in transport
    const tooBig = await pv('x'.repeat(2_100_000));
    expect(tooBig.status).toBe(400);
    expect(tooBig.json.error.details).toEqual([{ path: 'csv', message: 'CSV file larger than 2 MB; split it by period or agency' }]);
    const wayTooBig = await pv('x'.repeat(5_000_000));
    expect(wayTooBig.status).toBe(422);
    expect(wayTooBig.json.error.message).toMatch(/larger than 2 MB/);
  });

  it('commercial users, other countries and regional analysts cannot submit or decide', async () => {
    for (const as of [U.operator, U.energyMgr, T.xa, T.regional]) {
      expect((await sub({ period: '2027-05', title: 'Attempt (synthetic C.4)', csv: fullGen('2027-05') }, as)).status, as).toBeGreaterThanOrEqual(403);
      expect((await dec(id, as, 'review')).status, as).toBeGreaterThanOrEqual(403);
    }
  });

  it('a regional analyst sees only published, opted-in data; after an opt-out the country leaves the comparison at once', async () => {
    const before = await h.req('GET', '/v1/transition/regional?period=2025', { as: T.regional });
    expect(before.json.jurisdictions.find((j: any) => j.jurisdiction === 'GD').included).toBe(true);
    expect((await h.req('POST', '/v1/transition/jurisdictions/GD/sharing', { as: T.publish, body: { optIn: false, reason: 'C.4 test: opt-out' } })).status).toBe(200);
    const after = await h.req('GET', '/v1/transition/regional?period=2025', { as: T.regional });
    expect(after.json.jurisdictions.find((j: any) => j.jurisdiction === 'GD')).toMatchObject({ included: false });
    expect(JSON.stringify(after.json)).not.toMatch(/GD-MAIN|GD-CARRIACOU/);
    expect((await h.req('POST', '/v1/transition/jurisdictions/GD/sharing', { as: T.publish, body: { optIn: true, reason: 'C.4 test: opt back in' } })).status).toBe(200);
  });
});
