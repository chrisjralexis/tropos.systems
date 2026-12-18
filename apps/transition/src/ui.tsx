// C.9.6.1 (package E): shared helpers of the Transition app, moved unchanged out of TransitionApp.tsx.
import { useCallback, useEffect, useRef, useState } from 'react';
import { failureText, TroposApiError, type createTroposClient } from '@tropos/api-client';
import { COVERAGE_TEXT, createLatest, type CoverageLevel } from './state';

export const API = (import.meta.env.VITE_TROPOS_API_URL as string | undefined) ?? '/api';
export const errText = (e: unknown) => (e instanceof TroposApiError ? `${e.status === 404 ? 'Not found or not shared with your account.' : e.message}${e.correlationId ? ` (ref ${e.correlationId.slice(0, 8)})` : ''}` : 'Tropos Core could not be reached.');
export const n = (v: number | null | undefined, unit = '') => (v == null ? '—' : `${v.toLocaleString('en-GB')}${unit ? ` ${unit}` : ''}`);

/** Load data for the current selection. When the selection changes, the previous data is cleared at once (never
 *  shown under the new country, period or account), and a late answer for an earlier selection is discarded. */
export function useLoad<T>(fn: (() => Promise<T>) | null, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: !!fn });
  const latest = useRef(createLatest());
  const run = useCallback((keep = false) => {
    const ticket = latest.current.next();
    if (!fn) { setState({ loading: false }); return; }
    setState((s) => (keep ? { ...s, loading: true } : { loading: true }));
    fn().then((data) => { if (latest.current.isCurrent(ticket)) setState({ data, loading: false }); })
      .catch((e) => { if (latest.current.isCurrent(ticket)) setState({ loading: false, error: failureText(e) }); });
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { run(); return () => latest.current.cancel(); }, [run]);
  return { ...state, reload: () => run(true) };
}

/** Phase 6.6: one rendering of "loading" and "could not load" for every panel. A failure is an alert with Try again;
 *  it never reads as a loading message, and never as an empty result. */
// C.4 MRV-03: the regional statement mirrors the per-indicator assessment from Core; it never says "comparable" on
// its own authority. "Insufficient information" (too few usable values) is not the same as "incomparable".
export const COMPARABILITY_TEXT: Record<string, string> = {
  comparable: 'Comparable: every indicator has at least two countries with usable data on the same basis.',
  comparable_with_caveats: 'Comparable with caveats (listed per indicator):',
  incomparable: 'Not comparable for at least one indicator (reasons per indicator):',
  insufficient_information: 'Insufficient information to compare for at least one indicator:',
};
export const ASSESSMENT_LABEL: Record<string, string> = { comparable: 'comparable', comparable_with_caveats: 'comparable with caveats', incomparable: 'not comparable', insufficient_information: 'insufficient information' };
export const INDICATOR_LABEL: Record<string, string> = { re_generation_share: 'Renewable generation share', re_supply_share: 'Renewable supply share', re_capacity_share: 'Renewable capacity share', fossil_generation_share: 'Fossil generation share', ev_stock: 'EV stock' };

export function Pending({ s, what }: { s: { error?: string; reload?: () => void }; what: string }) {
  return s.error
    ? <p className="banner" role="alert">Could not load {what}. {s.error}{s.reload ? <> <button onClick={s.reload}>Try again</button></> : null}</p>
    : <p className="sub" role="status">Loading {what}…</p>;
}

export type Client = ReturnType<typeof createTroposClient>;
export const Status = ({ s }: { s: string | null }) => <span className={`pill ${s === 'simulated' || s === 'projected' ? 'warn' : s === 'verified' || s === 'measured' ? 'ok' : ''}`}>{(s ?? 'unavailable').toUpperCase()}</span>;
export const Coverage = ({ c }: { c?: CoverageLevel }) => (c ? <span className={`pill ${c === 'complete' ? 'ok' : 'warn'}`} title={COVERAGE_TEXT[c]}>{c === 'complete' ? 'COMPLETE' : c === 'partial' ? 'PARTIAL' : 'INCOMPLETE'}</span> : null);
export const MethodLink = ({ m }: { m: string }) => <a className="mono" href={`#/methodology?m=${encodeURIComponent(m)}`} title="Open the definition in the methodology register">{m}</a>;
export const Basis = ({ b }: { b?: { official: boolean; reasons: string[]; excludedSyntheticDatasets?: number; publication?: { publishedThroughTropos: boolean; approvedByInstitution: string | null; officialStatistics: boolean } } }) => (b ? (
  <div className="sub" role="note">
    {b.publication ? <div><b>Published through Tropos:</b> {b.publication.publishedThroughTropos ? 'yes' : 'no'} · <b>Approved by the institution:</b> {b.publication.approvedByInstitution ?? 'no'} · <b>Official national statistic:</b> {b.publication.officialStatistics ? 'yes' : 'no'}</div> : null}
    {b.official ? 'Official release.' : <>Not an official statistic: {b.reasons.join(' ')}</>}{b.excludedSyntheticDatasets ? ` ${b.excludedSyntheticDatasets} synthetic dataset(s) excluded.` : ''}</div>) : null);
