// Stage 6A: what a small operation has to be told, and what it must not be told wrongly. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAlertSink, createLogger } from '../src/obs/log';
import { healthChecks, partChecks, runMonitor } from '../src/services/monitor';
import { pollConnections } from '../src/services/energy-connectors';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const listen = () => { const sink = createAlertSink({ TROPOS_ENV: 'test' }, createLogger('error', () => {}), () => h.deps.now()); h.deps.alerts = sink; return (...parts: string[]) => sink.sent.filter((a) => parts.some((p) => a.key.startsWith(`health.${p}`))); };

describe('delayed processing', () => {
  it('work that should have begun long ago is told; a retry that waits on purpose is not', async () => {
    const at = async (min: number) => { await h.deps.db.sys((q) => q.query(`DELETE FROM jobs`)); await h.deps.jobs.enqueue('s6a.work', {}, { runAt: new Date(h.deps.now().getTime() + min * 60_000) }); return (await healthChecks(h.deps)).find((c) => c.name === 'jobs.late'); };
    expect(await at(60)).toMatchObject({ ok: true }); expect(await at(-14)).toMatchObject({ ok: true });
    expect(await at(-20)).toEqual({ name: 'jobs.late', ok: false, detail: '1 should have begun more than 15 min ago, the oldest 20 min ago' });
    const told = listen(); await runMonitor(h.deps); expect(told('jobs.late')).toHaveLength(1); await h.deps.db.sys((q) => q.query(`DELETE FROM jobs`));
  });
});

describe('the file storage and the malware scanner', () => {
  it('one failed look is no alert, the second is, and the end is told once', async () => {
    const { head } = h.deps.objects, { scanner } = h.deps, told = listen();
    try {
      h.deps.objects.head = async () => { throw new Error('storage does not answer: ECONNREFUSED'); }; h.deps.scanner = { kind: 'clamav', scan: async () => ({ verdict: 'error', detail: 'scanner unreachable (ECONNREFUSED)' }) };
      await runMonitor(h.deps); expect(told('storage', 'scanner')).toEqual([]);
      await runMonitor(h.deps); expect(told('storage', 'scanner').map((a) => a.key).sort()).toEqual(['health.scanner', 'health.storage']);
      expect(told('storage')[0]!.summary).toMatch(/readings and figures are not affected/); expect(told('scanner')[0]!.summary).toMatch(/new files stay locked/);
      h.deps.objects.head = head; h.deps.scanner = { kind: 'clamav', scan: async () => ({ verdict: 'clean' }) };
      await runMonitor(h.deps); await runMonitor(h.deps); expect(told('storage', 'scanner').map((a) => a.key).filter((k) => k.endsWith('recovered')).sort()).toEqual(['health.scanner.recovered', 'health.storage.recovered']);
    } finally { h.deps.objects.head = head; h.deps.scanner = scanner; }
  });
  it('one that says nothing is given up, and is never called an absent database', async () => {
    const silent = () => new Promise<never>(() => {}), { scanner } = h.deps;
    expect(await partChecks({ objects: { ...h.deps.objects, head: silent }, scanner: { kind: 'clamav', scan: silent } }, 20)).toEqual([{ name: 'storage', ok: false, detail: 'no answer within 0.02 s' }, { name: 'scanner', ok: false, detail: 'no answer within 0.02 s' }]);
    const head = h.deps.objects.head; h.deps.objects.head = silent; h.deps.scanner = { kind: 'clamav', scan: silent };
    try { expect((await healthChecks(h.deps)).find((c) => c.name === 'database')).toMatchObject({ ok: true }); } finally { h.deps.objects.head = head; h.deps.scanner = scanner; }
  });
  it('the health page of the administrator shows both, and only to the administrator', async () => {
    const r = await h.req('GET', '/v1/system/health', { as: U.admin }); expect(r.status).toBe(200);
    expect(r.json.checks.filter((c: { name: string }) => ['jobs.late', 'storage', 'scanner'].includes(c.name))).toHaveLength(3);
    expect((await h.req('GET', '/v1/system/health', { as: U.energyMgr })).status).toBe(403);
  });
});

describe('a failure of the connection is not a failure of the facility', () => {
  it('the alert about a silent portal says what is not known, and nothing about the output', async () => {
    const at = (min: number) => new Date(h.deps.now().getTime() - min * 60_000).toISOString();
    await h.deps.db.sys((q) => q.query(`INSERT INTO integration_connections (id, tenant_id, adapter, scope_ref, status, energy_site_id, mode, enabled, poll_interval_s, poll_state, last_success_at, next_attempt_at, created_at)
      VALUES ('con_s6a','ten_harbour','solaredge.monitoring','SYNTHETIC','active','esite_harbour_cold','live_readonly',true,900,'ok',$1,$2,$1)`, [at(120), at(-60)]));
    const sink = createAlertSink({ TROPOS_ENV: 'test' }, createLogger('error', () => {}), () => h.deps.now()); h.deps.alerts = sink;
    await pollConnections(h.deps, { force: 'con_nobody' }); // reads nothing: only the look at what fell silent
    expect(sink.sent.map((a) => a.key)).toEqual(['energy.connection.stale.con_s6a']);
    expect(sink.sent[0]!.summary).toMatch(/No data from .*whether the facility produces is not known/); expect(sink.sent[0]!.summary).not.toMatch(/outage|fault|low output|stopped/i);
  });
});
