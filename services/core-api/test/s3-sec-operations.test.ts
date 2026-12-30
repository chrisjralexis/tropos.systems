// Independent security review of stage 3: Tropos Operations as evidence.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHARGER_QUESTIONS } from '@tropos/shared';
import { U } from './helpers';
import { bench3, slugOf, type Bench } from './s3-bench';

let b: Bench; const NET = 'ten_secnet', REF = `operations.chargers:${NET}`, Q = CHARGER_QUESTIONS;
const site = (id: string, tenant = NET, host: string | null = null) => b.sys(`INSERT INTO sites (id, tenant_id, host_tenant_id, network, name, address, parish, lat, lng, access, lifecycle, hours) VALUES ($1,$2,$3,'sec',$1,'SYNTHETIC','St George',12,-61,'public','live','24 h')`, [id, tenant, host]);
const chargers = (prefix: string, siteId: string, n: number, seenMin: number, tenant = NET) => b.sys(`INSERT INTO chargers (id, tenant_id, site_id, ocpp_id, protocol, adapter, last_seen_at, lifecycle) SELECT $1 || i, $2, $3, upper($1 || i), 'ocpp1.6j', 'csms.test', $4, 'live' FROM generate_series(1, $5::int) i`, [prefix, tenant, siteId, b.at(-seenMin), n]);
const grant = (id: string, tenant: string, perms: string, user = 'usr_admin') => b.sys(`INSERT INTO support_access_grants (id, grantee_user_id, tenant_id, permissions, reason, approval_id, starts_at, expires_at) VALUES ($1,$2,$3,$4,'SYNTHETIC','apr_sec',$5,$6)`, [id, user, tenant, perms, b.at(-60), b.at(300)]);
beforeAll(async () => {
  b = await bench3({ AI_PROVIDER: 'mock' });
  await b.sys(`INSERT INTO approval_requests (id,kind,tenant_id,payload,reason,requested_by,requested_at,expires_at,state) VALUES ('apr_sec','support_access','ten_reap','{}','SYNTHETIC reason','usr_admin2',$1,$2,'approved')`, [b.at(-60), b.at(600)]);
  await b.sys(`INSERT INTO tenants (id, slug, name, kind, plan_id) VALUES ($1,'secnet','SYNTHETIC network','cpo','internal')`, [NET]);
  await site('sec-a'); await site('sec-b'); await chargers('chg_sec_a', 'sec-a', 2, 1); await chargers('chg_sec_b', 'sec-b', 3, 500);
});
afterAll(async () => { await b.h.close(); });

describe('what somebody with a part of the network is told', () => {
  // was FINDING 4: the role that covers every site gives no right to chargers, but it switches off the sentence that says that these are not all.
  it('a second role without a right to chargers does not turn "the sites you can see" into "this network"', async () => {
    const as = await b.person('usr_sec_two', NET, 'site_owner', ['sec-a']); expect((await b.said(REF, as)).text('value:summary')).toMatch(/^2 chargers at the sites you can see/);
    await b.person('usr_sec_two', NET, 'org_admin'); const e = await b.said(REF, as);
    expect(JSON.stringify(e)).not.toMatch(/chg_sec_b/);
    expect(e.text('value:summary')).toMatch(/^2 chargers at the sites you can see/); expect(e.evidence[0].limitations.join(' ')).toMatch(/Only the sites that you can see are counted/);
  });
  // was FINDING 5: a host has the right to see its chargers, but they belong to the operator: the evidence says that there are none.
  it('the owner of a place where another company runs the chargers is not told that there are none', async () => {
    await b.sys(`INSERT INTO tenants (id, slug, name, kind, plan_id) VALUES ('ten_sechost','sechost','SYNTHETIC host','site_host','internal')`); await site('sec-host', NET, 'ten_sechost'); await chargers('chg_sec_h', 'sec-host', 1, 1);
    const as = await b.person('usr_sec_host', 'ten_sechost', 'site_owner', ['sec-host']), e = await b.said('operations.chargers:ten_sechost', as); await b.sys(`DELETE FROM chargers WHERE site_id='sec-host'`);
    expect(e.text('value:summary')).not.toMatch(/nothing to investigate/);
  });
});

