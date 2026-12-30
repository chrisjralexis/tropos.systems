// Independent security review of stage 3: Tropos Edge as evidence. Who sees what, a closed facility, and the cost of the query with many readings.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GATEWAY_QUESTIONS } from '@tropos/shared';
import { U } from './helpers';
import { bench3, type Bench } from './s3-bench';

let b: Bench, n = 0, user = ''; const SITE = 'esite_harbour_cold', Q = GATEWAY_QUESTIONS;
const PARAMS = ['ac_active_power'];
async function gateway(devices: number, poll = 60, mappedMin = 11_000) {
  const id = `egw_seccase${String(++n).padStart(3, '0')}`, at = b.at(-20_000), devs: string[] = [];
  await b.sys(`INSERT INTO edge_gateways (id, tenant_id, energy_site_id, name, poll_seconds, created_by, created_at) VALUES ($1,'ten_harbour',$2,'SYNTHETIC gateway',$3,$4,$5)`, [id, SITE, poll, user, at]);
  await b.sys(`UPDATE edge_gateways SET status='awaiting_approval' WHERE id=$1`, [id]); await b.sys(`UPDATE edge_gateways SET status='active', approved_by=$2, approved_at=$3, last_seen_at=$4 WHERE id=$1`, [id, user, at, b.at(0)]);
  for (let i = 0; i < devices; i++) { const d = `edev_sec_${n}_${i}`; devs.push(d);
    await b.sys(`INSERT INTO energy_devices (id, tenant_id, energy_site_id, kind, manufacturer, model, serial, adapter) VALUES ($1,'ten_harbour',$2,'inverter','SYNTHETIC','SEC',$1,'manual')`, [d, SITE]);
    await b.sys(`INSERT INTO edge_equipment_mappings (id, gateway_id, tenant_id, energy_site_id, device_id, profile_key, profile_version, host, port, unit_id, created_by, created_at) VALUES ($1,$2,'ten_harbour',$3,$4,'synthetic.inverter',1,'192.0.2.1',502,$5,$6,$7)`, [`eem_sec_${n}_${i}`, id, SITE, d, i + 1, user, b.at(-mappedMin)]); }
  return { id, devs };
}
const readings = (g: string, devs: string[], params: string[], count: number, everySec: number) => b.sys(`INSERT INTO edge_observations (tenant_id, energy_site_id, gateway_id, device_id, parameter, value, unit, quality, observed_at, collected_at, received_at, batch_id, profile)
  SELECT 'ten_harbour', $1, $2, d, p, 1, 'kW', 'good', t, t, t, 'batch', 'synthetic.inverter@1' FROM unnest($3::text[]) d, unnest($4::text[]) p, LATERAL (SELECT $5::timestamptz - make_interval(secs => m * $6::int) AS t FROM generate_series(0, $7::int) m) x`, [SITE, g, devs, params, b.h.deps.now(), everySec, count - 1]);
beforeAll(async () => { b = await bench3({ AI_PROVIDER: 'mock', AUTH_RATE_LIMIT_PER_MIN: '60' }); user = (await b.sys('SELECT id FROM users LIMIT 1'))[0].id; await b.budget('energy', ['ten_harbour']); });
afterAll(async () => { await b.h.close(); });

