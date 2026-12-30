// Tropos Core as evidence (docs/120 §4.5): which background work and connections need attention, and when each last succeeded. For platform administrators;
// counts and times only.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WORK_QUESTIONS } from '@tropos/shared';
import { jobHandlers } from '../src/services/handlers';
import { RECURRING, startEngine } from '../src/services/engine';
import { WORK } from '../src/services/work-evidence';
import { U } from './helpers';
import { bench3, slugOf, type Bench } from './s3-bench';

const REF = 'core.work:platform', Q = WORK_QUESTIONS; let b: Bench, n = 0;
const job = (kind: string, state: string, min: number, o: { error?: string; attempts?: number } = {}) => b.sys(`INSERT INTO jobs (kind, dedupe_key, state, attempts, last_error, run_at, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$6,$6)`, [kind, `s3:${++n}`, state, o.attempts ?? 1, o.error ?? null, b.at(-min)]);
beforeAll(async () => { b = await bench3({ AI_PROVIDER: 'mock' }); for (const [k, r] of Object.entries(RECURRING)) if (r.on(b.h.deps.cfg)) await job(k, 'done', Math.min(1, r.every)); }); afterAll(async () => { await b.h.close(); });

describe('which work needs attention, and when it last succeeded', () => {
  it('everything on time: nothing needs attention, and every kind says when it last succeeded', async () => {
    const e = await b.said(REF, U.admin), kinds = Object.keys(RECURRING).filter((k) => RECURRING[k]!.on(b.h.deps.cfg)); expect(e.text('value:summary')).toBe(`Of ${kinds.length} kinds of background work and connections, 0 need attention and ${kinds.length} do not.`);
    expect(e.text('fine:audit.seal')).toBe('Sealing the audit log last succeeded on 20 Nov 2026 at 14:59 UTC, 1 min ago.'); expect(e.slugs.filter((x) => /^(work|check):/.test(x))).toEqual([]);
  });
  it('a success of this very minute', async () => { await b.sys(`UPDATE jobs SET updated_at=$1 WHERE kind='audit.seal'`, [b.at(0)]); expect((await b.said(REF, U.admin)).text('fine:audit.seal')).toBe('Sealing the audit log last succeeded on 20 Nov 2026 at 15:00 UTC, less than a minute ago.'); });
  it('late means that at least one run is missing: after two intervals, and not a minute before', async () => {
    const set = (min: number) => b.sys(`UPDATE jobs SET updated_at=$1 WHERE kind='audit.seal'`, [b.at(-min)]); await set(120); expect((await b.said(REF, U.admin)).slugs).toContain('fine:audit.seal');
    await set(121); const e = await b.said(REF, U.admin); expect(e.text('work:audit.seal')).toBe('Sealing the audit log last succeeded on 20 Nov 2026 at 12:59 UTC, 2 h 1 min ago. It should run every hour, so at least one run is missing.'); expect(e.slugs).toContain('check:worker'); await set(1);
    await b.sys(`UPDATE jobs SET updated_at=$1 WHERE kind='monitor.check'`, [b.at(-4)]); expect((await b.said(REF, U.admin)).text('work:monitor.check')).toMatch(/everything that the worker does may be standing still\.$/); await b.sys(`UPDATE jobs SET updated_at=$1 WHERE kind='monitor.check'`, [b.at(-1)]);
  });
  it('a job that was given up, and one that waits for another attempt; the error is not repeated', async () => {
    await job('message.send', 'done', 500); await job('message.send', 'dead', 60, { error: 'smtp: password s3cr3t refused for jane@example.invalid', attempts: 5 }); await job('message.send', 'dead', 50, { error: 'x' }); await job('documents.scan', 'queued', 5, { attempts: 2, error: 'scanner of ten_harbour' }); await job('notify.push', 'dead', 90); await job('notify.push', 'done', 10);
    const e = await b.said(REF, U.admin); expect(e.text('work:message.send')).toBe('Sending messages last succeeded on 20 Nov 2026 at 06:40 UTC, 8 h 20 min ago. 2 jobs of this kind were given up after the last attempt, the latest on 20 Nov 2026 at 14:10 UTC.');
    expect(e.text('work:notify.push')).toMatch(/1 job of this kind was given up after the last attempt, on 20 Nov 2026 at 13:30 UTC; others have succeeded since\.$/); expect(e.text('work:documents.scan')).toBe('Scanning uploaded documents: no success is recorded. 1 job failed and is waiting for another attempt.'); expect(e.slugs).toContain('check:dead'); expect(JSON.stringify(e)).not.toMatch(/s3cr3t|jane|ten_harbour|smtp/);
  });
  it('a connection: what is wrong and since when, by manufacturer, without the organisation, the site or the name of a secret', async () => {
    const add = (id: string, tenant: string, site: string, state: string, ok: number | null, enabled = true) => b.sys(`INSERT INTO integration_connections (id, tenant_id, adapter, scope_ref, secret_ref, status, energy_site_id, mode, enabled, poll_state, last_success_at, last_error) VALUES ($1,$2,'solaredge.monitoring',$1,'env://SOLAREDGE_HARBOUR','active',$3,'live_readonly',$4,$5,$6,'token of the harbour refused')`, [id, tenant, site, enabled, state, ok == null ? null : b.at(-ok)]);
    await add('int_s3_1', 'ten_harbour', 'esite_harbour_cold', 'ok', 10); await add('int_s3_2', 'ten_reap', 'esite_res_morne', 'auth_failed', 3000, false); await add('int_s3_3', 'ten_coral', 'esite_coral_resort', 'pending', null); await add('int_s3_4', 'ten_coral', 'esite_coral_resort', 'disabled', 99, false);
    // Reading from portals is switched off in a test deployment: then nobody reads any of them, whatever their mark says.
    const off = await b.said(REF, U.admin); expect(off.text(off.slugs.find((x) => x.startsWith('link:solar'))!)).toMatch(/: 3 of 3 connections need attention: .*2 because reading from portals is switched off here/);
    const cfg = b.h.deps.cfg as { ENERGY_CONNECTORS: string }, was = cfg.ENERGY_CONNECTORS; cfg.ENERGY_CONNECTORS = 'on'; const e = await b.said(REF, U.admin); cfg.ENERGY_CONNECTORS = was;
    const key = e.slugs.find((x) => x.startsWith('link:solar'))!; expect(e.text(key)).toMatch(/: 2 of 3 connections need attention: 1 because the portal refused the sign-in or the number of the plant and 1 because nothing has been read yet\. The latest success of any of them was on 20 Nov 2026 at 14:50 UTC\. The one that has waited longest last succeeded on 18 Nov 2026 at 13:00 UTC\. 1 has never succeeded\.$/);
    expect(JSON.stringify(e)).not.toMatch(/harbour|coral|ten_(?!platform)|esite_|env:|SOLAREDGE_|int_s3/i); expect(e.slugs).toContain('check:link');
  });
  it('what is expected is what the engine does: the same kinds, no other, and each has a name', async () => {
    const all = await bench3({ AI_PROVIDER: 'mock', ENERGY_CONNECTORS: 'on', STORAGE_RECONCILE_SCHEDULE: 'dry-run' }); try {
      const seen = new Set<string>(), handlers = jobHandlers(all.h.deps), q = all.h.deps.jobs.enqueue; all.h.deps.jobs.enqueue = async (k, p, o) => { seen.add(k); return q(k, p, o); }; vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); let stop = () => {};
      try { stop = startEngine(all.h.deps, all.h.svc, { handlers: Object.fromEntries(Object.keys(handlers).map((k) => [k, async () => {}])), jobsMs: 10, sessionMs: 1e9, outboxMs: 1e9, heartbeatMs: 1e9 }); vi.advanceTimersByTime(10); } finally { vi.useRealTimers(); }
      for (let i = 0; i < 100 && seen.size < Object.keys(RECURRING).length; i++) await new Promise((r) => setTimeout(r, 50)); stop(); await new Promise((r) => setTimeout(r, 200));
      expect([...seen].sort()).toEqual(Object.keys(RECURRING).sort()); for (const k of new Set([...Object.keys(handlers), ...seen])) expect(WORK[k], k).toBeTruthy();
    } finally { await all.h.close(); }
  });
});

