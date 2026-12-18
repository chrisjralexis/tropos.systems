// Phase 6.2 §10: national reports and exports — monthly series, data quality, pipeline, evidence package, release
// history and regional compatibility. Every download is jurisdiction-scoped and states the data basis.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const V = 'transition.viewer@example.invalid', XA = 'transition.islanda@example.invalid', REG = 'transition.regional@example.invalid', ENERGY = 'energy.manager@example.invalid';
const rows = (csv: string) => csv.trim().split('\n').map((l) => l.split(','));

describe('Phase 6.2 §10: report downloads', () => {
  it('monthly report CSV: missing months are gaps with an empty value, never 0; stocks per month, never summed', async () => {
    const r = await h.req('GET', '/v1/transition/jurisdictions/GD/series?granularity=monthly&from=2024-11&to=2025-02&format=csv', { as: V });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toMatch(/text\/csv/);
    expect(r.headers.get('content-disposition')).toMatch(/tropos-transition-GD-monthly-series\.csv/);
    const t = rows(r.json as string);
    expect(t[0]!.slice(0, 5)).toEqual(['jurisdiction', 'period', 'basis', 'indicator', 'value']);
    const gap = t.filter((x) => x[1] === '2024-11');
    expect(gap.length).toBeGreaterThan(0);
    expect(gap.every((x) => x[2] === 'gap' && x[4] === '')).toBe(true);
    expect(t.filter((x) => x[1] === '2025-01' && x[3] === 're_generation_share')[0]![2]).toBe('month');
    expect(r.json).toMatch(/not official/);
    expect(r.json).toMatch(/does not by itself satisfy any UNFCCC/);
  });

  it('data-quality and pipeline CSVs; installed and pipeline capacity are never added together', async () => {
    const q = await h.req('GET', '/v1/transition/jurisdictions/GD/quality?format=csv', { as: V });
    expect(q.status).toBe(200);
    const qt = rows(q.json as string);
    expect(qt[0]).toEqual(['section', 'subject', 'period', 'status', 'detail']);
    expect(qt.some((x) => x[0] === 'method_approval')).toBe(true);
    expect(q.json).toMatch(/illustrative/);
    const p = await h.req('GET', '/v1/transition/jurisdictions/GD/register?format=csv', { as: V });
    expect(p.status).toBe(200);
    const pt = rows(p.json as string);
    expect(pt[0]).toContain('stage_group');
    expect(new Set(pt.slice(1).filter((x) => x.length > 10).map((x) => x[5]))).toEqual(new Set(['installed', 'pipeline']));
    expect(p.json).not.toMatch(/total/i);
    expect(p.json).toMatch(/SCENARIO, not installed capacity/);
  });

  it('release history lists current and superseded releases, each hash re-checked by the database; evidence package carries the manifests', async () => {
    // Publish the seeded 2025 correction, so the history has a superseded release.
    for (const [who, action] of [['transition.reviewer@example.invalid', 'review'], ['transition.publisher@example.invalid', 'approve'], ['transition.publisher@example.invalid', 'publish']])
      expect((await h.req('POST', '/v1/transition/submissions/tds_gd_gen_2025_v2/decision', { as: who, body: { action } })).status).toBe(200);
    const r = await h.req('GET', '/v1/transition/jurisdictions/GD/releases', { as: V });
    expect(r.status).toBe(200);
    const old = r.json.releases.find((x: any) => x.datasetId === 'tds_gd_gen_2025');
    expect(old).toMatchObject({ state: 'superseded', verified: true });
    expect(r.json.releases.find((x: any) => x.datasetId === 'tds_gd_gen_2025_v2')).toMatchObject({ state: 'published', supersedesId: 'tds_gd_gen_2025', verified: true });
    expect(r.json.releases.length).toBeGreaterThan(10);
    expect(r.json.releases.every((x: any) => x.legacy || (x.manifestSha256 && x.verified === true))).toBe(true);
    expect(r.json.releases.some((x: any) => x.state === 'superseded')).toBe(true);
    const one = r.json.releases.find((x: any) => !x.legacy);
    expect((await h.req('GET', `/v1/transition/releases/${one.datasetId}`, { as: V })).json.sha256).toBe(one.manifestSha256);
    const e = await h.req('GET', '/v1/transition/jurisdictions/GD/report?period=2025&format=evidence', { as: V });
    expect(e.status).toBe(200);
    expect(e.headers.get('content-disposition')).toMatch(/evidence\.json/);
    expect(e.json.packageKind).toBe('tropos.transition.evidence/1');
    expect(e.json.manifests.length).toBeGreaterThan(0);
    expect(e.json.manifests.every((m: any) => m.sha256 && m.manifest.schema)).toBe(true);
    expect(e.json.methodApprovals.every((a: any) => a.synthetic === true)).toBe(true);
  });

  it('other countries and commercial users cannot read a jurisdiction\'s reports or release history (no existence leak)', async () => {
    for (const path of ['/v1/transition/jurisdictions/GD/releases', '/v1/transition/jurisdictions/GD/quality?format=csv', '/v1/transition/jurisdictions/GD/register?format=csv',
      '/v1/transition/jurisdictions/GD/series?format=csv', '/v1/transition/jurisdictions/GD/report?period=2025&format=evidence']) {
      expect((await h.req('GET', path, { as: XA })).status, path).toBe(404);
      expect((await h.req('GET', path, { as: ENERGY })).status, path).toBe(404);
      expect((await h.req('GET', path)).status, path).toBe(401);
    }
    const own = (await h.req('GET', '/v1/transition/jurisdictions/XA/releases', { as: XA })).json;
    expect(own.releases.every((x: any) => !String(x.datasetId).includes('_gd_'))).toBe(true);
  });

  it('regional comparison states compatibility: boundaries, period basis and method versions per country', async () => {
    const r = await h.req('GET', '/v1/transition/regional?period=2025', { as: REG });
    expect(r.status).toBe(200);
    const gd = r.json.jurisdictions.find((j: any) => j.jurisdiction === 'GD');
    expect(gd.compatibility.boundary).toEqual(expect.arrayContaining(['GD-MAIN', 'GD-CARRIACOU', 'GD-PM']));
    expect(gd.compatibility.periodBasis).toBeTruthy();
    expect(gd.compatibility.methods.re_generation_share).toBeTruthy();
    expect(r.json.compatibility).toMatchObject({ comparable: expect.any(Boolean), issues: expect.any(Array) });
    expect(r.json.compatibility.comparable).toBe(r.json.compatibility.issues.length === 0);
    expect(JSON.stringify(r.json)).not.toMatch(/usr_|@example/);
  });
});
