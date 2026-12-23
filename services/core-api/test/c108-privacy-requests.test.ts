// C.10.8 (N10): platform administrators see requests about personal data, one with its history, and nothing is erased for good before REAP
// has decided who approves it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); }); // the default: PRIVACY_ERASURE is off
afterAll(async () => { await h.close(); });
const audited = async (action: string) => Number((await h.deps.db.sys((q) => q.query<{ n: number }>('SELECT count(*)::int n FROM audit_events WHERE action=$1', [action]))).rows[0]!.n);

describe('requests about personal data, seen by an administrator', () => {
  let erasure: string, copy: string;
  it('a request appears as waiting, with the time of the oldest and the number of people who can see it', async () => {
    const empty = await h.req('GET', '/v1/privacy/requests', { as: U.admin });
    expect(empty.json).toMatchObject({ waiting: 0, oldestWaitingSince: null, administrators: 2, erasure: 'off', data: [], truncated: false });
    erasure = (await h.req('POST', '/v1/me/erasure', { as: U.synth1, body: { confirm: 'ERASE MY ACCOUNT', reason: 'I moved abroad' } })).json.id;
    copy = (await h.req('POST', '/v1/me/export', { as: U.driver })).json.requestId;
    const list = (await h.req('GET', '/v1/privacy/requests', { as: U.admin })).json;
    expect(list).toMatchObject({ waiting: 1 });
    expect(list.oldestWaitingSince).toBe(list.data.find((x: { id: string }) => x.id === erasure).requestedAt);
    expect(list.data.map((x: { id: string; state: string }) => [x.id, x.state])).toEqual([[erasure, 'pending'], [copy, 'completed']]);
    expect(JSON.stringify(list)).not.toMatch(/abroad|@/); // the list says who by id only, and not why
  });
  it('one request: the words of the person, what stands in the way and what has happened; opening it is recorded', async () => {
    const seen = await audited('privacy.request.viewed');
    const r = (await h.req('GET', `/v1/privacy/requests/${erasure}`, { as: U.admin })).json;
    expect(r).toMatchObject({ id: erasure, kind: 'erasure', state: 'pending', note: 'I moved abroad', noteFrom: 'person', decidedBy: null, person: { erasedAt: null } });
    expect(r.person.displayName).toBeTruthy();
    expect(r.obstacles[0]).toBe('erasure_off');
    expect(r.history.map((e: { action: string }) => e.action)).toEqual(['privacy.request.viewed', 'privacy.erasure.requested']);
    expect(JSON.stringify(r)).not.toMatch(/@/); // no address: it is not needed to see where a request stands
    expect(await audited('privacy.request.viewed')).toBe(seen + 1);
    const e = (await h.req('GET', `/v1/privacy/requests/${copy}`, { as: U.admin })).json;
    expect(e).toMatchObject({ kind: 'export', state: 'completed', obstacles: [], note: null, noteFrom: null });
    expect(e.history.map((x: { action: string }) => x.action)).toEqual(['privacy.request.viewed', 'privacy.export.generated']);
  });
  it('nobody else sees a request: not the person who asked, not an administrator of their organisation, not another organisation', async () => {
    for (const as of [U.synth1, U.orgAdmin, U.operator, U.greenOp, U.energyMgr, U.ministry]) {
      expect((await h.req('GET', '/v1/privacy/requests', { as })).status, as).toBe(403);
      expect((await h.req('GET', `/v1/privacy/requests/${erasure}`, { as })).status, as).toBe(403);
    }
    expect((await h.req('GET', `/v1/privacy/requests/${erasure}`)).status).toBe(401);
    expect((await h.req('GET', '/v1/privacy/requests/dsr_nothing', { as: U.admin })).status).toBe(404);
  });
  it('erasing is refused while it is switched off and changes nothing; a request can still be declined', async () => {
    const before = (await h.deps.db.sys((q) => q.query('SELECT email, display_name, erased_at FROM users ORDER BY id'))).rows;
    const no = await h.req('POST', `/v1/privacy/requests/${erasure}/decide`, { as: U.admin, body: { decision: 'approve', note: 'verified by phone' } });
    expect([no.status, no.json.error.message]).toEqual([409, expect.stringContaining('REAP has not decided yet who approves it')]);
    expect((await h.deps.db.sys((q) => q.query('SELECT email, display_name, erased_at FROM users ORDER BY id'))).rows).toEqual(before);
    expect((await h.req('GET', '/v1/privacy/requests', { as: U.admin })).json.waiting).toBe(1);
    expect((await h.req('POST', `/v1/privacy/requests/${erasure}/decide`, { as: U.admin, body: { decision: 'reject', note: 'withdrawn by the person' } })).json).toMatchObject({ state: 'rejected', erased: null });
    const r = (await h.req('GET', `/v1/privacy/requests/${erasure}`, { as: U.admin })).json;
    expect(r).toMatchObject({ state: 'rejected', note: 'withdrawn by the person', noteFrom: 'administrator', obstacles: [] });
    expect(r.history.map((e: { action: string }) => e.action)).toContain('privacy.erasure.rejected');
  });
});
