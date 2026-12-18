// Phase C.7.1, defect C7-05: a contribution must not advance (review, accept) or remain readable once a consent it relied
// on has expired or been revoked. Re-granting consent never revives a withdrawn contribution. Accepted history is
// immutable; what an institution may do with an accepted contribution after consent ends is an institutional policy
// decision (DEC-C7-03), not decided here. Races run on PostgreSQL only. Synthetic data and @example.invalid people.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

const PG = !!process.env.TEST_DATABASE_URL;
let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const REAP_ADMIN = 'c7.reap.admin@example.invalid', GREEN_ADMIN = 'c7.green.admin@example.invalid', GOG_ADMIN = U.orgAdmin;
const CONTRIB = 'transition.contributor@example.invalid', REVIEWER = 'transition.reviewer@example.invalid', PUBLISHER = 'transition.publisher@example.invalid';
const IND = 'ops.charging_sessions';
const consent = (as: string, tenantId: string, extra: Record<string, unknown> = {}) => h.req('POST', '/v1/ecosystem/consents', { as, body: { tenantId, jurisdiction: 'GD', indicator: IND, ...extra } });
const revoke = (as: string, tenantId: string) => h.req('POST', '/v1/ecosystem/consents/revoke', { as, body: { tenantId, jurisdiction: 'GD', indicator: IND } });
const submit = () => h.req('POST', '/v1/transition/jurisdictions/GD/contributions', { as: CONTRIB, body: { indicator: IND, period: '2026', agencyId: 'tag_gd_utility' } });
const decide = (id: string, as: string, action: string, note?: string) => h.req('POST', `/v1/transition/contributions/${id}/decision`, { as, body: { action, ...(note ? { note } : {}) } });
const detail = (id: string, as = REVIEWER) => h.req('GET', `/v1/transition/contributions/${id}`, { as });
const day = 86_400_000;
/** Date (YYYY-MM-DD) `n` days after the harness clock; consent expires at 00:00 UTC on that date. */
const inDays = (n: number) => new Date(h.deps.now().getTime() + n * day).toISOString().slice(0, 10);
const toInstant = (date: string) => new Date(`${date}T00:00:00Z`).getTime() - h.deps.now().getTime();

