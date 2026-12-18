// C.9.6 §15.6: stale-response protection for period-filtered, paged lists (home charging) and period-only summaries
// (charging analytics). Pure TypeScript (no React), so the sequencing rules are unit-tested.
//
// Rules:
//  • every first-page load starts a new generation; a response is applied only while its generation is current, so a
//    slow response for an earlier period (or an earlier load of the same period) can never overwrite a newer one;
//  • a "load more" belongs to the generation of the page it extends: a period change, reload or sign-out while it is in
//    flight discards it, and it never appends to a different period's list;
//  • errors follow the same rule (an old failure never flags the current period as failed);
//  • reset() (sign-out / account change) and dispose() (unmount) invalidate everything in flight;
//  • nothing is retried automatically — retry() is a user action and simply reloads the current period.
export type Page<T> = { data: T[]; nextCursor: string | null };
export type PagedState<P, Pg> = { period: P; page: Pg | null; error: boolean; loading: boolean; loadingMore: boolean };

export function createRequestGate() {
  let gen = 0;
  return {
    /** Start a new request generation and return its token. */
    next: () => ++gen,
    /** Token of the current generation (for work that extends the current result, e.g. load-more). */
    current: () => gen,
    isCurrent: (t: number) => t === gen,
    /** Invalidate everything in flight without starting a request. */
    invalidate: () => { gen += 1; },
  };
}

export function createPagedLoader<P, T extends { id: string }, Pg extends Page<T>>(opts: {
  initial: P;
  fetch: (period: P, cursor?: string) => Promise<Pg>;
  onChange: (s: PagedState<P, Pg>) => void;
}) {
  const gate = createRequestGate();
  let disposed = false;
  let s: PagedState<P, Pg> = { period: opts.initial, page: null, error: false, loading: false, loadingMore: false };
  const set = (patch: Partial<PagedState<P, Pg>>) => { if (disposed) return; s = { ...s, ...patch }; opts.onChange(s); };

  const load = async (period: P, keepPage: boolean) => {
    const t = gate.next();
    set({ period, loading: true, loadingMore: false, error: false, ...(keepPage ? {} : { page: null }) });
    try {
      const page = await opts.fetch(period);
      if (gate.isCurrent(t)) set({ page, loading: false, error: false });
    } catch {
      if (gate.isCurrent(t)) set({ loading: false, error: true });
    }
  };

  return {
    get state() { return s; },
    /** Switch period: clears the list at once (totals of another period must never show under this one). */
    setPeriod: (p: P) => load(p, false),
    /** Reload the current period after a change (add, edit, delete); keeps the list on screen until it arrives. */
    reload: () => load(s.period, true),
    retry: () => load(s.period, false),
    loadMore: async () => {
      const cur = s.page;
      if (!cur?.nextCursor || s.loadingMore || s.loading) return;
      const t = gate.current();
      const period = s.period;
      set({ loadingMore: true });
      try {
        const next = await opts.fetch(period, cur.nextCursor);
        if (!gate.isCurrent(t) || !s.page) return;
        const seen = new Set(s.page.data.map((x) => x.id));
        set({ page: { ...s.page, data: [...s.page.data, ...next.data.filter((x) => !seen.has(x.id))], nextCursor: next.nextCursor }, loadingMore: false });
      } catch {
        if (gate.isCurrent(t)) set({ loadingMore: false, error: true });
      }
    },
    /** Sign-out or account change: drop everything in flight and every figure of the previous person. */
    reset: (p: P = opts.initial) => { gate.invalidate(); set({ period: p, page: null, error: false, loading: false, loadingMore: false }); },
    dispose: () => { gate.invalidate(); disposed = true; },
  };
}
