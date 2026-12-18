// Phase 6.1 §3: Transition database integrity. Each case runs as the NON-superuser application role (tropos_app)
// under RLS — not only through the API — so that a direct database client with the app's credentials cannot bypass
// the workflow. Run against PostgreSQL 16 in CI (TEST_DATABASE_URL) and PGlite locally.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const as = <T>(userId: string, fn: (q: any) => Promise<T>) => h.deps.db.tx({ tenantIds: [], userId }, fn);
const C = 'usr_tr_contrib', R = 'usr_tr_review', P = 'usr_tr_publish', V = 'usr_tr_viewer', XA = 'usr_tr_xa';
const obsRow = (ds: string, j = 'GD', sys = 'GD-MAIN', period = '2025'): [string, unknown[]] =>
  [`INSERT INTO transition_observations (dataset_id,jurisdiction,system_id,period_label,metric,technology,value,data_status) VALUES ($1,$2,$3,$4,'generation_mwh','wind',5,'reported')`, [ds, j, sys, period]];
const dsRow = (over: Record<string, unknown> = {}) => {
  const d = { id: `tds_t_${Math.random().toString(36).slice(2, 8)}`, jurisdiction: 'GD', agency_id: 'tag_gd_utility', kind: 'ev', title: 'direct insert', period_label: '2031', methodology_version: '1.0',
    series_key: 'GD|ev|2031', version: 1, state: 'submitted', synthetic: true, source_statement: 'direct database test', submitted_by: C, ...over };
  const k = Object.keys(d);
  return [`INSERT INTO transition_datasets (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`).join(',')})`, Object.values(d), d.id as string] as const;
};

describe('A. published datasets are immutable under the application role', () => {
  it('rows cannot be added to an approved, published or superseded dataset', async () => {
    const count = async () => (await h.deps.db.sys((q) => q.query<any>(`SELECT count(*)::int n FROM transition_observations WHERE dataset_id='tds_gd_gen_2025'`))).rows[0].n;
    const before = await count();
    await expect(as(C, (q) => q.query(...obsRow('tds_gd_gen_2025')))).rejects.toThrow();
    await expect(as(C, (q) => q.query(`INSERT INTO transition_projects (dataset_id,jurisdiction,system_id,name,technology,segment,status,ac_mw,data_status) VALUES ('tds_gd_proj_2025','GD','GD-MAIN','smuggled','wind','utility_scale','operational',9,'reported')`))).rejects.toThrow();
    await expect(as(C, (q) => q.query(`INSERT INTO transition_ndc_targets (dataset_id,jurisdiction,ndc_version,code,scope,description,conditionality,target_year,implementation_status) VALUES ('tds_gd_ndc_2025','GD','x','Z-9','electricity','smuggled','conditional',2030,'unknown')`))).rejects.toThrow();
    expect(await count()).toBe(before);
  });

  it('dataset metadata (title, agency, evidence, validation, supersession) cannot change after submission', async () => {
    for (const set of [`title='edited'`, `evidence_ref='forged'`, `validation='{"ok":true,"forged":1}'`, `agency_id='tag_gd_ministry'`, `supersedes_id='tds_gd_gen_2024'`, `created_at=now()`])
      await expect(as(P, (q) => q.query(`UPDATE transition_datasets SET ${set} WHERE id='tds_gd_gen_2025'`)), set).rejects.toThrow();
    await expect(as(R, (q) => q.query(`UPDATE transition_datasets SET title='edited' WHERE id='tds_gd_gen_2025_v2'`))).rejects.toThrow();
  });

  it('no role can delete a dataset, a row or a decision; decisions cannot be edited', async () => {
    for (const t of ['transition_datasets', 'transition_observations', 'transition_reviews'])
      await expect(as(P, (q) => q.query(`DELETE FROM ${t} WHERE ${t === 'transition_datasets' ? 'id' : 'dataset_id'}='tds_gd_gen_2024'`)), t).rejects.toThrow();
    await expect(h.deps.db.sys((q) => q.query(`DELETE FROM transition_observations WHERE dataset_id='tds_gd_gen_2024'`))).rejects.toThrow(/immutable|append-only/);
    await expect(h.deps.db.sys((q) => q.query(`DELETE FROM transition_reviews WHERE dataset_id='tds_gd_gen_2024'`))).rejects.toThrow(/append-only/);
    await expect(h.deps.db.sys((q) => q.query(`UPDATE transition_reviews SET note='rewritten' WHERE dataset_id='tds_gd_gen_2024'`))).rejects.toThrow(/append-only/);
    await expect(h.deps.db.sys((q) => q.query(`DELETE FROM transition_datasets WHERE id='tds_gd_gen_2024'`))).rejects.toThrow(/cannot be deleted/);
  });

  it('a dataset cannot be inserted already approved or published, nor with a forged version or supersession', async () => {
    for (const over of [{ state: 'published' }, { state: 'approved' }, { state: 'validated' }, { supersedes_id: 'tds_gd_ev_2025' }, { version: 7 }, { series_key: 'GD|generation|2025' }]) {
      const [sql, vals] = dsRow(over);
      await expect(as(C, (q) => q.query(sql, vals)), JSON.stringify(over)).rejects.toThrow();
    }
  });

  it('state changes follow the workflow and roles even with direct SQL', async () => {
    // Reviewer jumping straight to published; publisher approving an unreviewed dataset; viewer and contributor deciding.
    await expect(as(R, (q) => q.query(`UPDATE transition_datasets SET state='published' WHERE id='tds_gd_gen_2025_v2'`))).rejects.toThrow();
    await expect(as(P, (q) => q.query(`UPDATE transition_datasets SET state='approved' WHERE id='tds_gd_gen_2025_v2'`))).rejects.toThrow();
    await expect(as(R, (q) => q.query(`UPDATE transition_datasets SET state='approved' WHERE id='tds_gd_gen_2025_v2'`))).rejects.toThrow();
    const r: any = await as(V, (q) => q.query(`UPDATE transition_datasets SET state='reviewed' WHERE id='tds_gd_gen_2025_v2'`)).catch((e) => e);
    expect(r instanceof Error || r.rowCount === 0).toBe(true);
    // Withdrawing a release without a replacement.
    await expect(as(P, (q) => q.query(`UPDATE transition_datasets SET state='superseded' WHERE id='tds_gd_gen_2024'`))).rejects.toThrow();
    const st = (await h.deps.db.sys((q) => q.query<any>(`SELECT id, state FROM transition_datasets WHERE id IN ('tds_gd_gen_2025_v2','tds_gd_gen_2024') ORDER BY id`))).rows;
    expect(st).toEqual([{ id: 'tds_gd_gen_2024', state: 'published' }, { id: 'tds_gd_gen_2025_v2', state: 'validated' }]);
  });

  it('the decision history is append-only and matches real transitions', async () => {
    // A viewer (or anyone) cannot write a fake approval into the record.
    await expect(as(V, (q) => q.query(`INSERT INTO transition_reviews (dataset_id,jurisdiction,from_state,to_state,actor_user_id,actor_role) VALUES ('tds_gd_gen_2025_v2','GD','reviewed','approved',$1,'publisher')`, [V]))).rejects.toThrow();
    await expect(as(P, (q) => q.query(`INSERT INTO transition_reviews (dataset_id,jurisdiction,from_state,to_state,actor_user_id,actor_role) VALUES ('tds_gd_gen_2025_v2','GD','reviewed','approved',$1,'publisher')`, [P]))).rejects.toThrow();
  });
});

describe('B. jurisdiction and agency isolation', () => {
  it('a child row always belongs to its dataset\'s jurisdiction and to a system of that jurisdiction', async () => {
    // GD contributor writing a GD-labelled row into an XA dataset, and an XA system into a GD dataset (owner path too).
    await expect(as(C, (q) => q.query(...obsRow('tds_xa_gen_2025', 'GD', 'GD-MAIN')))).rejects.toThrow();
    await expect(h.deps.db.sys((q) => q.query(...obsRow('tds_gd_gen_2025_v2', 'GD', 'XA-MAIN')))).rejects.toThrow();
    await expect(h.deps.db.sys((q) => q.query(...obsRow('tds_gd_gen_2025_v2', 'XA', 'XA-MAIN')))).rejects.toThrow();
  });

  it('a contributor submits only for their own agency and jurisdiction', async () => {
    const [s1, v1] = dsRow({ agency_id: 'tag_gd_ministry' });
    await expect(as(C, (q) => q.query(s1, v1))).rejects.toThrow();
    const [s2, v2] = dsRow({ jurisdiction: 'XA', agency_id: 'tag_xa_ministry', series_key: 'XA|ev|2031' });
    await expect(as(C, (q) => q.query(s2, v2))).rejects.toThrow();
    const [s3, v3] = dsRow({ submitted_by: XA });
    await expect(as(C, (q) => q.query(s3, v3))).rejects.toThrow();
  });

  it('unpublished submissions are visible to their own agency and to national reviewers, not to other agencies', async () => {
    await h.deps.db.sys(async (q) => {
      await q.query(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_tr_t_stats','transition.t-stats@example.invalid','stats contributor (test)',false)`);
      await q.query(`INSERT INTO transition_members (user_id,jurisdiction,agency_id,role) VALUES ('usr_tr_t_stats','GD','tag_gd_stats','contributor')`);
    });
    const seen = (u: string) => as(u, async (q) => (await q.query(`SELECT id FROM transition_datasets WHERE id='tds_gd_gen_2025_v2'`)).rows.length);
    expect(await seen('usr_tr_t_stats')).toBe(0);
    expect(await seen(C)).toBe(1);
    expect(await seen(R)).toBe(1);
    expect(await seen(P)).toBe(1);
    expect(await seen(V)).toBe(0);
    expect(await seen(XA)).toBe(0);
  });

  it('Transition accounts see no commercial Energy, Operations or Driver records', async () => {
    for (const u of [C, R, P, V, XA, 'usr_tr_regional']) {
      const n = await as(u, async (q) => {
        let t = 0;
        for (const tb of ['charging_sessions', 'payments', 'wallets', 'energy_sites', 'energy_intervals', 'vehicles']) t += (await q.query(`SELECT count(*)::int n FROM ${tb}`)).rows[0].n;
        // Public charging sites are deliberately readable (the public charger map); private ones are not.
        t += (await q.query(`SELECT count(*)::int n FROM sites WHERE access <> 'public'`)).rows[0].n;
        return t;
      });
      expect(n, u).toBe(0);
    }
  });
});