describe('who may see it', () => {
  it('nobody but a platform administrator, and nothing but the platform', async () => {
    for (const as of [U.orgAdmin, U.energyMgr, U.operator, U.driver, U.harbour, U.ministry]) { expect((await b.open(REF, as)).status, as).toBe(404); expect((await b.ask(REF, Q[0], as)).status).toBe(404); }
    expect((await b.open(REF)).status).toBe(401); expect((await b.open('core.work:ten_harbour', U.admin)).status).toBe(404);
  });
  it('an administrator who loses the role between two requests is refused', async () => { const as = await b.person('usr_s3_adm', 'ten_platform', 'platform_admin'); expect((await b.open(REF, as)).status).toBe(200); await b.sys(`DELETE FROM memberships WHERE user_id='usr_s3_adm'`); expect((await b.open(REF, as)).status).toBe(404); });
});
it('asking: all that needs attention is always said, and nothing is restarted', async () => {
  const state = () => b.sys('SELECT md5(string_agg(j::text, chr(10) ORDER BY id)) AS h FROM jobs j'), before = await state(), r = await b.ask(REF, Q[0], U.admin), e = await b.said(REF, U.admin), must = e.slugs.filter((x) => /^(work|link):/.test(x));
  expect(r.json.statements.map(slugOf)).toEqual(expect.arrayContaining(['value:summary', ...must])); const last = await b.ask(REF, Q[1], U.admin); expect(last.json.statements.map(slugOf).sort()).toEqual(e.slugs.filter((x) => /^(work|fine|link|good):/.test(x)).sort()); expect(await state()).toEqual(before);
});
