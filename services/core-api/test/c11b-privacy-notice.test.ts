// C.11B, B65: two notices, each version acknowledged for itself; a draft never by a real person.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NOTICES, WORK_NOTICE } from '@tropos/shared';
import { harness, U } from './helpers';
import { describedAnswers } from './openapi';

let h: Awaited<ReturnType<typeof harness>>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const mine = async (as: string) => { const j = (await h.req('GET', '/v1/me/privacy', { as })).json; return { ...j, of: Object.fromEntries(j.notices.map((n: any) => [n.key, n])) }; };
const read = (as: string, version: string) => h.req('POST', '/v1/me/privacy', { as, body: { acknowledgeNotice: version } });
beforeAll(async () => { h = await harness(); describedAnswers(h, '/v1/me/privacy'); });
afterAll(async () => { await h.close(); });

describe('which notice, which version', () => {
  it('one notice does not count for the other, in either order', async () => {
    expect((await mine(U.harbour)).of).toMatchObject({ driver: { acknowledgedAt: null }, work: { acknowledgedAt: null, status: 'draft', canAcknowledge: true } });
    expect((await read(U.harbour, NOTICES.work.version)).status).toBe(200);
    const a = await mine(U.harbour); expect(a.of.work.acknowledgedAt).toBeTruthy(); expect(a.of.driver.acknowledgedAt).toBeNull(); expect(a.preferences.noticeVersion).toBeNull(); // what Tropos Driver and Operations read
    expect((await read(U.driver, NOTICES.driver.version)).status).toBe(200);
    const b = await mine(U.driver); expect(b.of.driver.acknowledgedAt).toBeTruthy(); expect(b.of.work.acknowledgedAt).toBeNull(); expect(b.preferences.noticeVersion).toBe(NOTICES.driver.version);
  });
  it('an earlier version is named and does not count; an unknown one is refused; the first time stays', async () => {
    await sys(`INSERT INTO privacy_notice_acknowledgements (user_id, notice, version, acknowledged_at) VALUES ('usr_energymgr','work','tropos-work-privacy-2026-01','2026-01-02T00:00:00Z')`);
    expect((await mine(U.energyMgr)).of.work).toMatchObject({ acknowledgedAt: null, earlier: [{ version: 'tropos-work-privacy-2026-01', acknowledgedAt: '2026-01-02T00:00:00.000Z' }] });
    expect((await read(U.energyMgr, 'tropos-work-privacy-2026-01')).status).toBe(400); expect((await read(U.energyMgr, 'x')).status).toBe(400);
    await read(U.energyMgr, NOTICES.work.version); const first = (await mine(U.energyMgr)).of.work.acknowledgedAt; h.advance(3_600_000); await read(U.energyMgr, NOTICES.work.version); expect((await mine(U.energyMgr)).of.work.acknowledgedAt).toBe(first);
  });
  it('is in the copy of one\'s own data, is recorded in the audit log, and cannot be changed afterwards', async () => {
    expect((await h.req('POST', '/v1/me/export', { as: U.energyMgr })).json.noticesRead).toHaveLength(2);
    expect((await sys(`SELECT count(*)::int n FROM audit_events WHERE action='privacy.notice.acknowledged' AND actor_user_id='usr_harbour' AND detail->>'notice'=$1`, [NOTICES.work.version]))[0].n).toBe(1);
    await expect(h.deps.db.tx({ tenantIds: [], userId: 'usr_harbour' }, (q) => q.query(`UPDATE privacy_notice_acknowledgements SET version='other'`))).rejects.toThrow(/permission denied/);
    expect((await h.deps.db.tx({ tenantIds: ['ten_harbour'], userId: 'usr_harbour' }, (q) => q.query('SELECT user_id FROM privacy_notice_acknowledgements'))).rows).toEqual([{ user_id: 'usr_harbour' }]); // nobody else's
  });
  it('a draft can be read and not acknowledged in production', async () => {
    const env = h.deps.cfg.TROPOS_ENV; h.deps.cfg.TROPOS_ENV = 'production';
    try {
      expect((await mine(U.tech)).of.work.canAcknowledge).toBe(false); const r = await read(U.tech, NOTICES.work.version); expect(r).toMatchObject({ status: 409, json: { error: { details: { reason: 'notice_is_draft' } } } });
      expect((await read(U.tech, NOTICES.driver.version)).status).toBe(409); expect((await h.req('POST', '/v1/me/privacy', { as: U.tech, body: { productUpdates: false } })).status).toBe(200); // the rest works
    } finally { h.deps.cfg.TROPOS_ENV = env; }
  });
});

describe('the text', () => {
  it('says that it is a draft in its version, names what is not decided, and promises nothing', () => {
    for (const n of Object.values(NOTICES)) expect(n.version.endsWith('-draft')).toBe(n.status === 'draft'); // an approved text needs a version of its own
    const text = WORK_NOTICE.map((s) => `${s.heading} ${s.text}`).join('\n'); expect(text).not.toMatch(/guarantee|compl(y|iant|ies) with|GDPR|we never share|always secure/i);
    expect(WORK_NOTICE.filter((s) => s.open).length).toBeGreaterThanOrEqual(5); expect(text).not.toMatch(/approved by (REAP|counsel)/i);
  });
});