describe('who may open it', () => {
  it('support access: only with a grant for energy, only this organisation, and not after it ended', async () => {
    const g = await gateway(1), ref = `edge.gateway:${g.id}`; await readings(g.id, g.devs, PARAMS, 100, 60);
    await b.sys(`INSERT INTO approval_requests (id,kind,tenant_id,payload,reason,requested_by,requested_at,expires_at,state) VALUES ('apr_sec','support_access','ten_reap','{}','SYNTHETIC reason','usr_admin2',$1,$2,'approved')`, [b.at(-60), b.at(600)]);
    const grant = (id: string, t: string, perms: string) => b.sys(`INSERT INTO support_access_grants (id, grantee_user_id, tenant_id, permissions, reason, approval_id, starts_at, expires_at) VALUES ($1,'usr_admin',$2,$3,'SYNTHETIC','apr_sec',$4,$5)`, [id, t, perms, b.at(-60), b.at(5)]);
    expect((await b.open(ref, U.admin)).status).toBe(404); await grant('sag_e1', 'ten_harbour', '{chargers.read}'); await grant('sag_e2', 'ten_reap', '{energy.read}'); expect((await b.open(ref, U.admin)).status).toBe(404);
    await grant('sag_e3', 'ten_harbour', '{energy.read}'); expect((await b.open(ref, U.admin)).status).toBe(200); expect((await b.h.req('GET', `/v1/intelligence/evidence/${ref}`, { as: U.admin, tenant: 'ten_reap' })).status).toBe(404);
    b.h.advance(6 * 60_000); expect((await b.open(ref, U.admin)).status).toBe(404);
  });
  it('support access that ends while the assistant works: nothing is answered', async () => {
    const g = await gateway(1), ref = `edge.gateway:${g.id}`; await readings(g.id, g.devs, PARAMS, 20, 60);
    await b.sys(`INSERT INTO support_access_grants (id, grantee_user_id, tenant_id, permissions, reason, approval_id, starts_at, expires_at) VALUES ('sag_e4','usr_admin','ten_harbour','{energy.read}','SYNTHETIC','apr_sec',$1,$2)`, [b.at(-60), b.at(60)]);
    const real = b.h.deps.aiProvider!; let asked = 0; b.h.deps.aiProvider = { ...real, complete: async (r, s) => { asked++; await b.sys(`UPDATE support_access_grants SET revoked_at=$1 WHERE id='sag_e4'`, [b.at(0)]); return real.complete(r, s); } } as typeof real;
    const r = await b.ask(ref, Q[2], U.admin); b.h.deps.aiProvider = real; expect(asked).toBe(1); expect(r.status).toBe(403); expect(JSON.stringify(r.json)).not.toMatch(/gap|reading/);
  });
});

describe('a site list that changes', () => {
  it('while the assistant works: nothing is answered, and a second role without a right to energy gives none', async () => {
    const g = await gateway(1), ref = `edge.gateway:${g.id}`, as = await b.person('usr_sec_e', 'ten_harbour', 'energy_manager', [SITE]); await b.person('usr_sec_e', 'ten_harbour', 'org_admin'); await readings(g.id, g.devs, PARAMS, 20, 60);
    const real = b.h.deps.aiProvider!; b.h.deps.aiProvider = { ...real, complete: async (r, s) => { await b.sys(`UPDATE memberships SET site_ids='{esite_elsewhere}' WHERE user_id='usr_sec_e' AND role='energy_manager'`); return real.complete(r, s); } } as typeof real;
    try { expect((await b.ask(ref, Q[2], as)).status).toBe(403); } finally { b.h.deps.aiProvider = real; } expect((await b.open(ref, as)).status).toBe(404); expect((await b.ask(ref, Q[2], as)).status).toBe(404);
  });
  it('opening and asking change nothing at the gateway', async () => {
    const g = await gateway(1), ref = `edge.gateway:${g.id}`; await readings(g.id, g.devs, PARAMS, 20, 60); await b.h.token(U.energyMgr); const all = async () => (await b.sys(`SELECT (SELECT md5(string_agg(g::text,'|' ORDER BY id)) FROM edge_gateways g) a, (SELECT count(*)::int FROM edge_observations) b, (SELECT count(*)::int FROM edge_gateway_signals) c, (SELECT count(*)::int FROM audit_events WHERE action<>'ai.request') d, (SELECT count(*)::int FROM work_orders) e`))[0], before = await all();
    await b.open(ref, U.energyMgr); for (const q of Q) await b.ask(ref, q, U.energyMgr); expect(await all()).toEqual(before);
  });
});

