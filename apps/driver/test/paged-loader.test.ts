// C.9.6 §15.6: stale responses never override newer state in Driver's period-filtered lists and summaries.
import { describe, expect, it } from 'vitest';
import { createPagedLoader, createRequestGate, type PagedState } from '../src/state/pagedLoader';

type Row = { id: string };
type Pg = { data: Row[]; nextCursor: string | null; period: string };
const deferred = <T,>() => { let resolve!: (v: T) => void; let reject!: (e: unknown) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

function harness() {
  const calls: { period: string; cursor?: string; d: ReturnType<typeof deferred<Pg>> }[] = [];
  const states: PagedState<string, Pg>[] = [];
  const l = createPagedLoader<string, Row, Pg>({ initial: '12m', fetch: (period, cursor) => { const d = deferred<Pg>(); calls.push({ period, cursor, d }); return d.promise; }, onChange: (s) => states.push(s) });
  const page = (period: string, ids: string[], next: string | null = null): Pg => ({ period, data: ids.map((id) => ({ id })), nextCursor: next });
  return { l, calls, states, page };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('paged period loader', () => {
  it('rapid period switching: only the latest period is shown, whatever order the responses arrive in', async () => {
    const { l, calls, page } = harness();
    void l.setPeriod('12m'); void l.setPeriod('30d'); void l.setPeriod('ytd');
    calls[2]!.d.resolve(page('ytd', ['y1']));
    await tick();
    calls[0]!.d.resolve(page('12m', ['a1', 'a2'])); calls[1]!.d.resolve(page('30d', ['b1']));
    await tick();
    expect(l.state.period).toBe('ytd');
    expect(l.state.page?.period).toBe('ytd');
    expect(l.state.page?.data.map((r) => r.id)).toEqual(['y1']);
  });

  it('an earlier load of the SAME period cannot overwrite a newer one (12m → 30d → 12m)', async () => {
    const { l, calls, page } = harness();
    void l.setPeriod('12m'); void l.setPeriod('30d'); void l.setPeriod('12m');
    calls[2]!.d.resolve(page('12m', ['new']));
    await tick();
    calls[0]!.d.resolve(page('12m', ['old']));
    await tick();
    expect(l.state.page?.data.map((r) => r.id)).toEqual(['new']);
  });

  it('a stale failure never marks the current period as failed', async () => {
    const { l, calls, page } = harness();
    void l.setPeriod('12m'); void l.setPeriod('30d');
    calls[1]!.d.resolve(page('30d', ['b1'])); await tick();
    calls[0]!.d.reject(new Error('network')); await tick();
    expect(l.state.error).toBe(false);
    expect(l.state.page?.period).toBe('30d');
  });

  it('pagination during a period change: the old page is discarded, never appended to the new period', async () => {
    const { l, calls, page } = harness();
    void l.setPeriod('12m');
    calls[0]!.d.resolve(page('12m', ['a1', 'a2'], 'c1')); await tick();
    void l.loadMore();
    expect(calls[1]).toMatchObject({ period: '12m', cursor: 'c1' });
    void l.setPeriod('30d');
    calls[2]!.d.resolve(page('30d', ['b1'])); await tick();
    calls[1]!.d.resolve(page('12m', ['a3'])); await tick();
    expect(l.state.page?.data.map((r) => r.id)).toEqual(['b1']);
    expect(l.state.loadingMore).toBe(false);
  });

  it('load more appends once, de-duplicates, and refuses a second concurrent load-more', async () => {
    const { l, calls, page } = harness();
    void l.setPeriod('12m');
    calls[0]!.d.resolve(page('12m', ['a1', 'a2'], 'c1')); await tick();
    void l.loadMore(); void l.loadMore();
    expect(calls).toHaveLength(2);
    calls[1]!.d.resolve(page('12m', ['a2', 'a3'], null)); await tick();
    expect(l.state.page?.data.map((r) => r.id)).toEqual(['a1', 'a2', 'a3']);
    expect(l.state.page?.nextCursor).toBeNull();
  });

  it('sign-out during a request: the previous person\'s response is dropped and nothing remains', async () => {
    const { l, calls, page } = harness();
    void l.setPeriod('12m');
    l.reset();
    calls[0]!.d.resolve(page('12m', ['someone-else'])); await tick();
    expect(l.state.page).toBeNull();
    expect(l.state.loading).toBe(false);
  });

  it('failure then user retry: the retry result is shown; nothing retried automatically', async () => {
    const { l, calls, page } = harness();
    void l.setPeriod('12m');
    calls[0]!.d.reject(new Error('offline')); await tick();
    expect(l.state.error).toBe(true);
    expect(calls).toHaveLength(1);
    void l.retry();
    calls[1]!.d.resolve(page('12m', ['a1'])); await tick();
    expect(l.state).toMatchObject({ error: false, loading: false });
    expect(l.state.page?.data).toHaveLength(1);
  });

  it('after unmount (dispose) no state change is emitted', async () => {
    const { l, calls, states, page } = harness();
    void l.setPeriod('12m');
    const n = states.length;
    l.dispose();
    calls[0]!.d.resolve(page('12m', ['a1'])); await tick();
    expect(states.length).toBe(n);
  });

  it('reload after an edit keeps the list visible until the fresh page arrives', async () => {
    const { l, calls, page } = harness();
    void l.setPeriod('12m');
    calls[0]!.d.resolve(page('12m', ['a1'])); await tick();
    void l.reload();
    expect(l.state.page?.data.map((r) => r.id)).toEqual(['a1']);
    calls[1]!.d.resolve(page('12m', ['a1', 'a0'])); await tick();
    expect(l.state.page?.data).toHaveLength(2);
  });
});

describe('request gate (charging summary period)', () => {
  it('only the newest token applies', () => {
    const g = createRequestGate();
    const a = g.next(); const b = g.next();
    expect(g.isCurrent(a)).toBe(false);
    expect(g.isCurrent(b)).toBe(true);
    g.invalidate();
    expect(g.isCurrent(b)).toBe(false);
  });
});
