// Phase 6.2 §3: institutional release integrity. Reproduced as the application role (tropos_app) under RLS.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const as = <T>(userId: string, fn: (q: any) => Promise<T>) => h.deps.db.tx({ tenantIds: [], userId }, fn);
const sys = (sql: string, a: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, a)).then((r) => r.rows);
const E = { c: 'transition.contributor@example.invalid', r: 'transition.reviewer@example.invalid', p: 'transition.publisher@example.invalid', v: 'transition.viewer@example.invalid' };
const G = 'system_id,period,metric,technology,value,data_status,note,coverage';
const decide = (id: string, as: string, action: string) => h.req('POST', `/v1/transition/submissions/${id}/decision`, { as, body: { action } });
async function approved(period: string) {
  const s = await h.req('POST', '/v1/transition/submissions', { as: E.c, body: { jurisdiction: 'GD', agencyId: 'tag_gd_utility', kind: 'ev', period, title: `EVs ${period} (release test)`,
    sourceStatement: 'Licensing extract (test)', synthetic: true, csv: `${G}\nGD-MAIN,${period},ev_stock,ev_bev,5,reported,,` } });
  expect(s.status).toBe(201);
  await decide(s.json.id, E.r, 'review'); expect((await decide(s.json.id, E.p, 'approve')).status).toBe(200);
  return s.json.id as string;
}