beforeAll(async () => {
  h = await harness({ CROSS_PRODUCT_REPORTING: 'on' });
  for (const [id, email, tenant] of [['usr_c7_reap_admin', REAP_ADMIN, 'ten_reap'], ['usr_c7_green_admin', GREEN_ADMIN, 'ten_green']]) {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC C.7 admin',false)`, [id, email]);
    await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ($1,$2,'org_admin')`, [id, tenant]);
  }
  expect((await consent(REAP_ADMIN, 'ten_reap')).status).toBe(201);
  expect((await consent(GOG_ADMIN, 'ten_gog')).status).toBe(201);
});
afterAll(async () => { await h.close(); });

describe('C7-05 consent expiry during institutional review', () => {
  it('review is refused after a relied-on consent expires, and the contribution is withdrawn (exact boundary)', async () => {
    const exp = inDays(2);
    expect((await consent(GREEN_ADMIN, 'ten_green', { expiresOn: exp })).status).toBe(201);
    const s = await submit();
    expect(s.status, JSON.stringify(s.json)).toBe(201);
    // One millisecond before expiry the consent still holds: the contribution is readable.
    h.advance(toInstant(exp) - 1);
    expect((await detail(s.json.id)).json.state).toBe('submitted');
    // At exactly the expiry instant the consent is no longer active.
    h.advance(1);
    const r = await decide(s.json.id, REVIEWER, 'review');
    expect(r.status).toBe(409);
    expect(r.json.error.message).toMatch(/consent/i);
    const d = (await detail(s.json.id)).json;
    expect(d.state).toBe('withdrawn');
    expect(d.contribution).toBeNull(); // figures are no longer shown once consent has ended
    expect(d.history.at(-1)).toMatchObject({ to: 'withdrawn', role: 'system', note: expect.stringMatching(/expired/) });
  });

  it('acceptance is refused after expiry even when the review happened in time', async () => {
    const exp = inDays(2);
    expect((await consent(GREEN_ADMIN, 'ten_green', { expiresOn: exp })).status).toBe(201);
    const s = await submit();
    expect(s.status, JSON.stringify(s.json)).toBe(201);
    expect((await decide(s.json.id, REVIEWER, 'review')).status).toBe(200);
    h.advance(toInstant(exp));
    expect((await decide(s.json.id, PUBLISHER, 'accept')).status).toBe(409);
    expect((await detail(s.json.id)).json.state).toBe('withdrawn');
  });

  it('the list withdraws open contributions whose consent expired, so none is shown as still under review', async () => {
    const exp = inDays(2);
    expect((await consent(GREEN_ADMIN, 'ten_green', { expiresOn: exp })).status).toBe(201);
    const s = await submit();
    h.advance(toInstant(exp));
    const list = (await h.req('GET', '/v1/transition/jurisdictions/GD/contributions', { as: REVIEWER })).json.data as any[];
    expect(list.find((x) => x.id === s.json.id).state).toBe('withdrawn');
    const open = await sys(`SELECT k.id FROM ecosystem_contributions k JOIN ecosystem_consents c ON c.id = ANY(k.consent_ids)
      WHERE k.state IN ('submitted','reviewed') AND (c.revoked_at IS NOT NULL OR (c.expires_at IS NOT NULL AND c.expires_at <= $1))`, [h.deps.now().toISOString()]);
    expect(open).toEqual([]);
  });

  it('re-granting consent never revives a withdrawn contribution; a new submission is needed', async () => {
    const before = (await sys(`SELECT id FROM ecosystem_contributions WHERE state='withdrawn'`)).map((x) => x.id);
    expect(before.length).toBeGreaterThan(0);
    expect((await consent(GREEN_ADMIN, 'ten_green')).status).toBe(201);
    for (const id of before) {
      expect((await detail(id)).json.state).toBe('withdrawn');
      expect((await decide(id, REVIEWER, 'review')).status).toBe(409);
    }
    const s = await submit();
    expect(s.status, JSON.stringify(s.json)).toBe(201);
    expect(s.json.version).toBeGreaterThan(1);
  });

  it('accepted history is immutable: a later expiry or revocation does not change or remove it', async () => {
    const open = (await sys(`SELECT id FROM ecosystem_contributions WHERE state='submitted'`))[0];
    expect((await decide(open.id, REVIEWER, 'review')).status).toBe(200);
    expect((await decide(open.id, PUBLISHER, 'accept')).status).toBe(200);
    expect((await revoke(GREEN_ADMIN, 'ten_green')).json.withdrawnContributions).toBe(0);
    const d = (await detail(open.id)).json;
    expect(d.state).toBe('accepted');
    expect(d.contribution).not.toBeNull();
    expect(d.consentEndedSinceAcceptance).toBe(true); // stated, so the institution can apply its own policy (DEC-C7-03)
    await expect(sys(`UPDATE ecosystem_contributions SET state='withdrawn' WHERE id=$1`, [open.id])).rejects.toThrow();
    expect((await consent(GREEN_ADMIN, 'ten_green')).status).toBe(201);
  });

  it('explicit revocation and expiry are recorded differently', async () => {
    const ev = await sys(`SELECT note FROM ecosystem_contribution_events WHERE to_state='withdrawn' ORDER BY id`);
    expect(ev.some((x) => /expired/.test(x.note))).toBe(true);
    const exp = inDays(5);
    await revoke(GREEN_ADMIN, 'ten_green');
    expect((await consent(GREEN_ADMIN, 'ten_green', { expiresOn: exp })).status).toBe(201);
    const s = await submit();
    expect(s.status, JSON.stringify(s.json)).toBe(201);
    await revoke(GREEN_ADMIN, 'ten_green');
    expect((await detail(s.json.id)).json.history.at(-1).note).toMatch(/revoked/);
    expect((await consent(GREEN_ADMIN, 'ten_green')).status).toBe(201);
  });
});

describe.skipIf(!PG)('C7-05 races (PostgreSQL)', () => {
  it('acceptance racing a revocation: never an accepted contribution whose consent was revoked before acceptance', async () => {
    for (let i = 0; i < 5; i++) {
      const s = await submit();
      expect(s.status, `iteration ${i}: ${JSON.stringify(s.json)}`).toBe(201);
      expect((await decide(s.json.id, REVIEWER, 'review')).status).toBe(200);
      await Promise.all([decide(s.json.id, PUBLISHER, 'accept'), revoke(GREEN_ADMIN, 'ten_green')]);
      const bad = await sys(`SELECT k.id FROM ecosystem_contributions k JOIN ecosystem_consents c ON c.id = ANY(k.consent_ids)
        JOIN ecosystem_contribution_events e ON e.contribution_id = k.id AND e.to_state = 'accepted'
        WHERE k.id=$1 AND c.revoked_at IS NOT NULL AND c.revoked_at < e.at`, [s.json.id]);
      expect(bad, `iteration ${i}`).toEqual([]);
      const st = (await detail(s.json.id)).json.state;
      expect(['accepted', 'withdrawn']).toContain(st);
      expect((await consent(GREEN_ADMIN, 'ten_green')).status).toBe(201);
    }
  });
});
