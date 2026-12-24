// C.11C: a copy of one's own data that comes in parts shows ONE state. Found by an independent review: when one record disappeared and another came
// between two parts, the count was right and the copy called itself complete, although it had never been the state of any moment. Synthetic data only.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const ME = 'usr_driver', sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const start = async () => (await h.req('POST', '/v1/me/export', { as: U.driver, body: {} })).json;
const part = (id: string, after: string) => h.req('POST', `/v1/me/export/${id}/parts`, { as: U.driver, body: { after } });
/** One notification at this place in time. */
const note = (id: string, at: string) => sys(`INSERT INTO notifications (id, user_id, kind, title, body, created_at) VALUES ($1,$2,'session',$1,'SYNTHETIC',$3)`, [id, ME, at]);
beforeAll(async () => {
  h = await harness();
  await sys(`INSERT INTO notifications (id, user_id, kind, title, body, created_at) SELECT 'c11c_' || lpad(n::text, 5, '0'), $1, 'session', 'c11c_' || lpad(n::text, 5, '0'), 'SYNTHETIC', '2026-01-01T00:00:00Z'::timestamptz + n * interval '1 second' FROM generate_series(1, 30000) n`, [ME]);
});
beforeEach(async () => { await sys(`DELETE FROM data_requests WHERE user_id=$1`, [ME]); }); // the daily limit is not the subject here
afterAll(async () => { await h.close(); });

describe('something changes between two parts', () => {
  for (const [what, change] of [
    ['one record goes and another comes, so that the count stays right', async () => { await sys(`DELETE FROM notifications WHERE id='c11c_00001'`); await note('c11c_new_a', '2026-02-01T00:00:00Z'); }],
    ['a record that was given already is deleted', () => sys(`DELETE FROM notifications WHERE id='c11c_00002'`)],
    ['a record that was not given yet is deleted', () => sys(`DELETE FROM notifications WHERE id='c11c_29999'`)],
    ['a record comes at a place that was passed already', () => note('c11c_new_b', '2026-01-01T00:00:00.5Z')],
    ['a record comes at the end', () => note('c11c_new_c', '2026-03-01T00:00:00Z')],
    ['the words of a record that was given already change', () => sys(`UPDATE notifications SET body='SYNTHETIC other words' WHERE id='c11c_00003'`)],
    ['a record of another list changes', () => sys(`UPDATE vehicles SET plate='SYN ' || (random() * 1000)::int WHERE owner_user_id=$1`, [ME])],
  ] as [string, () => Promise<unknown>][]) it(`${what}: the rest is refused, and the reason is said`, async () => {
    const copy = await start(); expect(copy.completeness.complete).toBe(false);
    await change();
    const r = await part(copy.requestId, copy.completeness.next); expect(r.status).toBe(409);
    expect(r.json.error).toMatchObject({ code: 'conflict', details: { reason: 'changed_meanwhile' } }); expect(r.json.records).toBeUndefined();
  });
});

describe('nothing of the copy changes', () => {
  it('the parts join to one state, with the numbers that the first one gave, although the person goes on working and the copy itself is recorded', async () => {
    const copy = await start(); let next: string | null = copy.completeness.next; const got: Record<string, any[]> = Object.fromEntries(Object.keys(copy.completeness.stored).map((k) => [k, [...copy[k]]]));
    await sys(`INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, category, correlation_id, detail) VALUES (NULL, $1, 'driver', 'synthetic.later', 'config', 'c11c', '{}')`, [ME]);
    await sys(`UPDATE auth_sessions SET last_used_at = now() WHERE user_id=$1`, [ME]); await sys(`INSERT INTO notifications (id, user_id, kind, title, body) SELECT 'c11c_other', id, 'session', 'SYNTHETIC other person', 'SYNTHETIC' FROM users WHERE id <> $1 LIMIT 1`, [ME]);
    while (next) { const r = await part(copy.requestId, next); expect(r.status, JSON.stringify(r.json).slice(0, 200)).toBe(200); for (const [k, v] of Object.entries(r.json.records)) got[k]!.push(...(v as any[])); next = r.json.next; }
    expect(Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.length]))).toEqual(copy.completeness.stored); // exactly, not "at least"
    expect(got.accountActivity!.some((a) => a.action === 'synthetic.later')).toBe(false);
  });
  it('a copy whose state is not known, for example one begun before an update, cannot be continued', async () => {
    const copy = await start(); await sys(`UPDATE data_requests SET result='{"sizeBytes":1}' WHERE id=$1`, [copy.requestId]);
    expect((await part(copy.requestId, copy.completeness.next)).status).toBe(409);
  });
  it('the record of the request holds a checksum and no personal data', async () => {
    const copy = await start(), [row] = await sys('SELECT result FROM data_requests WHERE id=$1', [copy.requestId]);
    expect(Object.keys(row.result).sort()).toEqual(['inParts', 'records', 'sizeBytes', 'state']); expect(JSON.stringify(row.result)).not.toMatch(/SYNTHETIC|@example/);
  });
  it('six copies asked for at the same moment: five are given, one is refused', async () => {
    const all = await Promise.all(Array.from({ length: 6 }, () => h.req('POST', '/v1/me/export', { as: U.synth1, body: {} }))); expect(all.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 429]);
  });
});