describe('C. synthetic-data safeguards', () => {
  const G = 'system_id,period,metric,technology,value,data_status,note';
  const XR = 'transition.xr-data@example.invalid';
  beforeAll(async () => {
    // A NON-demonstration jurisdiction (fictional code XR) with one contributor, created through the owner path.
    await h.deps.db.sys(async (q) => {
      await q.query(`INSERT INTO transition_jurisdictions (code,name,demonstration) VALUES ('XR','Real-data test jurisdiction (fictional)',false)`);
      await q.query(`INSERT INTO transition_systems (id,jurisdiction,name,boundary_note) VALUES ('XR-MAIN','XR','XR grid','test')`);
      await q.query(`INSERT INTO transition_agencies (id,jurisdiction,name,kind) VALUES ('tag_xr','XR','XR energy office (test)','ministry')`);
      await q.query(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_tr_xr',$1,'XR contributor (test)',false)`, [XR]);
      await q.query(`INSERT INTO transition_members (user_id,jurisdiction,agency_id,role) VALUES ('usr_tr_xr','XR','tag_xr','contributor')`);
    });
  });
  const submit = (as: string, j: string, agencyId: string, synthetic: boolean, rows: string) => h.req('POST', '/v1/transition/submissions', { as, body: { jurisdiction: j, agencyId, kind: 'ev', period: '2030',
    title: 'EVs 2030 (test)', sourceStatement: 'Licensing extract (test)', synthetic, csv: `${G}\n${rows}` } });

  it('a submission marked real cannot contain simulated rows', async () => {
    const r = await submit(XR, 'XR', 'tag_xr', false, 'XR-MAIN,2030,ev_stock,ev_bev,3,simulated,');
    expect(r.status).toBe(422);
    expect(JSON.stringify(r.json)).toMatch(/simulated/);
    expect((await submit(XR, 'XR', 'tag_xr', false, 'XR-MAIN,2030,ev_stock,ev_bev,3,reported,')).status).toBe(201);
  });

  it('a demonstration jurisdiction holds only synthetic data, and a real one never does', async () => {
    const r = await submit('transition.contributor@example.invalid', 'GD', 'tag_gd_utility', false, 'GD-MAIN,2030,ev_stock,ev_bev,3,reported,');
    expect(r.status).toBe(409);
    expect(r.json.error.message).toMatch(/demonstration/);
    expect((await submit(XR, 'XR', 'tag_xr', true, 'XR-MAIN,2031,ev_stock,ev_bev,3,reported,')).status).toBe(409);
  });

  it('the database refuses mixed provenance even without the API (owner path included)', async () => {
    const [sql, vals] = dsRow({ synthetic: false });
    await expect(h.deps.db.sys((q) => q.query(sql, vals))).rejects.toThrow(/synthetic|demonstration/);
    const [sql2, vals2] = dsRow({ jurisdiction: 'XR', agency_id: 'tag_xr', series_key: 'XR|ev|2031', synthetic: true, submitted_by: 'usr_tr_xr' });
    await expect(h.deps.db.sys((q) => q.query(sql2, vals2))).rejects.toThrow(/synthetic|demonstration/);
    // A simulated row smuggled into a real submission while it is being written, under the app role.
    await expect(as('usr_tr_xr', async (q) => {
      const [s3, v3, id] = dsRow({ jurisdiction: 'XR', agency_id: 'tag_xr', series_key: 'XR|ev|2033', period_label: '2033', synthetic: false, submitted_by: 'usr_tr_xr' });
      await q.query(s3, v3);
      await q.query(`INSERT INTO transition_observations (dataset_id,jurisdiction,system_id,period_label,metric,technology,value,data_status) VALUES ($1,'XR','XR-MAIN','2033','ev_stock','ev_bev',1,'simulated')`, [id]);
    })).rejects.toThrow(/simulated/);
  });
});

describe('concurrency: simultaneous submissions, competing and stale publication', () => {
  const G = 'system_id,period,metric,technology,value,data_status,note';
  const E = { c: 'transition.contributor@example.invalid', r: 'transition.reviewer@example.invalid', p: 'transition.publisher@example.invalid' };
  const submit = (period: string, n: number) => h.req('POST', '/v1/transition/submissions', { as: E.c, body: { jurisdiction: 'GD', agencyId: 'tag_gd_utility', kind: 'ev', period,
    title: `EVs ${period} (concurrency test)`, sourceStatement: 'Licensing extract (test)', synthetic: true, csv: `${G}\nGD-MAIN,${period},ev_stock,ev_bev,${n},reported,` } });
  const decide = (id: string, as: string, action: string) => h.req('POST', `/v1/transition/submissions/${id}/decision`, { as, body: { action } });
  const approved = async (period: string, n: number) => { const s = await submit(period, n); expect(s.status).toBe(201); await decide(s.json.id, E.r, 'review'); expect((await decide(s.json.id, E.p, 'approve')).status).toBe(200); return s.json.id as string; };
  const series = async (period: string) => (await h.deps.db.sys((q) => q.query<any>(`SELECT id, version, state, supersedes_id FROM transition_datasets WHERE series_key=$1 ORDER BY version`, [`GD|ev|${period}`]))).rows;

  it('simultaneous submissions to one series never share a version number', async () => {
    const rs = await Promise.all([1, 2, 3, 4].map((n) => submit('2041', n)));
    expect(rs.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    expect(rs.some((r) => r.status === 201)).toBe(true);
    const v = (await series('2041')).map((x: any) => x.version);
    expect(new Set(v).size).toBe(v.length);
    expect(v.length).toBe(rs.filter((r) => r.status === 201).length);
  });

  it('competing publication attempts leave exactly one published release, never the older one', async () => {
    const a = await approved('2042', 1), b = await approved('2042', 2);
    const rs = await Promise.all([decide(a, E.p, 'publish'), decide(b, E.p, 'publish')]);
    expect(rs.map((r) => r.status === 500 ? JSON.stringify(r.json) : r.status)).not.toContain(500);
    expect(rs.every((r) => r.status === 200 || r.status === 409)).toBe(true);
    const s = await series('2042');
    expect(s.filter((x: any) => x.state === 'published').map((x: any) => x.id)).toEqual([b]);
    if (rs[0]!.status === 200) expect(s.find((x: any) => x.id === b).supersedes_id).toBe(a);
  });

  it('a stale version cannot be published after a newer one', async () => {
    const a = await approved('2043', 1), b = await approved('2043', 2);
    expect((await decide(b, E.p, 'publish')).status).toBe(200);
    const r = await decide(a, E.p, 'publish');
    expect(r.status).toBe(409);
    expect(r.json.error.message).toMatch(/stale/);
    expect((await series('2043')).map((x: any) => x.state)).toEqual(['approved', 'published']);
  });

  it('the reviewer of a dataset cannot also approve it, even when holding the publisher role', async () => {
    const s = await h.req('POST', '/v1/transition/submissions', { as: 'transition.islanda@example.invalid', body: { jurisdiction: 'XA', agencyId: 'tag_xa_ministry', kind: 'ev', period: '2044',
      title: 'EVs 2044 (test)', sourceStatement: 'Licensing extract (test)', synthetic: true, csv: `${G}\nXA-MAIN,2044,ev_stock,ev_bev,1,reported,` } });
    // A second XA officer holding reviewer and publisher reviews, then tries to approve.
    await h.deps.db.sys(async (q) => {
      await q.query(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_tr_xa2','transition.islanda2@example.invalid','XA officer 2 (test)',false)`);
      for (const r of ['reviewer', 'publisher']) await q.query(`INSERT INTO transition_members (user_id,jurisdiction,agency_id,role) VALUES ('usr_tr_xa2','XA','tag_xa_ministry',$1)`, [r]);
    });
    expect((await decide(s.json.id, 'transition.islanda2@example.invalid', 'review')).status).toBe(200);
    const r = await decide(s.json.id, 'transition.islanda2@example.invalid', 'approve');
    expect(r.status).toBe(403);
    expect(r.json.error.message).toMatch(/reviewer of a dataset cannot also approve/);
    // And the database refuses the same step taken directly.
    await expect(as('usr_tr_xa2', (q) => q.query(`UPDATE transition_datasets SET state='approved' WHERE id=$1`, [s.json.id]))).rejects.toThrow(/reviewer of a dataset/);
  });
});
