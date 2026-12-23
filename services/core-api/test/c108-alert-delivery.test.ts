// C.10.8: an alert that does not arrive is tried again, and is never lost without a word. Found in the staging rehearsal: `verify
// --send-test-alert` said "sent" while the program ended before the message had left, and a refused address was ignored.
import { describe, expect, it } from 'vitest';
import { createAlertSink, createErrorReporter, createLogger } from '../src/obs/log';

const URL_ = 'https://hooks.example.invalid/services/T0/SECRET-PART';
function setup(answers: (number | Error)[], retryAfterMs = [1, 1]) {
  const lines: string[] = [], bodies: any[] = []; let now = new Date('2026-12-23T12:00:00Z');
  const f = (async (_u: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body))); const a = answers.shift() ?? 200; if (a instanceof Error) throw a; return new Response('', { status: a }); }) as unknown as typeof fetch;
  const sink = createAlertSink({ TROPOS_ENV: 'staging', ALERT_WEBHOOK_URL: URL_ }, createLogger('debug', (l) => lines.push(l)), () => now, { fetch: f, retryAfterMs });
  return { sink, lines, bodies, later: (min: number) => { now = new Date(now.getTime() + min * 60_000); } };
}
const down = () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });

describe('alert delivery', () => {
  it('settled() waits until the message has arrived', async () => {
    const s = setup([202]); s.sink.alert('edge.data_loss.gw_1', 'SYNTHETIC loss');
    expect(await s.sink.settled()).toEqual([]);
    expect(s.bodies).toEqual([expect.objectContaining({ key: 'edge.data_loss.gw_1', environment: 'staging' })]);
  });
  it('a destination that is away for a moment gets the alert once', async () => {
    const s = setup([down(), 503, 200]); s.sink.alert('job.dead.x', 'SYNTHETIC');
    expect(await s.sink.settled()).toEqual([]); expect(s.bodies).toHaveLength(3);
    expect(s.lines.join()).not.toMatch(/NOT DELIVERED/);
  });
  it('one that stays away is written to the log as an error with the reason, and never with the address', async () => {
    const s = setup([down(), down(), down()]); s.sink.alert('job.dead.x', 'SYNTHETIC');
    expect(await s.sink.settled()).toEqual([{ key: 'job.dead.x', reason: 'ECONNREFUSED' }]);
    const line = s.lines.find((l) => l.includes('NOT DELIVERED'))!;
    expect(JSON.parse(line)).toMatchObject({ level: 'error', msg: 'ALERT NOT DELIVERED job.dead.x', reason: 'ECONNREFUSED' });
    expect(s.lines.join()).not.toMatch(/SECRET-PART|hooks\.example/);
  });
  it('a wrong address or key is not tried again: waiting does not correct it', async () => {
    for (const code of [404, 403, 401, 410]) { const s = setup([code, 200, 200]); s.sink.alert('k', 'SYNTHETIC'); expect(await s.sink.settled()).toEqual([{ key: 'k', reason: `HTTP ${code}` }]); expect(s.bodies).toHaveLength(1); }
    const busy = setup([429, 200]); busy.sink.alert('k', 'SYNTHETIC'); expect(await busy.sink.settled()).toEqual([]); expect(busy.bodies).toHaveLength(2);
  });
  it('a lost alert does not hold back the next one; one that arrived does, for 15 minutes', async () => {
    const s = setup([404, 200]); s.sink.alert('k', 'first'); await s.sink.settled(); s.sink.alert('k', 'second'); await s.sink.settled();
    expect(s.bodies.map((b) => b.summary)).toEqual(['first', 'second']);
    s.later(14); s.sink.alert('k', 'third'); await s.sink.settled(); expect(s.bodies).toHaveLength(2);
    s.later(2); s.sink.alert('k', 'fourth'); await s.sink.settled(); expect(s.bodies).toHaveLength(3);
  });
  it('without a destination nothing is sent and nothing is called lost', async () => {
    const lines: string[] = []; const sink = createAlertSink({ TROPOS_ENV: 'staging' }, createLogger('debug', (l) => lines.push(l)));
    sink.alert('k', 'SYNTHETIC'); expect(await sink.settled()).toEqual([]); expect(lines).toHaveLength(1);
  });
  it('an error report that does not arrive is said in the log, without the address', async () => {
    const lines: string[] = []; createErrorReporter({ TROPOS_ENV: 'staging', ERROR_REPORT_URL: 'http://127.0.0.1:1/SECRET-PART' }, createLogger('debug', (l) => lines.push(l))).capture(new Error('SYNTHETIC'));
    await expect.poll(() => lines.join('\n')).toMatch(/an error report did not arrive/); expect(lines.join()).not.toMatch(/SECRET-PART/);
  });
});
