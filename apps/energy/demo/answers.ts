// The server of the public demonstration: there is none (docs/115). Requests of the application are answered here, inside the browser, from the
// answers that the real Tropos Core gave when the demonstration was built. A change is refused, with words the application shows. Nothing leaves
// the browser, whatever a visitor types or changes in the address: there is no address to send it to.
export interface Recording { now: string; answers: Record<string, [status: number, type: string, body: number, headers?: Record<string, string>]>; bodies: string[] }

export const NOT_CHANGED = 'Not available in this demonstration. Nothing was changed.';
export const NOT_SHOWN = 'This part is not included in the demonstration.';
export const ONLY_THESE = 'This demonstration answers the suggested questions only. Nothing was sent.';

/** The same question in any order of its parameters. */
export const keyOf = (method: string, url: URL) => { const q = [...url.searchParams].map(([k, v]) => `${k}=${v}`).sort().join('&'); return `${method} ${url.pathname.replace(/^\/api/, '')}${q ? `?${q}` : ''}`; };

type Work = { workOrders: { kind: string; state: string; dueStatus: string; severity: string | null; assignee: { id: string } | null }[]; total: number };
const LIST = '/v1/energy/maintenance/portfolio', NARROWS = ['tenantId', 'kind', 'state', 'due', 'severity', 'assignee'];
/** The list of work has far too many combinations of filters to record them all. The whole list of each facility is recorded in each order, and
 *  narrowed here. The recorder asks Tropos Core for every single filter and for combinations, and stops if this gives another answer. */
export function narrowWork(whole: string, q: URLSearchParams): string {
  const d = JSON.parse(whole) as Work, is = (k: string, v: string | null | undefined) => !q.get(k) || q.get(k) === v;
  d.workOrders = d.workOrders.filter((w) => is('kind', w.kind) && is('due', w.dueStatus) && is('severity', w.severity) && (q.get('state') === 'active' ? ['open', 'scheduled', 'in_progress'].includes(w.state) : is('state', w.state))
    && is('assignee', w.assignee ? w.assignee.id : 'none')); // "me" is the owner, who does no maintenance work
  d.total = d.workOrders.length; return JSON.stringify(d);
}

export function createAnswers(rec: Recording, onUnknown: (key: string) => void = () => {}) {
  const known = new Map(Object.entries(rec.answers).map(([k, a]) => { const m = /^(\S+) (\S+)(?: (.*))?$/s.exec(k)!; return [keyOf(m[1]!, new URL(m[2]!, 'https://x.invalid')) + (m[3] ? ` ${m[3]}` : ''), a] as const; }));
  const refuse = (message: string) => new Response(JSON.stringify({ error: { code: 'demonstration', message } }), { status: 422, headers: { 'content-type': 'application/json' } }); // 422: the words are shown as they are; 403 would speak of an account
  return (url: URL, init: { method?: string; body?: unknown } = {}): Response => {
    const method = (init.method ?? 'GET').toUpperCase(), key = keyOf(method, url);
    const a = known.get(method === 'GET' ? key : `${key} ${typeof init.body === 'string' ? init.body : ''}`);
    if (a) return new Response(rec.bodies[a[2]], { status: a[0], headers: { 'content-type': a[1], ...a[3] } });
    if (method === 'GET' && url.pathname.endsWith(LIST)) {
      const whole = new URL(url); for (const k of NARROWS) whole.searchParams.delete(k);
      const w = known.get(keyOf('GET', whole)); if (w) return new Response(narrowWork(rec.bodies[w[2]]!, url.searchParams), { headers: { 'content-type': w[1] } });
    }
    if (method !== 'GET') return refuse(url.pathname.endsWith('/copilot') ? ONLY_THESE : NOT_CHANGED);
    onUnknown(key); return refuse(NOT_SHOWN);
  };
}

/** The clock stands still at the day of the recording: figures, charts, due dates and reports belong together. */
export function stopClock(now: string) {
  const Real = Date, at = Real.parse(now);
  const Stopped = new Proxy(Real, { construct: (T, args, N) => Reflect.construct(T, args.length ? args : [at], N), apply: () => new Real(at).toString(), get: (T, k, r) => (k === 'now' ? () => at : Reflect.get(T, k, r)) });
  globalThis.Date = Stopped as DateConstructor;
}