describe('the cost of one question', () => {
  // was FINDING 11: the whole week is read for every opening, without a limit for one person. The figures are of PostgreSQL; elsewhere they are only printed.
  it('a week of a gateway with many devices, opened thirty times at once, does not keep others waiting', async () => {
    const g = await gateway(20, 30), names = (await b.sys(`SELECT definition FROM edge_profiles WHERE key='synthetic.inverter' AND version=1`))[0].definition.parameters.map((p: any) => p.name) as string[];
    console.log('parameters of the profile', names.length, (await b.sys('SELECT key, version, jsonb_array_length(definition->\'parameters\') AS n FROM edge_profiles')).map((x: any) => `${x.key}@${x.version}:${x.n}`).join(' '));
    await readings(g.id, g.devs, names, b.h.deps.db.kind === 'pg' ? 4000 : 400, 151); await (await b.h.owner()).exec('ANALYZE edge_observations');
    const total = (await b.sys('SELECT count(*)::int n FROM edge_observations WHERE gateway_id=$1', [g.id]))[0].n; await b.h.token(U.energyMgr); await b.h.token(U.driver);
    const t0 = performance.now(), r = await b.open(`edge.gateway:${g.id}`, U.energyMgr); console.log(`readings ${total}: ${Math.round(performance.now() - t0)} ms`, r.status); expect(r.status).toBe(200);
    const t1 = performance.now(); const a = await b.ask(`edge.gateway:${g.id}`, Q[2], U.energyMgr); console.log(`asked: ${Math.round(performance.now() - t1)} ms`, a.status, JSON.stringify(a.json.ai));
    // Everybody uses the same ten connections.
    const t2 = performance.now(), many = Promise.all(Array.from({ length: 30 }, () => b.open(`edge.gateway:${g.id}`, U.energyMgr))); await new Promise((z) => setTimeout(z, 50)); const t3 = performance.now(); await b.h.req('GET', '/v1/me', { as: U.driver }); const waited = Math.round(performance.now() - t3); console.log(`another request meanwhile: ${waited} ms`); await many; console.log(`thirty at once: ${Math.round(performance.now() - t2)} ms`); if (b.h.deps.db.kind === 'pg') expect(waited).toBeLessThan(500);
  }, 110_000);
});

describe('at the end of its life', () => {
  it('a gateway taken out of use, and then a closed facility: the same people see it, nobody else', async () => {
    const g = await gateway(1), ref = `edge.gateway:${g.id}`, others = async () => { for (const as of [U.driver, U.operator, U.admin, U.orgAdmin]) expect((await b.open(ref, as)).status, as).toBe(404); }; expect((await b.open(ref, U.energyMgr)).status).toBe(200);
    await b.sys(`UPDATE edge_gateways SET status='revoked', revoked_by=$2, revoked_at=$3, revoke_reason='SYNTHETIC reason' WHERE id=$1`, [g.id, user, b.at(0)]); expect((await b.said(ref, U.energyMgr)).text('value:contact')).toMatch(/taken out of use/); await others();
    await b.sys(`UPDATE edge_gateways SET status='revoked', revoked_by=$1, revoked_at=$2, revoke_reason='SYNTHETIC reason' WHERE energy_site_id=$3 AND status IN ('active','awaiting_approval','pending')`, [user, b.at(0), SITE]);
    await b.h.deps.db.sys(async (q) => { await q.query(`INSERT INTO energy_site_closures (id, tenant_id, energy_site_id, kind, closed_on, reason, status, requested_by, requested_at) VALUES ('esc_sec','ten_harbour',$1,'close','2026-11-19','SYNTHETIC: the plant was taken down','requested','usr_admin',$2)`, [SITE, b.at(-9)]);
      await q.query(`UPDATE energy_site_closures SET status='applied', decided_by='usr_admin2', decided_at=$1, applied_txid=txid_current() WHERE id='esc_sec'`, [b.at(0)]); await q.query(`UPDATE energy_sites SET closed_on='2026-11-19' WHERE id=$1`, [SITE]); });
    expect((await b.open(ref, U.energyMgr)).status).toBe(200); await others();
  });
});
