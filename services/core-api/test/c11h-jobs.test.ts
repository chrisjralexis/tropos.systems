// C.11H: background work after an interruption, and with two workers.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { harness } from './helpers';
import { startEngine } from '../src/services/engine';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sql = (q: string, a: unknown[] = []) => h.deps.db.sys((d) => d.query<any>(q, a)).then((r) => r.rows);

it('a job whose lease ran out behind a slow one is not started a second time', async () => {
  const ran: string[] = [];
  for (const k of ['c11h.slow', 'c11h.next']) await h.deps.jobs.enqueue(k);
  await h.deps.jobs.runDue({
    // The first job outlives the lease of both. Meanwhile another worker recovers what looks abandoned, and runs it.
    'c11h.slow': async () => { ran.push('slow'); await sql(`UPDATE jobs SET locked_until='2000-01-01' WHERE kind='c11h.next'`); await h.deps.jobs.runDue({ 'c11h.next': async () => { ran.push('next, by the other worker'); } }); },
    'c11h.next': async () => { ran.push('next, a second time'); },
  });
  expect(ran).toEqual(['slow', 'next, by the other worker']);
  expect((await sql(`SELECT kind, state, attempts FROM jobs WHERE kind LIKE 'c11h.%' ORDER BY kind`))).toEqual([{ kind: 'c11h.next', state: 'done', attempts: 2 }, { kind: 'c11h.slow', state: 'done', attempts: 1 }]);
});

it('the days without a worker are reconciled after it starts again, each once', async () => {
  const dates: string[] = [], day = (back: number) => new Date(h.deps.now().getTime() - back * 86_400_000).toISOString().slice(0, 10);
  await sql(`DELETE FROM jobs`);
  // Yesterday's run and the one of three days ago happened. The worker was down on the others.
  for (const back of [1, 3]) await sql(`INSERT INTO jobs (kind, payload, dedupe_key, state, run_at, created_at, updated_at) VALUES ('payments.reconcile', '{}', $1, 'done', $2, $2, $2)`, [`reconcile:${day(back)}`, h.deps.now().toISOString()]);
  const run = async () => { const stop = startEngine(h.deps, h.svc, { sessionMs: 1e8, outboxMs: 1e8, heartbeatMs: 1e8, jobsMs: 20, handlers: { 'monitor.check': async () => {}, 'payments.reconcile': async (p) => { dates.push((p as { date: string }).date); } } });
    await new Promise((r) => setTimeout(r, 1200)); stop(); };
  await run(); await run();
  expect(dates.sort()).toEqual([8, 7, 6, 5, 3, 1].map(day)); // the day before each missed run, and yesterday
});
