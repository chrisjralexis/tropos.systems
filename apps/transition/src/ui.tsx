// C.9.6.1 (package E): shared helpers of the Transition app, moved unchanged out of TransitionApp.tsx.
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { failureText, TroposApiError, type createTroposClient } from '@tropos/api-client';
import { Badge, Button } from '@tropos/ui-web';
import { COVERAGE_TEXT, createLatest, type CoverageLevel } from './state';

export const API = (import.meta.env.VITE_TROPOS_API_URL as string | undefined) ?? '/api';
export const errText = (e: unknown) => (e instanceof TroposApiError ? `${e.status === 404 ? 'Not found or not shared with your account.' : e.message}${e.correlationId ? ` (ref ${e.correlationId.slice(0, 8)})` : ''}` : 'Tropos Core could not be reached.');
export const n = (v: number | null | undefined, unit = '') => (v == null ? '—' : `${v.toLocaleString('en-GB')}${unit ? ` ${unit}` : ''}`);

/** Load data for the current selection. When the selection changes, the previous data is cleared at once (never
 *  shown under the new country, period or account), and a late answer for an earlier selection is discarded. */
export function useLoad<T>(fn: (() => Promise<T>) | null, deps: unknown[]) {
  // `refused`: Core answered and said no (403). Everything else that fails says nothing about access (C.10.6).
  const [state, setState] = useState<{ data?: T; error?: string; refused?: boolean; loading: boolean }>({ loading: !!fn });
  const latest = useRef(createLatest());
  const run = useCallback((keep = false) => {
    const ticket = latest.current.next();
    if (!fn) { setState({ loading: false }); return; }
    setState((s) => (keep ? { ...s, loading: true } : { loading: true }));
    fn().then((data) => { if (latest.current.isCurrent(ticket)) setState({ data, loading: false }); })
      .catch((e) => { if (latest.current.isCurrent(ticket)) setState({ loading: false, error: failureText(e), refused: e instanceof TroposApiError && e.status === 403 }); });
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  // Before the browser draws: otherwise the earlier figures stay for a moment under a new country or period (C.10.5).
  useLayoutEffect(() => { run(); return () => latest.current.cancel(); }, [run]);
  return { ...state, reload: () => run(true) };
}

/** Phase 6.6: one rendering of "loading" and "could not load" for every panel. A failure is an alert with Try again;
 *  it never reads as a loading message, and never as an empty result. */
export const ASSESSMENT_LABEL: Record<string, string> = { comparable: 'comparable', comparable_with_caveats: 'comparable with caveats', incomparable: 'not comparable', insufficient_information: 'insufficient information' };

export function Pending({ s, what }: { s: { error?: string; reload?: () => void }; what: string }) {
  return s.error
    ? <p className="banner" role="alert">Could not load {what}. {s.error}{s.reload ? <> <Button size="sm" onClick={s.reload}>Try again</Button></> : null}</p>
    : <p className="sub" role="status">Loading {what}…</p>;
}

export type Client = ReturnType<typeof createTroposClient>;
/** The colours of ProvenanceTag, so that one word has one colour in every product (stage 5). */
const STATUS_TONE: Record<string, 'ok' | 'info' | 'warn' | 'brand'> = { measured: 'ok', verified: 'ok', reported: 'info', estimated: 'warn', projected: 'warn', simulated: 'brand' };
export const Status = ({ s }: { s: string | null }) => <Badge tone={STATUS_TONE[s ?? ''] ?? 'neutral'}>{(s ?? 'unavailable').toUpperCase()}</Badge>;
export const Coverage = ({ c }: { c?: CoverageLevel }) => (c ? <Badge tone={c === 'complete' ? 'ok' : 'warn'} title={COVERAGE_TEXT[c]}>{c === 'complete' ? 'COMPLETE' : c === 'partial' ? 'PARTIAL' : 'INCOMPLETE'}</Badge> : null);
export const MethodLink = ({ m }: { m: string }) => <a className="mono" href={`#/methodology?m=${encodeURIComponent(m)}`} title="Open the definition in the methodology register">{m}</a>;
/** What the figures are based on. The one thing nobody may miss stays visible; the full statement opens below it. */
export const Basis = ({ b }: { b?: { official: boolean; synthetic?: boolean; reasons: string[]; excludedSyntheticDatasets?: number; publication?: { publishedThroughTropos: boolean; approvedByInstitution: string | null; officialStatistics: boolean } } }) => (b ? (
  <div className="sub tt-basis" role="note">
    <b>{b.official ? 'Official release.' : 'Not an official statistic.'}</b>{b.synthetic ? ' Synthetic demonstration data: not supplied by any government, utility or regulator.' : ''}{b.excludedSyntheticDatasets ? ` ${b.excludedSyntheticDatasets} synthetic dataset(s) excluded.` : ''}
    {b.publication || b.reasons.length ? <details><summary>What this is based on</summary>
      {b.publication ? <div><b>Published through Tropos:</b> {b.publication.publishedThroughTropos ? 'yes' : 'no'} · <b>Approved by the institution:</b> {b.publication.approvedByInstitution ?? 'no'} · <b>Official national statistic:</b> {b.publication.officialStatistics ? 'yes' : 'no'}</div> : null}
      {b.official ? null : <ul className="tt-notes">{b.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}</details> : null}
  </div>) : null);
