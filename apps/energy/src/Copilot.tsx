// Tropos Energy — Energy Copilot (Phase C.9.0.10C; API: POST /v1/energy/sites/{id}/copilot, docs/85).
//
// The indicators are Tropos's own validated calculations (last 30 days). The AI only EXPLAINS them:
//   • the AI only chooses which of Tropos's statements answer the question; Tropos wrote every one (C.10, ADR-0011);
//   • each finding cites the evidence it relies on, and is an OBSERVATION, a HYPOTHESIS or something to CHECK;
//   • each indicator keeps its own basis (measured, calculated, estimated, simulated, no data);
//   • what to know before relying on the figures comes from Tropos, not from the AI, and is shown with or without an answer;
//   • the AI never acts: there is nothing here that changes equipment, money or records.
// With AI switched off, over budget or not entitled, the same evidence is shown without an AI answer; the rest of
// Tropos Energy never depends on this card.
//
// C.10.6: an answer belongs to its question. It is shown under the question it answers, and goes away when another is asked. Each
// statement shows the figures it rests on, with their basis; what Tropos does not know is named, not left out.
import { useRef, useState } from 'react';
import { COPILOT_QUESTIONS } from '@tropos/shared';
import { Badge, Button, Card, DataTable, ErrorState, Field, Input, Notice, Skeleton, fmtDate, type Tone } from '@tropos/ui-web';

type Client = { request: <T = any>(m: 'GET' | 'POST', p: string, b?: unknown) => Promise<T> };
type Evidence = { ref: string; label: string; value: number | string | null; unit: string | null; quality: string; estimate?: boolean };
type Finding = { statement: string; kind: 'observation' | 'hypothesis' | 'check'; evidence: string[] };
type Result = {
  dataBasis: string; period: { from: string; to: string }; timezone: string; latestReading: string | null; evidence: Evidence[];
  cautions: { kind: string; text: string }[];
  answer: { summary: string; findings: Finding[]; limitations: string[] } | null;
  ai: { status: 'ok'; provider: string; model: string; costUsd: number; cached: boolean } | { status: 'unavailable' | 'failed'; reason: string; detail: string };
  notice: string;
};

const BASIS: Record<string, { tone: Tone; label: string }> = { measured: { tone: 'ok', label: 'Measured' }, reported: { tone: 'info', label: 'Reported' }, mixed: { tone: 'warn', label: 'Mixed' }, synthetic: { tone: 'pending', label: 'Synthetic' }, none: { tone: 'neutral', label: 'No data' } };
const REASON: Record<string, string> = {
  ai_off: 'AI is switched off in this environment.', emergency_off: 'AI has been switched off by the platform administrator.',
  not_entitled: 'Your organisation does not have the Energy Copilot enabled.', budget_exhausted: 'This month\'s AI allowance has been used.',
  rate_limited: 'Too many requests in the last minute. Try again shortly.', no_indicators: 'This site has no calculated indicators for the period yet.',
  duplicate: 'This question was already sent.', no_price: 'AI is not fully configured yet.', data_class_refused: 'This data may not be sent to the configured AI provider.',
  free_text_refused: 'Typed questions are not sent to the external AI provider. Choose one of the suggested questions.', token_count_unavailable: 'The AI provider could not confirm the cost in advance, so nothing was sent.',
  provider_error: 'The AI service refused the request.', timeout: 'The AI request did not complete; whether it was processed is unknown and is being reconciled.', invalid_output: 'The AI answer did not meet Tropos\'s checks, so it is not shown.',
  access_revoked: 'Your access to this site changed while the question was being answered.', evidence_inconsistent: 'The calculated indicators contradict each other, so they were not sent for an explanation. Tell your administrator.',
};
/** What a statement is worth. The words stand on the page, so that nobody has to know what "hypothesis" means here. */
const KINDS: { kind: Finding['kind']; tone: Tone; label: string; title: string; means: string }[] = [
  { kind: 'observation', tone: 'ok', label: 'Observation', title: 'What the figures say', means: 'Follows from the indicators below.' },
  { kind: 'hypothesis', tone: 'warn', label: 'Hypothesis', title: 'Possible causes', means: 'Nobody has confirmed these. They need a look on site.' },
  { kind: 'check', tone: 'info', label: 'To check', title: 'What to check', means: 'Suggestions for the next visit. Tropos orders and changes nothing.' }];