describe('release manifests: content', () => {
  it('every contributing dataset carries a row hash, not only those of the published kind', async () => {
    await decide('tds_gd_gen_2025_v2', E.r, 'review'); await decide('tds_gd_gen_2025_v2', E.p, 'approve');
    expect((await decide('tds_gd_gen_2025_v2', E.p, 'publish')).status).toBe(200);
    const rel = (await h.req('GET', '/v1/transition/releases/tds_gd_gen_2025_v2', { as: E.v })).json;
    expect(rel.manifest.inputs.length).toBeGreaterThan(1);
    for (const i of rel.manifest.inputs) expect(i.rowsSha256, i.id).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('release manifests: the database guarantees one valid manifest per new publication', () => {
  it('publishing without a manifest is refused at commit (direct SQL as the publisher)', async () => {
    const id = await approved('2051');
    await expect(as('usr_tr_publish', async (q) => {
      await q.query(`UPDATE transition_datasets SET state='published' WHERE id=$1`, [id]);
      await q.query(`INSERT INTO transition_reviews (dataset_id,jurisdiction,from_state,to_state,actor_user_id,actor_role) VALUES ($1,'GD','approved','published','usr_tr_publish','publisher')`, [id]);
    })).rejects.toThrow(/manifest/);
    expect((await sys('SELECT state FROM transition_datasets WHERE id=$1', [id]))[0].state).toBe('approved');
  });

  it('a manifest cannot be forged later for a release published without one; such a release is labelled legacy', async () => {
    // Simulate an upgraded database: a release published before manifests existed (owner path, triggers paused).
    await (await h.owner()).sys(async (q) => {
      for (const t of ['transition_releases', 'transition_legacy_releases']) await q.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
      await q.query(`DELETE FROM transition_releases WHERE dataset_id='tds_gd_proj_2025'`);
      await q.query(`INSERT INTO transition_legacy_releases (dataset_id, reason) VALUES ('tds_gd_proj_2025', 'published before release manifests (test)')`);
      for (const t of ['transition_releases', 'transition_legacy_releases']) await q.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
    });
    const rows = (await sys(`SELECT transition_rows_sha256('tds_gd_proj_2025') h`))[0].h;
    const forged = { jurisdiction: 'GD', period: '2025', dataset: { id: 'tds_gd_proj_2025', version: 1, rowsSha256: rows }, inputs: [{ id: 'tds_gd_proj_2025', version: 1, rowsSha256: rows }] };
    await expect(as('usr_tr_publish', (q) => q.query(`INSERT INTO transition_releases (dataset_id,jurisdiction,period_label,manifest,manifest_sha256,published_by,published_at) VALUES ('tds_gd_proj_2025','GD','2025',$1,repeat('a',64),'usr_tr_publish',now())`, [JSON.stringify(forged)])))
      .rejects.toThrow(/only in the transaction that publishes/);
    await expect(h.deps.db.sys((q) => q.query(`INSERT INTO transition_releases (dataset_id,jurisdiction,period_label,manifest,manifest_sha256,published_by,published_at) VALUES ('tds_gd_proj_2025','GD','2025',$1,repeat('a',64),'usr_tr_publish',now())`, [JSON.stringify(forged)])))
      .rejects.toThrow(/only in the transaction that publishes/);
    const r = await h.req('GET', '/v1/transition/releases/tds_gd_proj_2025', { as: E.v });
    expect(r.json).toMatchObject({ legacy: true, manifest: null, reason: expect.stringMatching(/before release manifests/) });
    await expect(h.deps.db.sys((q) => q.query(`DELETE FROM transition_legacy_releases`))).rejects.toThrow(/fixed by migration 0030/);
  });

  it('in the publishing transaction, a manifest must name its dataset and period and carry the database-computed hashes', async () => {
    const id = await approved('2052');
    const forge = (period: string, body: object) => as('usr_tr_publish', async (q) => {
      await q.query(`UPDATE transition_datasets SET state='published' WHERE id=$1`, [id]);
      await q.query(`INSERT INTO transition_reviews (dataset_id,jurisdiction,from_state,to_state,actor_user_id,actor_role) VALUES ($1,'GD','approved','published','usr_tr_publish','publisher')`, [id]);
      await q.query(`INSERT INTO transition_releases (dataset_id,jurisdiction,period_label,manifest,manifest_sha256,published_by,published_at) VALUES ($1,'GD',$2,$3,repeat('a',64),'usr_tr_publish',now())`, [id, period, JSON.stringify(body)]);
    });
    await expect(forge('1999', { dataset: { id }, period: '1999' })).rejects.toThrow();
    await expect(forge('2052', { dataset: { id: 'tds_other' }, period: '2052' })).rejects.toThrow();
    await expect(forge('2052', { dataset: { id, rowsSha256: 'f'.repeat(64) }, period: '2052', inputs: [] })).rejects.toThrow();
    expect((await sys('SELECT state FROM transition_datasets WHERE id=$1', [id]))[0].state).toBe('approved');
  });

  it('the stored hash is computed by the database and verifies; outputs are reproduced from the recorded inputs', async () => {
    const id = await approved('2053');
    expect((await decide(id, E.p, 'publish')).status).toBe(200);
    const rel = (await h.req('GET', `/v1/transition/releases/${id}`, { as: E.v })).json;
    expect(rel.verified).toBe(true);
    const db = (await sys(`SELECT manifest_sha256 = encode(sha256(convert_to(manifest::text,'UTF8')),'hex') ok FROM transition_releases WHERE dataset_id=$1`, [id]))[0];
    expect(db.ok).toBe(true);
    expect(rel.reproduction).toMatchObject({ status: 'reproduced' });
  });
});

describe('historical retrieval never substitutes newer methods', () => {
  it('a release issued with another method version keeps its stored outputs and says so', async () => {
    const { reproduce } = await import('../src/services/transition-data');
    const rel = (await h.req('GET', '/v1/transition/releases/tds_gd_gen_2025', { as: E.v })).json;
    const older = { ...rel.manifest, methods: rel.manifest.methods.map((m: any) => (m.indicator === 're_generation_share' ? { ...m, version: '1.0' } : m)) };
    const r = await h.deps.db.sys((q) => reproduce(q, older));
    expect(r.status).toBe('methods_changed');
    expect(r.detail).toMatch(/re_generation_share@1.0.*not recalculated with newer methods/);
  });
});

describe('report card and issued releases', () => {
  it('the report shows the latest release\'s outputs as issued, with the method used and whether live calculation matches', async () => {
    const r = (await h.req('GET', '/v1/transition/jurisdictions/GD/report?period=2025', { as: E.v })).json;
    expect(r.asIssued.manifestSha256).toMatch(/^[0-9a-f]{64}$/);
    const g = r.asIssued.outputs.find((o: any) => o.indicator === 're_generation_share');
    expect(g).toMatchObject({ method: 're_generation_share@2.0', sameMethod: true });
    expect(r.datasets.every((d: any) => d.release && (d.release.legacy || /^[0-9a-f]{64}$/.test(d.release.manifestSha256)))).toBe(true);
  });
});
