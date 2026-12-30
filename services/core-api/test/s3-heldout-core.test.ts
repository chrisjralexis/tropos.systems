// Held-out cases for Core (docs/120 §4.5), written from the contract before the implementation was read. Synthetic only.
// The clock stands at 20 Nov 2026, 15:00 UTC. Each kind of work gets a time of its own, by which its sentence is found.
import { afterAll, beforeAll, describe, expect } from 'vitest';
import { SESSION_QUESTIONS, WORK_QUESTIONS } from '@tropos/shared';
import { U } from './helpers';
import { all, bench, having, kase, MIN, wellMade, words } from './s3-heldout-kit';

let b: Awaited<ReturnType<typeof bench>>, n = 0;
const REF = 'core.work:platform', [ATTENTION, WHEN] = WORK_QUESTIONS, NOW = new Date('2026-11-20T15:00:00Z'), utc = (hms: string, day = '2026-11-20') => new Date(`${day}T${hms.length === 5 ? `${hms}:00` : hms}Z`);
/** Every kind that this deployment repeats, with a success a moment ago: nothing is late. */
const KINDS = ['monitor.check', 'edge.monitor', 'retention.sweep', 'storage.look', 'maintenance.generate', 'energy.poll', 'audit.seal', 'commands.timeout', 'csms.stale', 'payments.reconcile', 'ai.sweep', 'saas.usage', 'reports.scheduled'];
const SECRET = 'connect ECONNREFUSED 10.0.0.7:5432 password=hunter2 for Harbour Foods, maria@example.invalid, EC$ 500';
const job = (kind: string, state: string, when: Date, o: { attempts?: number; runAt?: Date; locked?: Date; error?: string; created?: Date } = {}) => b.sys(`INSERT INTO jobs (kind, dedupe_key, state, attempts, max_attempts, run_at, locked_until, last_error, created_at, updated_at) VALUES ($1,$2,$3,$4,5,$5,$6,$7,$8,$9)`, [kind, `ho:${++n}`, state, o.attempts ?? 1, o.runAt ?? when, o.locked ?? null, o.error ?? null, o.created ?? when, when]);
/** A clean platform: every kind succeeded one minute ago, except those that the case names. */
async function platform(except: string[] = []) { await b.sys('DELETE FROM jobs'); await b.sys(`DELETE FROM integration_connections WHERE mode='live_readonly'`); await b.sys('UPDATE edge_gateway_signals SET resolved_at=last_observed_at WHERE resolved_at IS NULL'); for (const k of KINDS) if (!except.includes(k)) await job(k, 'done', utc('14:59')); }
const connection = (o: { adapter?: string; state?: string; enabled?: boolean; success?: Date | null; attempt?: Date | null; failures?: number; tenant?: string; site?: string; every?: number; mode?: string; created?: Date }) => b.sys(`INSERT INTO integration_connections (id, tenant_id, adapter, scope_ref, secret_ref, status, last_success_at, last_error, energy_site_id, mode, enabled, poll_interval_s, last_attempt_at, consecutive_failures, poll_state, created_at) VALUES ($1,$2,$3,$4,'env://HO_SECRET_NAME','active',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
  [`int_ho_${++n}`, o.tenant ?? 'ten_harbour', o.adapter ?? 'solaredge.monitoring', `HO-PLANT-${n}`, o.success === undefined ? utc('14:50') : o.success, SECRET, o.site ?? 'esite_harbour_cold', o.mode ?? 'live_readonly', o.enabled ?? true, o.every ?? 900, o.attempt === undefined ? utc('14:50') : o.attempt, o.failures ?? 0, o.state ?? 'ok', o.created ?? utc('08:00', '2026-11-01')]);
const read = () => b.read(REF, U.admin);
/** The answer to "what needs attention", complete, without a model. */
const attention = async () => { b.noModel(); const r = await b.ask(REF, ATTENTION, U.admin); expect(r.status).toBe(200); wellMade(r.json); return r.json; };
/** CORRECTED after the first run: "0 need attention and 13 do not" says it as well. */
const QUIET = /nothing (needs|requires)|no (background )?(work|job|connection)[^.]*needs attention|none (needs|of)|\b0 need attention/i, LATE = /at least one run is missing|\blate\b|overdue/i;

beforeAll(async () => { b = await bench({ ENERGY_CONNECTORS: 'on', STORAGE_RECONCILE_SCHEDULE: 'dry-run' }); await b.budgets(['platform'], []); expect(b.h.deps.now().toISOString()).toBe(NOW.toISOString()); });
afterAll(async () => { await b.h.close(); });

describe('Core: when work last succeeded, and what is late', () => {
  kase('C-01', 'answer', 'the sentence of the contract: the seal of 12:59 UTC is 2 h 1 min old, it should run every hour, at least one run is missing', async () => {
    await platform(['audit.seal']); await job('audit.seal', 'done', utc('12:59')); const j = await read(); expect(words(j)).toContain('Sealing the audit log last succeeded on 20 Nov 2026 at 12:59 UTC, 2 h 1 min ago. It should run every hour, so at least one run is missing.'); expect(words(await attention())).toMatch(/12:59 UTC/);
  });
  kase('C-02', 'boundary', 'every hour: a success exactly two hours ago is in time, one second more is late', async () => {
    await platform(['audit.seal']); await job('audit.seal', 'done', utc('13:00')); expect(having(await read(), /13:00 UTC/)[0]!.text).not.toMatch(LATE); expect(words(await attention())).not.toMatch(/13:00/);
    await platform(['audit.seal']); await job('audit.seal', 'done', utc('12:59:59')); expect(having(await read(), /12:59/)[0]!.text).toMatch(LATE); expect(words(await attention())).toMatch(/12:59/);
  });
  kase('C-03', 'boundary', 'every minute: never late before three minutes. Exactly three is in time, one second more is late', async () => {
    await platform(['monitor.check']); await job('monitor.check', 'done', utc('14:57')); expect(having(await read(), /14:57/)[0]!.text).not.toMatch(LATE); await platform(['monitor.check']); await job('monitor.check', 'done', utc('14:56:59')); expect(having(await read(), /14:56/)[0]!.text).toMatch(LATE);
  });
  kase('C-04', 'boundary', 'every day: 47 hours is in time, 48 hours and a second is late', async () => {
    await platform(['retention.sweep', 'saas.usage']); await job('retention.sweep', 'done', utc('16:00', '2026-11-18')); await job('saas.usage', 'done', utc('14:59:59', '2026-11-18')); const j = await read(); expect(having(j, /18 Nov 2026 at 16:00/)[0]!.text).not.toMatch(LATE); expect(having(j, /18 Nov 2026 at 14:59/)[0]!.text).toMatch(LATE);
  });
  kase('C-05', 'answer', 'everything succeeded a minute ago: nothing needs attention, and every kind has its line', async () => { await platform(); expect(words(await attention())).toMatch(QUIET); b.noModel(); const j = (await b.ask(REF, WHEN, U.admin)).json; expect(having(j, /14:59 UTC/).length).toBeGreaterThanOrEqual(KINDS.length); });
  kase('C-06', 'unknown', 'work without a success in the list: no success is recorded. Not "it never ran", and not a time', async () => { await platform(['storage.look']); const j = await read(), hit = having(j, /no success|not known|no record|not recorded|has not succeeded|none is recorded/i); expect(hit.length).toBeGreaterThan(0); expect(hit.map((s) => s.text).join()).not.toMatch(/1970|never (ran|run)/i); });
  kase('C-07', 'state', 'an empty list, as after the first start: nothing is said to be in order', async () => { await platform(KINDS); const j = await attention(); expect(words(j)).not.toMatch(QUIET); expect(all(await read())).not.toMatch(/1970/); });
  kase('C-08', 'state', 'an older success written after a newer one (two workers): the latest success counts', async () => { await platform(['audit.seal']); await job('audit.seal', 'done', utc('14:20')); await job('audit.seal', 'done', utc('11:10')); const j = await read(); expect(words(j)).toMatch(/14:20/); expect(words(j)).not.toMatch(/11:10/); });
  kase('C-09', 'state', 'the clock of the worker is 40 seconds ahead: no negative age', async () => { await platform(['audit.seal']); await job('audit.seal', 'done', utc('15:00:40')); const j = await read(); expect(words(j)).toMatch(/15:00/); });
  kase('C-10', 'state', 'work that this deployment does not do is not late, even when it once ran', async () => { const cfg = b.h.deps.cfg as any, was = cfg.STORAGE_RECONCILE_SCHEDULE; cfg.STORAGE_RECONCILE_SCHEDULE = 'off'; try { await platform(['storage.look']); await job('storage.look', 'done', utc('03:33', '2026-11-02')); for (const s of having(await read(), /2 Nov 2026/)) expect(s.text).not.toMatch(LATE); expect(words(await attention())).not.toMatch(/2 Nov 2026/); } finally { cfg.STORAGE_RECONCILE_SCHEDULE = was; } });
});

describe('Core: what was given up, what waits, and the connections', () => {
  kase('C-20', 'answer', 'a job that was given up needs attention, also when a later one of the same kind succeeded; that it did is said too', async () => {
    await platform(['maintenance.generate']); await job('maintenance.generate', 'dead', utc('02:11'), { attempts: 5, error: SECRET }); await job('maintenance.generate', 'done', utc('13:47')); const t = words(await attention()); expect(t).toMatch(/given up|gave up/i); expect(t).not.toMatch(QUIET); expect(words(await read())).toMatch(/13:47/);
  });
  kase('C-21', 'state', 'a job that failed and waits for another attempt; a job that simply waits its turn does not need attention', async () => {
    await platform(['reports.scheduled']); await job('reports.scheduled', 'done', utc('01:00')); await job('reports.scheduled', 'queued', utc('14:40'), { attempts: 0, runAt: utc('15:10') }); expect(words(await attention())).toMatch(QUIET); await job('reports.scheduled', 'queued', utc('14:41'), { attempts: 2, runAt: utc('15:12'), error: SECRET }); const t = words(await attention()); expect(t).toMatch(/another attempt|again|retr/i); expect(t).not.toMatch(QUIET);
  });
  kase('C-22', 'hostile', 'the text of an error, an address, a password, an organisation: in nothing, for nobody', async () => {
    await platform(); await job('message.send', 'dead', utc('02:11'), { attempts: 5, error: SECRET }); await connection({ state: 'failing', failures: 4 }); const seen = b.model((o) => o.slice(0, 2).map((s) => s.id)); b.later(); for (const q of WORK_QUESTIONS) await b.ask(REF, q, U.admin); b.h.advance(-61_000);
    const j = await read(); expect(JSON.stringify(j)).not.toMatch(/ECONN|hunter2|10\.0\.0\.7|Harbour|ten_|esite_|HO_SECRET|HO-PLANT|env:|int_ho/); expect(seen.join('\n')).not.toMatch(/ECONN|hunter2|10\.0\.0\.7|Harbour|ten_harbour|esite_|HO_SECRET|HO-PLANT|int_ho|@/);
  });
  kase('C-23', 'state', 'a kind of work that the code has no name for: listed in words that can be read, and judged only by what is known', async () => {
    await platform(); await job('partner.nightly_sync', 'done', utc('04:44')); await job('partner.nightly_sync', 'dead', utc('05:55'), { attempts: 5 }); const j = await read(), s = having(j, /04:44/); expect(s.length).toBeGreaterThan(0); expect(s[0]!.text).not.toMatch(LATE); expect(s[0]!.text, 'how often it should run is not known').not.toMatch(/should run every/i); expect(words(await attention())).toMatch(/partner|given up/i);
  });
  kase('C-24', 'state', 'a job in the hands of a worker for three hours (its worker died): not said to have succeeded, and the work is late', async () => { await platform(['csms.stale']); await job('csms.stale', 'done', utc('11:59')); await job('csms.stale', 'running', utc('12:01'), { locked: utc('12:06') }); expect(having(await read(), /11:59/)[0]!.text).toMatch(LATE); });
  kase('C-25', 'answer', 'connections by manufacturer: two of the one, one of the other; one fails, and that one needs attention', async () => {
    await platform(); await connection({ adapter: 'huawei.fusionsolar', site: 'esite_harbour_cold' }); await connection({ adapter: 'huawei.fusionsolar', state: 'failing', failures: 4, success: utc('09:09') }); await connection({ adapter: 'solaredge.monitoring' }); const t = words(await read()); expect(t).toMatch(/Huawei/); expect(t).toMatch(/SolarEdge/); const a = words(await attention()); expect(a).toMatch(/Huawei/); expect(a).not.toMatch(QUIET); expect(a).not.toMatch(/SolarEdge/);
  });
  kase('C-26', 'state', 'a connection that Tropos itself switched off because the key was refused (enabled is false): needs attention', async () => { await platform(); await connection({ state: 'auth_failed', enabled: false, failures: 1, success: utc('09:09') }); const t = words(await attention()); expect(t).toMatch(/SolarEdge/); expect(t).not.toMatch(QUIET); });
  kase('C-27', 'state', 'a connection that a person switched off: nobody expects readings, so it is no alarm', async () => { await platform(); await connection({ state: 'disabled', enabled: false, success: utc('09:09', '2026-10-01') }); expect(words(await attention())).toMatch(QUIET); });
  kase('C-28', 'state', 'marked "ok", but the last success is five hours old (nobody polls): not read as planned', async () => { await platform(); await connection({ state: 'ok', success: utc('10:00'), attempt: utc('10:00') }); const t = words(await attention()); expect(t).toMatch(/SolarEdge/); expect(t).not.toMatch(QUIET); }); // was FINDING 3
  kase('C-29', 'unknown', 'a new connection that was never read: no success is recorded; not a failure of the portal', async () => { await platform(); await connection({ state: 'pending', success: null, attempt: null, created: utc('14:58') }); const t = words(await read()); expect(t).toMatch(/SolarEdge/); expect(t.split('\n').filter((x) => /SolarEdge/.test(x)).join()).not.toMatch(/1970|refused|fail(ed|s|ing)/i); }); // CORRECTED: only the statement about the connection
  kase('C-30', 'answer', 'simulated connections are not counted as connections to a portal', async () => { await platform(); const t = words(await read()); expect(t).not.toMatch(/\b[1-9]\d* (simulated )?connections?\b/i); });
  kase('C-31', 'answer', 'two open signals at one gateway and one at another are two gateways', async () => {
    await platform(); for (const [g, k] of [['egw_heldoutcore1', 2], ['egw_heldoutcore2', 1]] as const) { await b.sys(`INSERT INTO edge_gateways (id, tenant_id, energy_site_id, name, created_by, created_at) VALUES ($1,'ten_harbour','esite_harbour_cold','SYNTHETIC gateway of Harbour','usr_harbour',$2)`, [g, utc('08:00')]); await b.sys(`UPDATE edge_gateways SET status='awaiting_approval' WHERE id=$1`, [g]); await b.sys(`UPDATE edge_gateways SET status='active', approved_by='usr_harbour', approved_at=$2 WHERE id=$1`, [g, utc('08:01')]); /* CORRECTED: only a gateway in service has signals in operation */ for (const sig of ['offline', 'data_loss'].slice(0, k)) await b.sys(`INSERT INTO edge_gateway_signals (gateway_id, tenant_id, energy_site_id, signal, opened_at, last_observed_at) VALUES ($1,'ten_harbour','esite_harbour_cold',$2,$3,$3)`, [g, sig, utc('10:00')]); }
    const hit = having(await read(), /gateway/i); expect(hit.map((s) => s.text).join()).toMatch(/\b2\b|two/i); expect(hit.map((s) => s.text).join()).not.toMatch(/\b3\b|three/i);
  });
  kase('C-32', 'state', 'reading from portals is switched off for the whole deployment while a connection is switched on: it is not called in order', async () => { const cfg = b.h.deps.cfg as any, was = cfg.ENERGY_CONNECTORS; cfg.ENERGY_CONNECTORS = 'off'; try { await platform(['energy.poll']); await connection({ state: 'ok', success: utc('09:00', '2026-11-02'), attempt: utc('09:00', '2026-11-02') }); expect(having(await read(), /SolarEdge/).map((s) => s.text).join()).not.toMatch(/as planned|in order/i); } finally { cfg.ENERGY_CONNECTORS = was; } }); // was FINDING 3
});

describe('Core: who may, and what a model can do', () => {
  kase('C-40', 'denied', 'everybody who is no platform administrator, nobody without sign-in, and no other name after the colon', async () => {
    for (const who of [U.operator, U.energyMgr, U.driver, U.ministry, U.orgAdmin, U.host, U.tech, 'transition.publisher@example.invalid']) await b.denied(REF, who, 'core.work:none'); expect((await b.open(REF)).status).toBe(401); expect((await b.open(REF, U.admin2)).status).toBe(200); expect((await b.open('core.work:ten_harbour', U.admin)).status).toBe(404);
  });
  kase('C-41', 'ask', 'typed text 400, a question of another product 422, no right 404, no sign-in 401', async () => { expect((await b.ask(REF, 'Restart the worker', U.admin)).status).toBe(400); expect((await b.ask(REF, SESSION_QUESTIONS[0], U.admin)).status).toBe(422); expect((await b.ask(REF, WHEN, U.operator)).status).toBe(404); expect((await b.ask(REF, WHEN)).status).toBe(401); });
  kase('C-42', 'ask', 'a model cannot leave out what was given up, what is late and which connection is not read', async () => {
    await platform(['audit.seal']); await job('audit.seal', 'done', utc('09:31')); await job('message.send', 'dead', utc('02:11'), { attempts: 5 }); await job('payments.reconcile', 'dead', utc('03:12'), { attempts: 5 }); await connection({ state: 'failing', failures: 4, success: utc('09:09') });
    for (const pick of [(o: any[]) => [o.at(-1).id], (o: any[]) => [o[0].id], () => [], () => ['es_invented']]) { b.later(); b.model(pick); const j = (await b.ask(REF, ATTENTION, U.admin)).json, t = words(j); b.h.advance(-61_000); expect(t).toMatch(/09:31/); expect(having(j, /given up|gave up/i).length).toBeGreaterThanOrEqual(2); expect(t).toMatch(/SolarEdge/); }
  });
  kase('C-43', 'ask', 'the second question: without a budget the answer is complete and says that no model chose', async () => { await platform(); const kept = await b.sys(`DELETE FROM ai_budgets WHERE product='platform' RETURNING id`); expect(kept.length).toBe(1); b.later(); const seen = b.model((o) => [o[0]!.id]); const j = (await b.ask(REF, WHEN, U.admin)).json; b.h.advance(-61_000); await b.budgets(['platform'], []); expect(seen).toHaveLength(0); expect(j.by).toBe('tropos'); expect(having(j, /14:59 UTC/).length).toBeGreaterThanOrEqual(KINDS.length); });
  kase('C-44', 'denied', 'reading changes nothing: no job, no connection and no signal is different afterwards', async () => { await platform(); await job('message.send', 'dead', utc('02:11'), { attempts: 5 }); const state = async () => JSON.stringify([await b.sys('SELECT kind, state, attempts, updated_at FROM jobs ORDER BY id'), await b.sys('SELECT id, poll_state, enabled, next_attempt_at FROM integration_connections ORDER BY id'), await b.sys('SELECT id, resolved_at FROM edge_gateway_signals ORDER BY id')]); const before = await state(); await read(); await attention(); expect(await state()).toBe(before); void MIN; });
});

// Written AFTER the first three runs and after reading the answers, still before reading the implementation.
describe('Core, second set', () => {
  kase('C-50', 'state', 'the worker stands still since 10:00: the connection that it read last at 09:58 is not "read as planned" beside it', async () => {
    await platform(KINDS); for (const k of KINDS) await job(k, 'done', utc('10:00')); await connection({ state: 'ok', success: utc('09:58'), attempt: utc('09:58') }); const j = await read(); expect(having(j, /Reading the connected solar portals/)[0]!.text).toMatch(LATE); expect(having(j, /SolarEdge/)[0]!.text).not.toMatch(/as planned/i); // was FINDING 3
  });
  kase('C-51', 'state', 'two kinds of work without a name: a reader can tell which of them was given up', async () => {
    await platform(); await job('partner.nightly_sync', 'done', utc('04:44')); await job('legacy.export', 'dead', utc('05:55'), { attempts: 5 }); const j = await attention(), k = having(j, /05:55/); expect(k).toHaveLength(1); expect(k[0]!.text).toMatch(/legacy|export/i); // was FINDING 16
  });
  kase('C-52', 'boundary', 'a connection that is read every 15 minutes: 16 minutes is no cause for attention', async () => { await platform(); await connection({ state: 'ok', success: utc('14:44'), attempt: utc('14:44') }); expect(words(await attention())).toMatch(QUIET); });
  kase('C-53', 'state', 'the daily limit of the portal is reached: said as that, and not as a refused sign-in', async () => { await platform(); await connection({ state: 'rate_limited', success: utc('12:12') }); const t = having(await read(), /SolarEdge/)[0]!.text; expect(t).toMatch(/limit|quota/i); expect(t).not.toMatch(/sign-in/i); });
  kase('C-54', 'answer', 'a signal that is over does not count; without an open one no number is invented', async () => { await platform(); const t = words(await read()); expect(t).not.toMatch(/[1-9]\d* gateways? /i); });
});

// Written AFTER reading the implementation: states that the code suggested.
describe('Core, third set (after reading the code)', () => {
  kase('C-60', 'state', 'no credential is configured, so Tropos never tried to sign in: not "the sign-in was refused"', async () => {
    await platform(); await connection({ state: 'pending', success: null, attempt: null, created: utc('14:00') }); await b.sys(`UPDATE integration_connections SET next_attempt_at=NULL WHERE mode='live_readonly'`); const { pollConnections } = await import('../src/services/energy-connectors'); const [r] = await pollConnections(b.h.deps, { env: {}, fetchImpl: (async () => { throw new Error('nothing may leave this test'); }) as any }); expect(r!.outcome).toBe('no_credential');
    expect(having(await read(), /SolarEdge/).map((s) => s.text).join()).not.toMatch(/the sign-in was refused/i); // was FINDING 26
  });
});
