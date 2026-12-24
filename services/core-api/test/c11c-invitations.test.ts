// C.11C: one valid link for each person, organisation and role; and access that was taken away does not come back through an older link. Synthetic people only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const T = 'ten_harbour', post = (as: string | undefined, path: string, body: unknown = {}) => h.req('POST', path, { as, body });
const invite = async (email: string, role = 'energy_owner', more = {}) => { const r = await post(U.admin, '/v1/invitations', { tenantId: T, email, role, ...more }); expect(r.status).toBe(201); return r.json as { id: string; token: string }; };
const accept = (token: string) => post(undefined, '/v1/invitations/accept', { token, displayName: 'SYNTHETIC invited' });
const pending = async (email: string) => (await h.req('GET', '/v1/invitations', { as: U.admin })).json.data.filter((i: any) => i.email === email && i.state === 'pending');
const roles = (userId: string) => h.deps.db.sys((q) => q.query<any>('SELECT role, site_ids FROM memberships WHERE tenant_id=$1 AND user_id=$2 ORDER BY role', [T, userId])).then((r) => r.rows);
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('one valid link', () => {
  it('inviting again replaces the link before; another role keeps its own', async () => {
    const mail = 'c11c.again@example.invalid', a = await invite(mail), other = await invite(mail, 'energy_manager'), b = await invite('C11C.Again@example.invalid');
    expect((await pending(mail)).map((i: any) => i.id).sort()).toEqual([b.id, other.id].sort());
    expect((await accept(a.token)).status).toBe(422); expect((await accept(b.token)).status).toBe(201); expect((await accept(other.token)).status).toBe(201);
  });
  it('five at the same moment leave one', async () => {
    const mail = 'c11c.five@example.invalid', all = await Promise.all([1, 2, 3, 4, 5].map(() => invite(mail))); expect(await pending(mail)).toHaveLength(1);
    expect((await Promise.all(all.map((i) => accept(i.token)))).map((r) => r.status).sort()).toEqual([201, 422, 422, 422, 422]);
  });
});

describe('access that was taken away', () => {
  const join = async (mail: string) => (await accept((await invite(mail)).token)).json.userId as string;
  it('does not come back through an open link for the same role', async () => {
    const mail = 'c11c.removed@example.invalid', id = await join(mail), open = await invite(mail);
    expect((await post(U.admin, '/v1/memberships/revoke', { tenantId: T, userId: id, role: 'energy_owner' })).status).toBe(200);
    expect((await accept(open.token)).status).toBe(422); expect(await roles(id)).toEqual([]);
  });
  it('a deactivated account loses its open links, and cannot take a new one', async () => {
    const mail = 'c11c.off@example.invalid', id = await join(mail), open = await invite(mail, 'energy_manager');
    expect((await post(U.admin, `/v1/users/${id}/deactivate`, { reason: 'SYNTHETIC' })).status).toBe(200); expect((await accept(open.token)).status).toBe(422);
    const later = await invite(mail, 'energy_manager'), r = await accept(later.token); expect(r.status).toBe(403); expect(r.json.error.message).toMatch(/deactivated/); expect((await roles(id)).map((x) => x.role)).toEqual(['energy_owner']);
    expect((await post(U.admin, `/v1/users/${id}/reactivate`)).status).toBe(200); expect((await accept(later.token)).status).toBe(201); // the refused attempt did not use it up
  });
  it('access that was narrowed to one facility is not widened by an older link', async () => {
    const mail = 'c11c.narrow@example.invalid', id = await join(mail), open = await invite(mail);
    expect((await post(U.admin, '/v1/memberships', { tenantId: T, userId: id, role: 'energy_owner', siteIds: ['esite_harbour_cold'] })).status).toBe(201);
    expect((await accept(open.token)).status).toBe(422); expect(await roles(id)).toEqual([{ role: 'energy_owner', site_ids: ['esite_harbour_cold'] }]);
  });
  it('a request without a reason, or with nonsense, is not a fault of the server', async () => {
    const id = await join('c11c.reason@example.invalid'); for (const b of [null, 7, { reason: { a: 1 } }]) expect([200, 400]).toContain((await post(U.admin, `/v1/users/${id}/deactivate`, b)).status); expect((await post(U.admin, `/v1/users/${id}/deactivate`)).status).toBe(200);
  });
});
