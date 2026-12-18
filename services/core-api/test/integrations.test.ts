import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { pollConnections } from '../src/services/energy-connectors';
import { solarEdge } from '../src/integrations/energy/connectors';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness({ ENERGY_CONNECTORS: 'on' }); });
afterAll(async () => { await h.close(); });

const KEY = 'test-solaredge-key-not-real';
/** A SolarEdge-shaped response for the requested local dates (public-docs shape; Wh per quarter hour). */
function fakeSolarEdge(opts: { status?: number; acceptKeys?: string[]; calls?: URL[]; missingFrom?: number } = {}): typeof fetch {
  return (async (input: URL | string | Request) => {
    const u = new URL(String(input));
    opts.calls?.push(u);
    if (opts.status) return new Response('{}', { status: opts.status });
    if (!(opts.acceptKeys ?? [KEY]).includes(u.searchParams.get('api_key') ?? '')) return new Response('{"String":"Invalid token"}', { status: 403 });
    const start = new Date(`${u.searchParams.get('startDate')}T00:00:00-04:00`).getTime();
    const end = new Date(`${u.searchParams.get('endDate')}T23:45:00-04:00`).getTime();
    const values = [];
    for (let t = start, i = 0; t <= end; t += 900_000, i++) {
      const l = new Date(t - 4 * 3_600_000);
      const date = `${l.toISOString().slice(0, 10)} ${l.toISOString().slice(11, 19)}`;
      values.push({ date, value: opts.missingFrom != null && i >= opts.missingFrom ? null : 1250 });
    }
    return new Response(JSON.stringify({ energy: { timeUnit: 'QUARTER_OF_AN_HOUR', unit: 'Wh', values } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
}

async function create(sourceRef: string, secret = 'env://SOLAREDGE_KEY_HARBOUR', as = U.energyMgr, site = 'esite_harbour_cold') {
  return h.req('POST', '/v1/energy/connections', { as, body: { energySiteId: site, adapter: 'solaredge.monitoring', sourceRef, secretRef: secret } });
}

describe('read-only vendor connections', () => {
  it('registers a SolarEdge connection disabled, by secret NAME only, and refuses planned sites and raw keys', async () => {
    const r = await create('1234567');
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ enabled: false, pollState: 'disabled', verification: 'implemented_to_public_docs', secretRef: 'env://SOLAREDGE_KEY_HARBOUR' });
    expect((await create('1234567')).status).toBe(409);
    expect((await create('7654321', 'L4QLVQ1LOKCQX2193VSEICXW61NP6B1O')).status).toBe(400); // a key pasted in place of a name
    expect((await create('7654322', 'env://X', U.energyMgr, 'esite_reap_200kwac')).status).toBe(400);
    expect((await create('7654323', 'env://SOLAREDGE_KEY_PLANNED', U.energyMgr, 'esite_reap_200kwac')).status).toBe(422);
    expect((await h.req('POST', '/v1/energy/connections', { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', adapter: 'sma.ennexos', sourceRef: '1', secretRef: 'env://SMA_KEY' } })).status).toBe(400);
  });

  it('is tenant-isolated: other organisations cannot see, create, enable or poll (cross-tenant negative)', async () => {
    const list = await h.req('GET', '/v1/energy/connections?energySiteId=esite_harbour_cold', { as: U.energyMgr });
    const id = list.json.data[0].id;
    expect((await h.req('GET', '/v1/energy/connections?energySiteId=esite_harbour_cold', { as: U.host })).status).toBe(404);
    expect((await create('999', 'env://SOLAREDGE_KEY_X', U.host)).status).toBe(404);
    expect((await h.req('POST', `/v1/energy/connections/${id}/enable`, { as: U.host, body: { enabled: true, reason: 'attempt' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/energy/connections/${id}/poll`, { as: U.operator })).status).toBe(404);
    // Site owner can see health but not the secret name, and cannot change it.
    const owner = await h.req('GET', '/v1/energy/connections?energySiteId=esite_harbour_cold', { as: U.harbour });
    expect(owner.json.data[0].secretRef).toBe('configured');
    expect((await h.req('POST', `/v1/energy/connections/${id}/enable`, { as: U.harbour, body: { enabled: true, reason: 'attempt' } })).status).toBe(403);
  });

  it('polls, stores raw once, normalises as reported data, and advances the cursor; re-polling is idempotent', async () => {
    const id = (await h.req('GET', '/v1/energy/connections?energySiteId=esite_harbour_cold', { as: U.energyMgr })).json.data[0].id;
    expect((await h.req('POST', `/v1/energy/connections/${id}/enable`, { as: U.energyMgr, body: { enabled: true, reason: 'Read-only beta test authorised' } })).json.enabled).toBe(true);
    const calls: URL[] = [];
    const [r] = await pollConnections(h.deps, { fetchImpl: fakeSolarEdge({ calls }), env: { SOLAREDGE_KEY_HARBOUR: KEY } });
    expect(r).toMatchObject({ id, outcome: 'ok' });
    expect(r!.rows).toBeGreaterThan(90);
    expect(calls[0]!.pathname).toBe('/site/1234567/energy');
    expect(calls[0]!.searchParams.get('timeUnit')).toBe('QUARTER_OF_AN_HOUR');
    const iv = (await h.deps.db.sys((q) => q.query<any>(`SELECT source, quality, provider, generation_kwh FROM energy_intervals WHERE energy_site_id='esite_harbour_cold' AND provider='solaredge.monitoring' LIMIT 1`))).rows[0];
    expect(iv).toMatchObject({ source: 'reported', quality: 'good', provider: 'solaredge.monitoring' });
    expect(Number(iv.generation_kwh)).toBeCloseTo(1.25, 4);
    const count = async () => (await h.deps.db.sys((q) => q.query<any>(`SELECT count(*)::int n FROM energy_intervals WHERE energy_site_id='esite_harbour_cold' AND provider='solaredge.monitoring'`))).rows[0].n as number;
    const before = await count();
    // Next poll starts from the cursor (with a 1-hour overlap): overlapping intervals are upserted, not duplicated.
    const next = await pollConnections(h.deps, { fetchImpl: fakeSolarEdge(), env: { SOLAREDGE_KEY_HARBOUR: KEY }, force: id });
    expect(next[0]!.outcome).toBe('ok');
    expect(await count()).toBe(before);
    // Exactly the same window again (cursor reset): the raw payload is recognised as a duplicate.
    await h.deps.db.sys((q) => q.query(`UPDATE integration_connections SET cursor_at=NULL WHERE id=$1`, [id]));
    expect((await pollConnections(h.deps, { fetchImpl: fakeSolarEdge(), env: { SOLAREDGE_KEY_HARBOUR: KEY }, force: id }))[0]!.outcome).toBe('duplicate');
    const c = (await h.req('GET', '/v1/energy/connections?energySiteId=esite_harbour_cold', { as: U.energyMgr })).json.data[0];
    expect(c).toMatchObject({ pollState: 'ok', consecutiveFailures: 0, requestsToday: 3 });
    // The key never appears in logs, audit or the API.
    const audit = (await h.deps.db.sys((q) => q.query<any>(`SELECT detail::text d FROM audit_events WHERE action LIKE 'telemetry.ingest%' ORDER BY id DESC LIMIT 5`))).rows;
    expect(JSON.stringify(audit)).not.toContain(KEY);
    expect(JSON.stringify(c)).not.toContain(KEY);
  });

  it('missing intervals are stored as missing and never overwrite values already held', async () => {
    const id = (await h.req('GET', '/v1/energy/connections?energySiteId=esite_harbour_cold', { as: U.energyMgr })).json.data[0].id;
    h.advance(15 * 60_000);
    const [r] = await pollConnections(h.deps, { fetchImpl: fakeSolarEdge({ missingFrom: 0 }), env: { SOLAREDGE_KEY_HARBOUR: KEY }, force: id });
    expect(r!.outcome).toBe('ok');
    const n = (await h.deps.db.sys((q) => q.query<any>(`SELECT count(*)::int n FROM energy_intervals WHERE energy_site_id='esite_harbour_cold' AND provider='solaredge.monitoring' AND generation_kwh IS NOT NULL`))).rows[0].n;
    expect(n).toBeGreaterThan(90);
  });

  it('rotates to the _NEXT credential when the primary is rejected, and alerts to promote it', async () => {
    const id = (await h.req('GET', '/v1/energy/connections?energySiteId=esite_harbour_cold', { as: U.energyMgr })).json.data[0].id;
    h.advance(20 * 60_000);
    const sent = (h.deps.alerts as any).sent as { key: string }[];
    const [r] = await pollConnections(h.deps, { fetchImpl: fakeSolarEdge({ acceptKeys: ['new-key-0002'] }), env: { SOLAREDGE_KEY_HARBOUR: 'old-key-0001', SOLAREDGE_KEY_HARBOUR_NEXT: 'new-key-0002' }, force: id });
    expect(['ok', 'duplicate']).toContain(r!.outcome);
    expect(sent.some((a) => a.key === `energy.connection.rotate.${id}`)).toBe(true);
  });

  it('auth failure stops polling and alerts; outages back off; quota is respected', async () => {
    const id = (await h.req('GET', '/v1/energy/connections?energySiteId=esite_harbour_cold', { as: U.energyMgr })).json.data[0].id;
    h.advance(20 * 60_000);
    const down = await pollConnections(h.deps, { fetchImpl: fakeSolarEdge({ status: 503 }), env: { SOLAREDGE_KEY_HARBOUR: KEY }, force: id });
    expect(down[0]).toMatchObject({ outcome: 'failed' });
    let c = (await h.req('GET', '/v1/energy/connections?energySiteId=esite_harbour_cold', { as: U.energyMgr })).json.data[0];
    expect(c).toMatchObject({ pollState: 'failing', consecutiveFailures: 1, enabled: true });
    expect(new Date(c.nextAttemptAt).getTime() - h.deps.now().getTime()).toBe(2 * 900_000);
    // Not due yet → a normal run does not call the vendor.
    const calls: URL[] = [];
    expect(await pollConnections(h.deps, { fetchImpl: fakeSolarEdge({ calls }), env: { SOLAREDGE_KEY_HARBOUR: KEY } })).toEqual([]);
    expect(calls.length).toBe(0);
    const bad = await pollConnections(h.deps, { fetchImpl: fakeSolarEdge(), env: { SOLAREDGE_KEY_HARBOUR: 'revoked-key' }, force: id });
    expect(bad[0]!.outcome).toBe('auth_failed');
    c = (await h.req('GET', '/v1/energy/connections?energySiteId=esite_harbour_cold', { as: U.energyMgr })).json.data[0];
    expect(c).toMatchObject({ pollState: 'auth_failed', enabled: false });
    expect(c.lastError).not.toContain('revoked-key');
    // Quota: a connection at its daily limit is skipped without a vendor call.
    await h.deps.db.sys((q) => q.query(`UPDATE integration_connections SET enabled=true, requests_count=$2, requests_day=$3 WHERE id=$1`, [id, solarEdge.dailyQuota, h.deps.now().toISOString().slice(0, 10)]));
    const q = await pollConnections(h.deps, { fetchImpl: fakeSolarEdge({ calls }), env: { SOLAREDGE_KEY_HARBOUR: KEY }, force: id });
    expect(q[0]!.outcome).toBe('skipped_quota');
    expect(calls.length).toBe(0);
  });

  it('polling is off unless the environment switches it on', async () => {
    const off = await harness();
    try {
      expect(await pollConnections(off.deps, { fetchImpl: fakeSolarEdge() })).toEqual([]);
      expect((await off.req('GET', '/v1/energy/connectors', { as: U.energyMgr })).json.pollingEnabled).toBe(false);
    } finally { await off.close(); }
  });
});

describe('integration verification register (docs/54)', () => {
  it('lists every integration with level, evidence and blocker; only approved ones may run in production', async () => {
    const r = await h.req('GET', '/v1/integrations/register', { as: U.energyMgr });
    expect(r.json.levels.map((l: any) => l.id)).toEqual(['planned', 'synthetic_contract_tested', 'official_spec_reviewed', 'vendor_sandbox_tested', 'real_equipment_verified', 'approved_for_production']);
    const by = Object.fromEntries(r.json.data.map((x: any) => [x.key, x]));
    expect(by['huawei.fusionsolar']).toMatchObject({ level: 'synthetic_contract_tested', productionAllowed: false });
    expect(by['huawei.fusionsolar'].blocker).toMatch(/Northbound account/);
    expect(by['citrineos'].level).toBe('official_spec_reviewed');
    expect(by['wipay'].level).toBe('planned');
    expect(r.json.data.filter((x: any) => x.productionAllowed).map((x: any) => x.key)).toEqual(['energy.csv_import']);
    expect((await h.req('GET', '/v1/integrations/register')).status).toBe(401);
  });
  it('refuses to enable a connector below approved_for_production in a production deployment', async () => {
    const c = await create('REG-PROD-1', 'env://SOLAREDGE_KEY_REG');
    const prev = h.deps.cfg.TROPOS_ENV;
    (h.deps.cfg as any).TROPOS_ENV = 'production';
    try {
      const r = await h.req('POST', `/v1/energy/connections/${c.json.id}/enable`, { as: U.energyMgr, body: { enabled: true, reason: 'Production enablement attempt' } });
      expect(r.status).toBe(409);
      expect(r.json.error.message).toMatch(/Official specification reviewed.*only integrations approved for production/);
    } finally { (h.deps.cfg as any).TROPOS_ENV = prev; }
  });
});