/** An estimate stays an estimate when its inputs were simulated, so both are said. */
const basisOf = (e: Evidence) => (e.value == null ? 'No data' : [e.estimate ? 'Estimated' : '', e.quality === 'estimated' && e.estimate ? '' : e.quality].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()));
const SUGGESTED = COPILOT_QUESTIONS; // shared with the server (C.9.1: only these may go to an external provider)
const fmt = (e: Evidence) => (e.value == null ? '—' : `${typeof e.value === 'number' ? e.value.toLocaleString('en-GB', { maximumFractionDigits: 2 }) : e.value}${e.unit && e.unit !== 'count' ? ` ${e.unit}` : ''}`);
const indicators = (evidence: Evidence[]) => evidence.filter((e) => !e.ref.startsWith('context:'));
/** The indicators without a value: a person has to see what an answer could not use. */
export const unknownOf = (evidence: Evidence[]): string[] => indicators(evidence).filter((e) => e.value == null).map((e) => e.label);
export const grouped = (findings: Finding[]) => KINDS.map((k) => ({ ...k, items: findings.filter((f) => f.kind === k.kind) })).filter((g) => g.items.length);
const small = { margin: 0, font: '400 12.5px/1.55 var(--tp-font-sans)', color: 'var(--tp-color-text-muted)' } as const;
const h3 = { font: '600 14px/1.4 var(--tp-font-sans)', margin: '0 0 2px' } as const;

/** Give it `key={siteId}`: an answer about one facility must not stand under another. */
export function CopilotCard({ client, siteId }: { client: Client; siteId: string }) {
  const [typed, setTyped] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const [st, setSt] = useState<{ asked: string; busy: boolean; res: Result | null; err: string | null } | null>(null);
  const field = useRef<HTMLFormElement>(null);
  const ask = async (q: string) => {
    const asked = q.trim();
    if (asked.length < 3) { setHint('Type a question of at least three characters.'); field.current?.querySelector('input')?.focus(); return; }
    setHint(null); setSt({ asked, busy: true, res: null, err: null });
    try { const res = await client.request<Result>('POST', `/v1/energy/sites/${siteId}/copilot`, { question: asked }); setSt({ asked, busy: false, res, err: null }); }
    catch (e) { setSt({ asked, busy: false, res: null, err: (e as Error)?.message || 'Tropos Core could not be reached. Nothing was sent to an AI service.' }); }
  };
  const busy = !!st?.busy, res = st?.res ?? null;
  return (
    <div className="tp-root">
      <Card id="copilot" title={<span>Energy Copilot <Badge tone="info">Advisory</Badge></span>}
        subtitle="Ask about this site's last 30 days. The AI chooses which of Tropos's own statements answer your question; it cannot write figures or text itself, and it never changes equipment, settings or records.">
        <form ref={field} className="tp-stack" onSubmit={(e) => { e.preventDefault(); void ask(typed); }}>
          <Field label="Your question" error={hint ?? undefined}>{(f) => <Input id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid || undefined} value={typed} maxLength={500} onChange={(e) => setTyped(e.target.value)} placeholder="For example: why is generation below expected?" />}</Field>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <Button type="submit" variant="primary" loading={busy}>Ask</Button>
            {SUGGESTED.map((q) => <Button key={q} type="button" size="sm" style={{ whiteSpace: 'normal', textAlign: 'left', maxWidth: '100%', paddingBlock: 6 }} disabled={busy} onClick={() => { setTyped(q); void ask(q); }}>{q}</Button>)}
          </div>
        </form>
        {st ? (
          <div className="tp-stack" style={{ marginTop: 16 }} aria-busy={busy}>
            <p style={{ margin: 0 }}><span style={small}>You asked</span><br /><strong>{st.asked}</strong></p>
            {busy ? <div role="status"><p style={small}>Tropos works out the indicators, then asks which statements answer this…</p><Skeleton height={18} /><div style={{ height: 8 }} /><Skeleton height={120} /></div> : null}
            {st.err ? <ErrorState title="This question could not be answered" detail={st.err} onRetry={() => void ask(st.asked)} /> : null}
            {res ? <Answer res={res} /> : null}
          </div>
        ) : null}
      </Card>
    </div>
  );
}

