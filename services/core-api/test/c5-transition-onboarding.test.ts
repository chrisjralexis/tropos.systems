// Phase C.5.2 (ONB-01): Transition onboarding through the API. Platform administrators only; dry run, idempotent,
// audited; history-preserving integrity rules; separation of duties; no self-escalation. SYNTHETIC test
// configuration only: no real institution, boundary or approval is implied.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GENERATION_TECH } from '@tropos/shared';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);
const A = '/v1/transition/admin';
const post = (path: string, body: unknown, as = U.admin) => h.req('POST', `${A}${path}`, { as, body });
const T = { publisher: 'transition.publisher@example.invalid', contrib: 'transition.contributor@example.invalid' };
// People with Tropos accounts and no Transition role (synthetic): they receive roles in the test jurisdictions.
const P = { a: U.synth1, b: 'driver2@example.invalid', c: U.tech, d: U.host };

describe('C.5.2 onboarding: who may administer', () => {
  it('commercial users, an organisation administrator and Transition members are refused on every route', async () => {
    for (const as of [U.operator, U.energyMgr, U.orgAdmin, U.fleetMgr, U.driver, T.publisher]) {
      expect((await h.req('GET', `${A}/jurisdictions`, { as })).status, as).toBe(403);
      expect((await post('/jurisdictions', { code: 'DM', name: 'x x', demonstration: false }, as)).status, as).toBe(403);
      expect((await post('/jurisdictions/GD/members', { email: as, agencyId: 'tag_gd_utility', role: 'publisher' }, as)).status, as).toBe(403);
    }
    expect((await h.req('GET', `${A}/jurisdictions`)).status).toBe(401);
  });
});

describe('C.5.2 onboarding: configuration', () => {
  it('a real jurisdiction must be in the territory registry and state its status; dry run writes nothing; a repeat is unchanged; a conflict is 409', async () => {
    expect((await post('/jurisdictions', { code: 'ZZ', name: 'Not a territory', demonstration: false })).status).toBe(422);
    expect((await post('/jurisdictions', { code: 'DM', name: 'Dominica (C.5 test configuration)' })).status).toBe(400); // demonstration must be stated
    const dry = await post('/jurisdictions', { code: 'DM', name: 'Dominica (C.5 test configuration)', demonstration: false, dryRun: true });
    expect(dry.json).toMatchObject({ dryRun: true, action: 'created' });
    expect(await sys(`SELECT 1 FROM transition_jurisdictions WHERE code='DM'`)).toEqual([]);
    expect((await post('/jurisdictions', { code: 'DM', name: 'Dominica (C.5 test configuration)', demonstration: false })).status).toBe(201);
    expect((await post('/jurisdictions', { code: 'DM', name: 'Dominica (C.5 test configuration)', demonstration: false })).json).toMatchObject({ action: 'unchanged' });
    expect((await post('/jurisdictions', { code: 'DM', name: 'Dominica (C.5 test configuration)', demonstration: true })).status).toBe(409);
    expect((await post('/jurisdictions', { code: 'XD', name: 'Island D (fictional demonstration)', demonstration: true })).status).toBe(201); // fictional demo codes allowed
    const [row] = await sys(`SELECT demonstration, created_by FROM transition_jurisdictions WHERE code='DM'`);
    expect(row.demonstration).toBe(false);
    expect(row.created_by).toBeTruthy();
    expect((await sys(`SELECT count(*)::int n FROM audit_events WHERE action='transition.admin.jurisdiction.created' AND target_id='DM'`))[0].n).toBe(1);
  });

  it('agencies and systems: idempotent, scoped to their jurisdiction, ids validated', async () => {
    expect((await post('/jurisdictions/DM/agencies', { id: 'tag_dm_utility', name: 'Utility (C.5 test)', kind: 'utility' })).status).toBe(201);
    expect((await post('/jurisdictions/DM/agencies', { id: 'tag_dm_utility', name: 'Utility (C.5 test)', kind: 'utility' })).json.action).toBe('unchanged');
    expect((await post('/jurisdictions/DM/agencies', { id: 'tag_dm_utility', name: 'Other', kind: 'utility' })).status).toBe(409);
    expect((await post('/jurisdictions/DM/agencies', { id: 'tag_dm_ministry', name: 'Ministry (C.5 test)', kind: 'ministry' })).status).toBe(201);
    expect((await post('/jurisdictions/DM/agencies', { id: 'tag_dm_reg', name: 'Regional', kind: 'regional' })).status).toBe(422);
    expect((await post('/jurisdictions/DM/systems', { id: 'GD-OTHER', name: 'Wrong prefix', boundaryNote: 'Synthetic test boundary text' })).status).toBe(422);
    expect((await post('/jurisdictions/DM/systems', { id: 'DM-TEST', name: 'Test grid (C.5)', boundaryNote: 'SYNTHETIC test boundary: whole island grid' })).status).toBe(201);
    expect((await post('/jurisdictions/DM/systems', { id: 'DM-TEST', name: 'Test grid (C.5)', boundaryNote: 'SYNTHETIC test boundary: whole island grid' })).json.action).toBe('unchanged');
    expect((await post('/jurisdictions/ZY/systems', { id: 'ZY-A1', name: 'x x', boundaryNote: 'Synthetic test boundary' })).status).toBe(404);
  });

  it('history is protected: a used boundary, a used system and the demonstration status of a jurisdiction with data cannot change', async () => {
    expect((await post('/systems/GD-MAIN/update', { boundaryNote: 'A different boundary (attempt)' })).status).toBe(409);
    expect((await post('/systems/GD-MAIN/update', { name: 'Grenada main island grid' })).status).toBe(200); // a display name may be corrected
    expect((await post('/systems/GD-MAIN/remove', {})).status).toBe(409);
    expect((await post('/jurisdictions/GD/update', { demonstration: false })).status).toBe(409);
    // The database refuses the same changes even on the privileged path.
    await expect(sys(`UPDATE transition_systems SET boundary_note='direct attempt' WHERE id='GD-MAIN'`)).rejects.toThrow(/cannot change/);
    await expect(sys(`UPDATE transition_jurisdictions SET demonstration=false WHERE code='GD'`)).rejects.toThrow(/cannot change/);
    // An unused system can be corrected or removed.
    expect((await post('/jurisdictions/DM/systems', { id: 'DM-SPARE', name: 'Spare (C.5)', boundaryNote: 'SYNTHETIC spare boundary for the test' })).status).toBe(201);
    expect((await post('/systems/DM-SPARE/update', { boundaryNote: 'SYNTHETIC corrected spare boundary' })).status).toBe(200);
    expect((await h.req('POST', `${A}/systems/DM-SPARE/remove?dryRun=1`, { as: U.admin, body: {} })).json).toMatchObject({ dryRun: true, action: 'removed' });
    expect(await sys(`SELECT 1 FROM transition_systems WHERE id='DM-SPARE'`)).toHaveLength(1);
    expect((await post('/systems/DM-SPARE/remove', {})).status).toBe(200);
  });
});

