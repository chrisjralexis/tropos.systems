// C.11A (M03): the copy of one's own data leaves nothing out without saying it. Every person and record is synthetic.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OWN_LISTS, countOwn, positionOf, readOwn } from '../src/services/own-export';
import { harness, U } from './helpers';
import { describedAnswers } from './openapi';

let h: Awaited<ReturnType<typeof harness>>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const post = (path: string, as: string | undefined, body: unknown = {}) => h.req('POST', path, { as, body });
/** All parts, one object, as the apps do it (ownDataCopy in packages/api-client). */
async function copyFor(as: string) {
  const copy = (await post('/v1/me/export', as)).json, lists: Record<string, Record<string, unknown>[]> = {}; for (const k of Object.keys(copy.completeness.stored)) lists[k] = [...copy[k]];
  let next: string | null = copy.completeness.next;
  while (next) { const r = await post(`/v1/me/export/${copy.requestId}/parts`, as, { after: next }); expect(r.status, JSON.stringify(r.json).slice(0, 200)).toBe(200); for (const [k, v] of Object.entries(r.json.records)) lists[k]!.push(...(v as Record<string, unknown>[])); next = r.json.next; }
  return { lists, stored: copy.completeness.stored as Record<string, number> };
}
beforeAll(async () => { h = await harness(); describedAnswers(h, '/v1/me/export'); });
afterAll(async () => { await h.close(); });

describe('a large copy', () => {
  it('has every record: 25,000 notifications and 2,500 actions, more than one answer holds', async () => {
    const before = await h.deps.db.sys((q) => countOwn(q, 'usr_driver'));
    // Many at the same moment: the position is the time and the record, not the time alone.
    await sys(`INSERT INTO notifications (id, user_id, kind, title, body, created_at) SELECT 'ntf_c11a_' || n, 'usr_driver', 'session', 'SYNTHETIC ' || n, 'SYNTHETIC', '2026-01-01T00:00:00.123456Z'::timestamptz + (n / 500) * interval '1 minute' FROM generate_series(1, 25000) n`);
    await sys(`INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, category, correlation_id, detail, occurred_at) SELECT NULL, 'usr_driver', 'driver', 'synthetic.action', 'config', 'c11a-' || n, '{}', '2026-01-01T00:00:00Z'::timestamptz + n * interval '1 second' FROM generate_series(1, 2500) n`);
    const first = await post('/v1/me/export', U.driver);
    expect(first.json.completeness).toMatchObject({ complete: false, next: expect.any(String), stored: { notifications: before.notifications + 25_000, accountActivity: before.accountActivity + 2500 } }); // said in the first answer
    expect(Object.keys(OWN_LISTS).filter((k) => !Array.isArray(first.json[k]))).toEqual([]);
    const all = await copyFor(U.driver), titles = all.lists.notifications!.map((n) => String(n.title)).filter((t) => /^SYNTHETIC \d+$/.test(t));
    expect(titles).toHaveLength(25_000); expect(new Set(titles).size).toBe(25_000);
    expect(all.lists.accountActivity!.filter((a) => a.action === 'synthetic.action')).toHaveLength(2500);
    for (const [k, n] of Object.entries(all.stored)) expect(all.lists[k]!.length, k).toBeGreaterThanOrEqual(n);
  });
  it('is the same whatever the size of a part, and in order of time', async () => {
    const whole = await h.deps.db.sys((q) => readOwn(q, 'usr_driver', null, 100_000)), parts: any = {};
    for (let after: string | null = null, i = 0; i === 0 || after; i++) { const r: Awaited<ReturnType<typeof readOwn>> = await h.deps.db.sys((q) => readOwn(q, 'usr_driver', after, 777)); for (const [k, v] of Object.entries(r.records)) (parts[k] ??= []).push(...v); after = r.next; }
    expect(whole.next).toBeNull(); expect(parts).toEqual(whole.records);
    const t = whole.records.notifications!.map((n) => new Date(n.created_at as string).getTime()); expect(t).toEqual([...t].sort((a, b) => a - b));
  }, 60_000);
});