describe('support access of a platform administrator', () => {
  it('a grant opens this organisation only, for as long as it lasts, and only with this permission', async () => {
    expect((await b.open(REF, U.admin)).status).toBe(404); await grant('sag_sec_1', NET, '{energy.read}'); expect((await b.open(REF, U.admin)).status).toBe(404);
    await grant('sag_sec_2', NET, '{chargers.read}'); expect((await b.said(REF, U.admin)).text('value:summary')).toMatch(/^5 chargers of this network/); expect((await b.open('operations.chargers:ten_reap', U.admin)).status).toBe(404);
    // Narrowed to another organisation, the grant is not there.
    expect((await b.h.req('GET', `/v1/intelligence/evidence/${REF}`, { as: U.admin, tenant: 'ten_reap' })).status).toBe(404);
    expect((await b.h.req('GET', `/v1/intelligence/evidence/${REF}`, { as: U.admin, tenant: NET })).status).toBe(200);
    await b.sys(`UPDATE support_access_grants SET revoked_at=$1 WHERE id='sag_sec_2'`, [b.at(0)]); expect((await b.open(REF, U.admin)).status).toBe(404); expect((await b.ask(REF, Q[1], U.admin)).status).toBe(404);
  });
});

describe('memberships in several organisations', () => {
  it('the site list of one organisation is not applied to the other, and the header narrows', async () => {
    const as = await b.person('usr_sec_multi', NET, 'charge_operator', ['sec-a']); await b.person('usr_sec_multi', 'ten_reap', 'charge_operator', null);
    expect((await b.said(REF, as)).text('value:summary')).toMatch(/^2 chargers at the sites you can see/); expect((await b.said('operations.chargers:ten_reap', as)).text('value:summary')).toMatch(/of this network/);
    expect((await b.h.req('GET', `/v1/intelligence/evidence/${REF}`, { as, tenant: 'ten_reap' })).status).toBe(404); expect((await b.h.req('GET', `/v1/intelligence/evidence/${REF}`, { as, tenant: NET })).status).toBe(200);
  });
  it('a suspended organisation has no evidence for anybody, and a disabled user is not signed in', async () => {
    const as = await b.person('usr_sec_susp', NET, 'charge_operator'); expect((await b.open(REF, as)).status).toBe(200);
    await b.sys(`UPDATE tenants SET status='suspended' WHERE id=$1`, [NET]); expect((await b.open(REF, as)).status).toBe(404); expect((await b.ask(REF, Q[0], as)).status).toBe(404); await b.sys(`UPDATE tenants SET status='active' WHERE id=$1`, [NET]);
    await b.sys(`UPDATE users SET disabled_at=$1 WHERE id='usr_sec_susp'`, [b.at(0)]); expect((await b.open(REF, as)).status).toBe(401);
  });
  it('odd references: the same 404, whatever the letters and the length', async () => {
    const as = await b.person('usr_sec_odd', NET, 'charge_operator'), like = (await b.open('operations.chargers:ten_nobody', as)).json.error.message;
    for (const ref of [`OPERATIONS.CHARGERS:${NET}`, `operations.chargers:${NET.toUpperCase()}`, `operations.chargers:${NET}%20`, `operations.chargers:${NET}%0A`, `operations.chargers:${NET}%00`, `operations.chargers%3A${'a'.repeat(5000)}`, 'operations.chargers:*', 'operations.chargers:', '__proto__.constructor:x', `operations.chargers:${NET},ten_reap`, `operations.chargers:${encodeURIComponent('ten_é')}`]) {
      const r = await b.h.app.request(`/v1/intelligence/evidence/${ref}`, { headers: { authorization: `Bearer ${await b.h.token(as)}` } }); expect(r.status, ref).toBe(404); expect(((await r.json()) as any).error.message, ref).toBe(like);
    }
  });
});