function Answer({ res }: { res: Result }) {
  const byRef = new Map(res.evidence.map((e) => [e.ref, e])), basis = BASIS[res.dataBasis] ?? BASIS.none!, unknown = unknownOf(res.evidence);
  const answered = res.ai.status === 'ok' && res.answer ? res.answer : null;
  return (
    <div className="tp-stack">
      <p role="status" className="tp-sr">The answer is below.</p>
      {answered ? (
        <>
          <p style={{ margin: 0 }}>{answered.summary}</p>
          {grouped(answered.findings).map((g) => (
            <div key={g.kind}>
              <h3 style={h3}>{g.title} <Badge tone={g.tone}>{g.label}</Badge></h3>
              <p style={small}>{g.means}</p>
              <ul style={{ margin: '6px 0 0', padding: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
                {g.items.map((f, i) => (
                  <li key={i} style={{ borderLeft: '3px solid var(--tp-color-line-strong)', paddingLeft: 10 }}>
                    {f.statement}
                    <div style={small}>Based on {f.evidence.map((r) => byRef.get(r)).filter((e): e is Evidence => !!e).map((e) => `${e.label}: ${fmt(e)}${e.ref.startsWith('context:') ? '' : ` (${basisOf(e).toLowerCase()})`}`).join(' · ') || 'no single indicator'}</div>
                  </li>))}
              </ul>
            </div>))}
          <p style={small}>{answered.limitations.join(' ')} Model: {res.ai.status === 'ok' ? (res.ai.provider === 'mock' ? 'Tropos test model (no AI service connected)' : `${res.ai.provider} · ${res.ai.model}`) : ''}{res.ai.status === 'ok' && res.ai.cached ? ' · repeated answer' : ''}.</p>
        </>
      ) : <Notice tone="info"><strong>No AI explanation.</strong> <span>{REASON[(res.ai as { reason: string }).reason] ?? 'AI is not available for this request.'}</span> The calculated indicators are below; they do not depend on AI.</Notice>}
      {res.cautions.length ? (
        <div><h3 style={h3}>Before you rely on these figures</h3>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4, overflowWrap: 'anywhere' }}>{res.cautions.map((c) => <li key={c.text}>{c.text}</li>)}</ul></div>) : null}
      {unknown.length ? <div><h3 style={h3}>What Tropos does not know</h3><p style={{ margin: 0 }}>{unknown.join(', ')}. There is no value for {unknown.length === 1 ? 'it' : 'them'} in this period, and no statement rests on {unknown.length === 1 ? 'it' : 'them'}.</p></div> : null}
      <div>
        <h3 style={h3}>Evidence: calculated indicators <Badge tone={basis.tone}>{basis.label}</Badge></h3>
        <p style={small}>{byRef.get('context:period')?.value ?? ''}. Latest reading: {res.latestReading ? `${fmtDate(res.latestReading, { time: true, timeZone: res.timezone })} (site time)` : '—'}. "—" means Tropos has no value: it is not zero.</p>
        <DataTable caption="Indicators given to the Copilot as evidence" rows={indicators(res.evidence)} rowKey={(e) => e.ref}
          columns={[{ id: 'l', header: 'Indicator', cell: (e) => e.label }, { id: 'b', header: 'Basis', cell: (e) => basisOf(e) }, { id: 'v', header: 'Value', numeric: true, cell: (e) => fmt(e) }]} />
      </div>
      <Notice tone="warn">{res.notice}</Notice>
    </div>
  );
}