describe('whose data', () => {
  it('another person, and nobody, cannot go on with a copy; a position reaches the caller\'s records only', async () => {
    const mine = (await post('/v1/me/export', U.synth1)).json, big = await sys(`SELECT id FROM data_requests WHERE user_id='usr_driver' AND kind='export' LIMIT 1`);
    const last = Buffer.from(JSON.stringify(['notifications', null, null])).toString('base64url');
    expect((await post(`/v1/me/export/${big[0].id}/parts`, U.synth1, { after: last })).status).toBe(404); expect((await post(`/v1/me/export/${big[0].id}/parts`, undefined, { after: last })).status).toBe(401);
    const own = await post(`/v1/me/export/${mine.requestId}/parts`, U.synth1, { after: last }); expect(own.status).toBe(200); expect(JSON.stringify(own.json)).not.toContain('SYNTHETIC 1');
  });
  it('a position that is not ours is refused, and a copy of yesterday is over', async () => {
    const { requestId } = (await post('/v1/me/export', U.harbour)).json;
    for (const bad of ['x', Buffer.from('["users",null,null]').toString('base64url'), Buffer.from('["payments","2026-01-01 00:00:00+00\' OR 1=1","a"]').toString('base64url'), Buffer.from('{}').toString('base64url')]) { expect(positionOf(bad)).toBeNull(); expect((await post(`/v1/me/export/${requestId}/parts`, U.harbour, { after: bad })).status).toBe(400); }
    await sys(`UPDATE data_requests SET requested_at = requested_at - interval '25 hours' WHERE id=$1`, [requestId]);
    expect((await post(`/v1/me/export/${requestId}/parts`, U.harbour, { after: Buffer.from('["payments",null,null]').toString('base64url') })).status).toBe(404);
  });
  it('parts do not count for the daily limit, and new copies do', async () => {
    const as = U.operator, id = (await post('/v1/me/export', as)).json.requestId; for (let i = 0; i < 7; i++) expect((await post(`/v1/me/export/${id}/parts`, as, { after: Buffer.from('["accountActivity",null,null]').toString('base64url') })).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await post('/v1/me/export', as)).status).toBe(200); expect((await post('/v1/me/export', as)).status).toBe(429);
  });
});

it('every table that holds a person is in the copy or in this list, with the reason (a new table makes this fail)', async () => {
  const cols = await sys(`SELECT table_name t, column_name c FROM information_schema.columns WHERE table_schema='public' AND column_name IN ('user_id','subject_user_id','owner_user_id','reporter_user_id','assignee_user_id','author_user_id','observer_user_id','grantee_user_id','driver_user_id','accepted_user_id','uploaded_by') ORDER BY 1, 2`);
  const included = new Set(Object.values(OWN_LISTS).flatMap((l) => [...l.from.matchAll(/(?:^|JOIN )([a-z_]+)/g)].map((m) => m[1])));
  const others: Record<string, string> = {
    users: 'the account itself, under "user"', privacy_preferences: 'under "privacy"', idempotency_keys: 'technical, removed after a day', security_events: 'named in notIncluded', field_sync_operations: 'the applied record is in the field lists; what was refused belongs to the supervisor',
    transition_members: 'the role is a record of the authority', transition_regional_members: 'the role is a record of the authority', transition_invitations: 'an invitation is a record of who invites', invitations: 'an invitation is a record of who invites',
    fleet_plan_items: 'a plan of the organisation', support_access_grants: 'a decision of the customer organisation', maintenance_plans: 'a record of the organisation', work_orders: 'a record of the organisation', inspections: 'a record of the organisation',
  };
  expect(cols.map((x) => x.t).filter((t, i, a) => a.indexOf(t) === i && !included.has(t) && !others[t])).toEqual([]);
});