describe('a large network', () => {
  // was FINDING 1: the state of the whole evidence is hashed once for every statement, on the thread that serves everybody.
  it('some thousand silent chargers: opening it does not stop the service for seconds', async () => {
    const BIG = 'ten_secbig'; await b.sys(`INSERT INTO tenants (id, slug, name, kind, plan_id) VALUES ($1,'secbig','SYNTHETIC network','cpo','internal')`, [BIG]); const as = await b.person('usr_sec_big', BIG, 'charge_operator');
    await b.sys(`INSERT INTO sites (id, tenant_id, network, name, address, parish, lat, lng, access, lifecycle, hours) SELECT 'sec-big-' || i, $1, 'sec', 'Place ' || i, 'SYNTHETIC', 'St George', 12, -61, 'public', 'live', '24 h' FROM generate_series(1, 1000) i`, [BIG]);
    await b.h.token(as); const took: Record<number, number> = {}; let have = 0;
    for (const n of [1000, 2000, 4000]) {
      await b.sys(`INSERT INTO chargers (id, tenant_id, site_id, ocpp_id, protocol, adapter, last_seen_at, lifecycle) SELECT 'chg_big_' || i, $1, 'sec-big-' || (i % 1000 + 1), 'BIG-' || i, 'ocpp1.6j', 'csms.test', $2, 'live' FROM generate_series($3::int, $4::int) i`, [BIG, b.at(-500), have + 1, n]); have = n;
      // The longest time in which this process answered nobody.
      let worst = 0, last = performance.now(); const beat = setInterval(() => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; }, 5);
      const t0 = performance.now(), r = await b.h.app.request(`/v1/intelligence/evidence/operations.chargers:${BIG}`, { headers: { authorization: `Bearer ${await b.h.token(as)}` } }), size = (await r.text()).length; await new Promise((z) => setTimeout(z, 20)); clearInterval(beat);
      expect(r.status).toBe(200); took[n] = Math.round(worst); console.log(`chargers ${n}: total ${Math.round(performance.now() - t0)} ms, blocked ${Math.round(worst)} ms, answer ${Math.round(size / 1024)} KB`);
    }
    expect(took[4000]!, JSON.stringify(took)).toBeLessThan(1500);
  }, 110_000);
  // was FINDING 1: for every charger, the open alarms of the whole platform are read through (no index by charger).
  it('the time of the query follows the size of the network, not its square', async () => {
    const L = 'ten_seclarge'; await b.sys(`INSERT INTO tenants (id, slug, name, kind, plan_id) VALUES ($1,'seclarge','SYNTHETIC network','cpo','internal')`, [L]); const as = await b.person('usr_sec_large', L, 'charge_operator'); await site('sec-large', L); await b.h.token(as); const took: Record<number, number> = {}; let have = 0;
    for (const n of [1000, 4000]) {
      await b.sys(`INSERT INTO chargers (id, tenant_id, site_id, ocpp_id, protocol, adapter, last_seen_at, lifecycle) SELECT 'chg_large_' || i, $1, 'sec-large', 'LARGE-' || i, 'ocpp1.6j', 'csms.test', $2, 'live' FROM generate_series($3::int, $4::int) i`, [L, b.at(0), have + 1, n]);
      await b.sys(`INSERT INTO alarms (id, tenant_id, charger_id, vendor_code, severity, message, source, raised_at) SELECT 'alm_large_' || i, $1, 'chg_large_' || i, 'x', 'minor', 'SYNTHETIC', 'reported', $2 FROM generate_series($3::int, $4::int) i`, [L, b.at(-5), have + 1, n]); have = n; await (await b.h.owner()).exec('ANALYZE chargers; ANALYZE alarms;');
      const t = performance.now(); expect((await b.open(`operations.chargers:${L}`, as)).status).toBe(200); took[n] = Math.round(performance.now() - t);
    }
    console.log('every charger in contact, one open alarm of low severity each:', JSON.stringify(took)); expect(took[4000]! / took[1000]!, JSON.stringify(took)).toBeLessThan(8);
  }, 110_000);
  // was FINDING 1: what is offered to the model has no upper limit either, and is paid for by the budget of the organisation.
  it('a question about a thousand places does not send a thousand statements to the model', async () => {
    await b.budget('operations', ['ten_secbig']); const real = b.h.deps.aiProvider!; let sent = 0; b.h.deps.aiProvider = { ...real, complete: async (r, s) => { sent = r.prompt.length; return real.complete(r, s); } } as typeof real;
    try { await b.sys(`DELETE FROM chargers WHERE tenant_id='ten_secbig' AND substr(id, 9)::int > 2000`); await b.ask('operations.chargers:ten_secbig', Q[1], 'usr.sec.big@example.invalid'); } finally { b.h.deps.aiProvider = real; } console.log('characters sent for one question:', sent); expect(sent).toBeLessThan(40_000);
    // CHANGED after the correction: such a list is not given to a model at all, and is shown whole.
    const r = await b.ask('operations.chargers:ten_secbig', Q[1], 'usr.sec.big@example.invalid'); expect(r.json.ai).toEqual({ status: 'not_asked', reason: 'too_many' }); expect(r.json.statements.filter((x: any) => slugOf(x).startsWith('silent#')).length).toBe(2000);
  });
});
