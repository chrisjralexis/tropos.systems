// C.10.8 (OA-C107-02): once a facility has been closed, a build that would show it as operating is no longer "ready" on this database.
// Before 0096 the declaration said the opposite, and only the runbook knew. Synthetic data only.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { verifyEnvironment } from '../src/ops/verify-env';
import { incompatibleNewer } from '../src/modules/system';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const SITE = 'esite_harbour_cold', RC2 = '0083_edge_gateway_signals.sql', RC3 = '0095_field_instrument_certificates.sql', CLOSING = '0093_energy_site_closing_and_recommissioning.sql';
const post = (as: string, path: string, body: unknown = {}) => h.req('POST', path, { as, body });
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const refuses = (schema: string) => incompatibleNewer(h.deps, schema);
const wayBack = async () => (await verifyEnvironment({ ...h.deps }, { now: h.deps.now() })).checks.find((c) => c.name === 'oldest build that may be put back')!.detail;
async function decide(kind: 'close' | 'reopen', closedOn?: string) {
  const k = await post(U.energyMgr, `/v1/energy/sites/${SITE}/closures`, { kind, ...(closedOn ? { closedOn } : {}), reason: 'SYNTHETIC: the array was taken down for good.' }); expect(k.status, JSON.stringify(k.json)).toBe(201);
  const d = await post(U.harbour, `/v1/energy/closures/${k.json.id}/decision`, { decision: 'applied' }); expect(d.status, JSON.stringify(d.json)).toBe(200);
}
beforeAll(async () => {
  h = await harness();
  await sys(`UPDATE work_orders SET state='cancelled' WHERE energy_site_id=$1 AND state NOT IN ('done','cancelled')`, [SITE]);
  await sys('UPDATE maintenance_plans SET active=false WHERE energy_site_id=$1', [SITE]);
});
afterAll(async () => { await h.close(); });

it('without a closed facility the previous candidates may run, as before', async () => {
  expect(await refuses(RC2)).toEqual([]); expect(await refuses(RC3)).toEqual([]);
  expect(await wayBack()).toMatch(/^one that knows 0080_edge_gateways.sql$/);
});
it('asking for a closing changes nothing; the closing itself does, in the same transaction', async () => {
  const k = await post(U.energyMgr, `/v1/energy/sites/${SITE}/closures`, { kind: 'close', closedOn: '2026-11-20', reason: 'SYNTHETIC: the array was taken down for good.' });
  expect(await refuses(RC2)).toEqual([]);
  expect((await post(U.harbour, `/v1/energy/closures/${k.json.id}/decision`, { decision: 'rejected', note: 'SYNTHETIC: not yet decided.' })).status).toBe(200);
  expect(await refuses(RC2)).toEqual([]);
  await decide('close', '2026-11-20');
  expect(await refuses(RC2)).toEqual([CLOSING]);
  expect(await refuses(RC3)).toEqual([]); // rc.3 knows what a closing is
  expect(await wayBack()).toMatch(/0093_energy_site_closing.*a facility has been closed/);
  expect((await h.req('GET', '/readyz')).json.status).toBe('ready'); // this build is not affected
});
it('reopening does not bring the earlier build back: nobody should reopen a facility for that', async () => {
  await decide('reopen'); expect((await sys('SELECT closed_on FROM energy_sites WHERE id=$1', [SITE]))[0].closed_on).toBeNull();
  expect(await refuses(RC2)).toEqual([CLOSING]);
});
it('the owner\'s written decision, recorded by the schema owner, is kept at the next closing', async () => {
  // The statement of docs/42. It is not reachable from any API, and the running login may not change this table (0068).
  const decision = [`UPDATE schema_compat SET min_app_schema='0080_edge_gateways.sql', evidence=evidence || '. Decision of the owner: SYNTHETIC-1' WHERE name=$1`, [CLOSING]] as const;
  if (h.deps.db.kind === 'pg') { await expect(h.deps.db.query(decision[0], [...decision[1]])).rejects.toThrow(/permission denied/); expect(await refuses(RC2)).toEqual([CLOSING]); }
  await (await h.owner()).query(decision[0], [...decision[1]]);
  expect(await refuses(RC2)).toEqual([]);
  await decide('close', '2026-11-20'); expect(await refuses(RC2)).toEqual([]);
});
