// Phase 6.5: data loading that cannot show one site's or one account's data under another.
//
// Every load has a KEY (for example token + site + period). An answer is applied only if it belongs to the latest
// request (RequestGate), and the data is shown only while its key is still the current one (visible). So:
//   - a slow answer for site A that arrives after the person switched to site B is discarded;
//   - while B loads, A's figures are NOT shown (the screen says "loading" instead);
//   - after sign-out (no token, no key) or an account switch (new token, new key) nothing from before is shown.
// Backend authorisation stays authoritative; this only stops the client from displaying the wrong thing.
import { useCallback, useEffect, useRef, useState } from 'react';
import { failureText, TroposApiError } from '@tropos/api-client';

/** Latest-request-wins: begin() returns a ticket that is valid until a newer begin() or invalidate(). */
export class RequestGate {
  private n = 0;
  begin(): () => boolean { const id = ++this.n; return () => this.n === id; }
  invalidate(): void { this.n++; }
}

export interface LoadState<T> { key: string | null; data?: T; error?: string; loading: boolean; loadedAt?: string }

/** What the screen may show for `key`: the stored state only if it was loaded for that same key. */
export function visible<T>(st: LoadState<T>, key: string | null): LoadState<T> {
  if (key == null) return { key: null, loading: false };
  return st.key === key ? st : { key, loading: true };
}

export const loadKey = (enabled: boolean, deps: readonly unknown[]): string | null => (enabled ? JSON.stringify(deps) : null);

export function useLoad<T>(fn: (() => Promise<T>) | null, deps: unknown[]) {
  const key = loadKey(!!fn, deps);
  const gate = useRef(new RequestGate());
  const [st, setSt] = useState<LoadState<T>>({ key: null, loading: !!fn });
  const run = useCallback(() => {
    const current = gate.current.begin();
    if (!fn) { setSt({ key: null, loading: false }); return; }
    setSt((s) => (s.key === key ? { ...s, loading: true } : { key, loading: true }));
    fn().then((data) => { if (current()) setSt({ key, data, loading: false, loadedAt: new Date().toISOString() }); })
      // A failed reload of the SAME key keeps its data (shown with the error); a different key never inherits data.
      .catch((e) => { if (current()) setSt((s) => ({ key, data: s.key === key ? s.data : undefined, loading: false, error: failureText(e) })); });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { run(); const g = gate.current; return () => g.invalidate(); }, [run]);
  return { ...visible(st, key), reload: run };
}

/** A refused answer of a plain fetch in the same words as every other failure, never a bare status number. */
export async function responseText(r: Response): Promise<string> {
  const e = ((await r.json().catch(() => null)) as { error?: { code?: string; message?: string; correlationId?: string } } | null)?.error;
  const wait = Number(r.headers.get('retry-after'));
  return failureText(new TroposApiError(r.status, (e?.code ?? 'internal') as never, e?.message ?? `status ${r.status}`, e?.correlationId, undefined, Number.isFinite(wait) && wait > 0 ? wait : undefined));
}