describe('C.5.2 onboarding: people and roles', () => {
  it('no self-grant; no platform administrator in an institutional role; an account must exist; the agency must belong to the jurisdiction', async () => {
    expect((await post('/jurisdictions/DM/members', { email: U.admin, agencyId: 'tag_dm_utility', role: 'contributor' })).status).toBe(403);
    expect((await post('/jurisdictions/DM/members', { email: U.admin2, agencyId: 'tag_dm_utility', role: 'contributor' })).status).toBe(403);
    expect((await post('/jurisdictions/DM/members', { email: 'nobody.c5@example.invalid', agencyId: 'tag_dm_utility', role: 'viewer' })).status).toBe(422);
    expect((await post('/jurisdictions/DM/members', { email: P.a, agencyId: 'tag_gd_utility', role: 'viewer' })).status).toBe(422);
  });

  it('separation of duties in a real jurisdiction: one workflow role per person (viewer combines); demonstration jurisdictions may combine', async () => {
    expect((await post('/jurisdictions/DM/members', { email: P.a, agencyId: 'tag_dm_utility', role: 'contributor', dryRun: true })).json).toMatchObject({ dryRun: true, action: 'granted' });
    expect((await sys(`SELECT count(*)::int n FROM transition_members WHERE jurisdiction='DM'`))[0].n).toBe(0);
    expect((await post('/jurisdictions/DM/members', { email: P.a, agencyId: 'tag_dm_utility', role: 'contributor' })).status).toBe(201);
    expect((await post('/jurisdictions/DM/members', { email: P.a, agencyId: 'tag_dm_utility', role: 'contributor' })).json.action).toBe('unchanged');
    expect((await post('/jurisdictions/DM/members', { email: P.a, agencyId: 'tag_dm_ministry', role: 'reviewer' })).status).toBe(409);
    expect((await post('/jurisdictions/DM/members', { email: P.a, agencyId: 'tag_dm_ministry', role: 'viewer' })).status).toBe(201);
    expect((await post('/jurisdictions/DM/members', { email: P.b, agencyId: 'tag_dm_ministry', role: 'reviewer' })).status).toBe(201);
    expect((await post('/jurisdictions/DM/members', { email: P.c, agencyId: 'tag_dm_ministry', role: 'publisher' })).status).toBe(201);
    // The database holds the same rule on the privileged path.
    const [b] = await sys(`SELECT id FROM users WHERE email=$1`, [P.b]);
    await expect(sys(`INSERT INTO transition_members (user_id,jurisdiction,agency_id,role) VALUES ($1,'DM','tag_dm_ministry','publisher')`, [b.id])).rejects.toThrow(/separation of duties/);
    // Demonstration jurisdiction: one fictional officer may hold every role (as XA and XB in the seed).
    expect((await post('/jurisdictions/XD/agencies', { id: 'tag_xd_ministry', name: 'Island D ministry (fictional)', kind: 'ministry' })).status).toBe(201);
    for (const role of ['contributor', 'reviewer', 'publisher']) expect((await post('/jurisdictions/XD/members', { email: P.d, agencyId: 'tag_xd_ministry', role })).status, role).toBe(201);
    const det = await h.req('GET', `${A}/jurisdictions/DM`, { as: U.admin });
    expect(det.json.readiness).toMatchObject({ ready: true });
    expect(det.json.readiness.note).toMatch(/institutional requirements outside Tropos/);
  });

  it('the onboarded roles work end to end: contributor submits real data, a different reviewer and publisher decide; the separation rules still hold', async () => {
    const G = 'system_id,period,metric,technology,value,data_status,note,coverage';
    const csv = [G, ...(GENERATION_TECH as readonly string[]).map((t) => t === 'diesel' ? 'DM-TEST,2026,generation_mwh,diesel,1000,reported,,complete' : `DM-TEST,2026,generation_mwh,${t},,reported,,not_applicable`)].join('\n');
    const s = await h.req('POST', '/v1/transition/submissions', { as: P.a, body: { jurisdiction: 'DM', agencyId: 'tag_dm_utility', kind: 'generation', period: '2026', title: 'Generation 2026 (C.5 test, not real data)', sourceStatement: 'C.5 onboarding test (synthetic values)', synthetic: false, csv } });
    expect(s.status, JSON.stringify(s.json)).toBe(201);
    const dec = (as: string, action: string) => h.req('POST', `/v1/transition/submissions/${s.json.id}/decision`, { as, body: { action } });
    expect((await dec(P.c, 'review')).status).toBe(403); // the publisher is not a reviewer
    expect((await dec(P.b, 'review')).json.state).toBe('reviewed');
    expect((await dec(P.b, 'approve')).status).toBe(403);
    expect((await dec(P.c, 'approve')).json.state).toBe('approved');
    // Once data refers to DM-TEST its boundary is fixed.
    expect((await post('/systems/DM-TEST/update', { boundaryNote: 'Changed after submission (attempt)' })).status).toBe(409);
    // Other countries' members see nothing of DM.
    expect((await h.req('GET', '/v1/transition/jurisdictions/DM/dashboard', { as: T.publisher })).status).toBe(404);
  });

  it('revocation: not of oneself; removes access at once; history keeps the actor; regional analysts are granted and revoked the same way', async () => {
    const [a] = await sys(`SELECT id FROM users WHERE email=$1`, [P.a]);
    const [admin] = await sys(`SELECT id FROM users WHERE email=$1`, [U.admin]);
    expect((await post('/jurisdictions/DM/members/revoke', { userId: admin.id, role: 'viewer' })).status).toBe(403);
    expect((await post('/jurisdictions/DM/members/revoke', { userId: a.id, role: 'contributor' })).json).toMatchObject({ action: 'revoked' });
    expect((await h.req('GET', '/v1/transition/submissions?jurisdiction=DM', { as: P.a })).status).toBeLessThan(500);
    expect((await sys(`SELECT count(*)::int n FROM transition_datasets WHERE jurisdiction='DM' AND submitted_by=$1`, [a.id]))[0].n).toBe(1);
    expect((await post('/jurisdictions/DM/members/revoke', { userId: a.id, role: 'contributor' })).status).toBe(404);
    expect((await post('/regional-analysts', { email: P.d, agencyId: 'tag_c5_regional', agencyName: 'Regional institution (C.5 test)' })).status).toBe(201);
    expect((await post('/regional-analysts', { email: P.d, agencyId: 'tag_c5_regional' })).json.action).toBe('unchanged');
    expect((await post('/regional-analysts', { email: U.admin, agencyId: 'tag_c5_regional' })).status).toBe(403);
    expect((await post('/regional-analysts', { email: P.b, agencyId: 'tag_dm_utility' })).status).toBe(422);
    expect((await h.req('GET', '/v1/transition/regional?period=2025', { as: P.d })).status).toBe(200);
    const [d] = await sys(`SELECT id FROM users WHERE email=$1`, [P.d]);
    expect((await post('/regional-analysts/revoke', { userId: d.id })).status).toBe(200);
    const audits = await sys(`SELECT action FROM audit_events WHERE action LIKE 'transition.admin.%' ORDER BY id`);
    expect(new Set(audits.map((x: any) => x.action))).toEqual(new Set(['transition.admin.jurisdiction.created', 'transition.admin.agency.created', 'transition.admin.system.created', 'transition.admin.system.updated',
      'transition.admin.system.removed', 'transition.admin.role.granted', 'transition.admin.role.revoked', 'transition.admin.regional.granted', 'transition.admin.regional.revoked']));
  });
});
