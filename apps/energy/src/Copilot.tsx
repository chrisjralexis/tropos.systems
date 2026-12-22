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
import { useState } from 'react';
import { COPILOT_QUESTIONS } from '@tropos/shared';
import { btn, card, h2, input, lbl, meta, note, pill, row } from './EnergyExtras';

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

const BASIS: Record<string, [string, string, string]> = {
  measured: ['#E6F4F0', '#0A6E55', 'MEASURED'], mixed: ['#FDF6E7', '#7A4E06', 'MIXED'], synthetic: ['#F0EDFB', '#5B3FB0', 'SYNTHETIC'], none: ['#F3F1EC', '#5F6270', 'NO DATA'],
};
const REASON: Record<string, string> = {
  ai_off: 'AI is switched off in this environment.', emergency_off: 'AI has been switched off by the platform administrator.',
  not_entitled: 'Your organisation does not have the Energy Copilot enabled.', budget_exhausted: 'This month\'s AI allowance has been used.',
  rate_limited: 'Too many requests in the last minute. Try again shortly.', no_indicators: 'This site has no calculated indicators for the period yet.',
  duplicate: 'This question was already sent.', no_price: 'AI is not fully configured yet.', data_class_refused: 'This data may not be sent to the configured AI provider.',
  free_text_refused: 'Typed questions are not sent to the external AI provider. Choose one of the suggested questions.', token_count_unavailable: 'The AI provider could not confirm the cost in advance, so nothing was sent.',
  provider_error: 'The AI service refused the request.', timeout: 'The AI request did not complete; whether it was processed is unknown and is being reconciled.', invalid_output: 'The AI answer did not meet Tropos\'s checks, so it is not shown.',
  access_revoked: 'Your access to this site changed while the question was being answered.', evidence_inconsistent: 'The calculated indicators contradict each other, so they were not sent for an explanation. Tell your administrator.',
};
const KIND: Record<Finding['kind'], [string, string, string]> = { observation: ['#E6F4F0', '#0A6E55', 'OBSERVATION'], hypothesis: ['#FDF6E7', '#7A4E06', 'HYPOTHESIS'], check: ['#EEF1FE', '#2B54D8', 'TO CHECK'] };
/** An estimate stays an estimate when its inputs were simulated, so both are said. */
const basisOf = (e: Evidence) => (e.value == null ? 'No data' : [e.estimate ? 'Estimated' : '', e.quality === 'estimated' && e.estimate ? '' : e.quality].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()));
const SUGGESTED = COPILOT_QUESTIONS; // shared with the server (C.9.1: only these may go to an external provider)
const fmt = (e: Evidence) => (e.value == null ? '—' : `${typeof e.value === 'number' ? e.value.toLocaleString('en-GB', { maximumFractionDigits: 2 }) : e.value}${e.unit && e.unit !== 'count' ? ` ${e.unit}` : ''}`);

export function CopilotCard({ client, siteId }: { client: Client; siteId: string }) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const ask = async (q: string) => {
    const text = q.trim();
    if (text.length < 3) { setErr('Type a question of at least three characters.'); return; }
    setBusy(true); setErr(null);
    try { setRes(await client.request<Result>('POST', `/v1/energy/sites/${siteId}/copilot`, { question: text })); }
    catch (e) { setErr((e as Error)?.message || 'Tropos Core could not be reached. Nothing was sent to an AI service.'); }
    finally { setBusy(false); }
  };
  const byRef = new Map((res?.evidence ?? []).map((e) => [e.ref, e]));
  const basis = BASIS[res?.dataBasis ?? ''] ?? BASIS.none!;
  return (
    <section style={card} aria-labelledby="copilot-h">
      <h2 id="copilot-h" style={h2}>Energy Copilot <span style={{ ...pill('#EEF1FE', '#2B54D8'), marginLeft: '6px', verticalAlign: 'middle' }}>ADVISORY</span></h2>
      <p style={note}>Ask about this site's last 30 days. The AI chooses which of Tropos's own statements answer your question; it cannot write figures or text itself. Possible causes are marked as hypotheses to check on site. The Copilot never changes equipment, settings or records.</p>
      <form onSubmit={(e) => { e.preventDefault(); void ask(question); }} style={{ display: 'grid', gap: '8px' }}>
        <label style={lbl}>Your question
          <input style={input} value={question} maxLength={500} onChange={(e) => setQuestion(e.target.value)} placeholder="For example: why is generation below expected?" />
        </label>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="submit" disabled={busy} style={{ ...btn, background: '#174C4F', color: '#F1F5F3', border: '1px solid #174C4F' }}>{busy ? 'Asking…' : 'Ask'}</button>
          {SUGGESTED.map((s) => <button key={s} type="button" disabled={busy} style={btn} onClick={() => { setQuestion(s); void ask(s); }}>{s}</button>)}
        </div>
      </form>
      <div aria-live="polite">
        {err ? <p role="alert" style={{ ...note, color: '#8E2B20', marginTop: '10px' }}>{err}</p> : null}
        {res ? (
          <div style={{ marginTop: '14px', display: 'grid', gap: '12px' }}>
            {res.ai.status === 'ok' && res.answer ? (
              <div>
                <div style={{ font: '600 13px Archivo,sans-serif', margin: '0 0 6px' }}>Answer</div>
                <p style={{ ...note, color: '#14151A', margin: '0 0 8px' }}>{res.answer.summary}</p>
                <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                  {res.answer.findings.map((f, i) => (
                    <li key={i} style={row}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ font: '400 13px/1.5 Archivo,sans-serif' }}>{f.statement}</div>
                        <div style={meta}>Based on: {f.evidence.map((r) => byRef.get(r)?.label ?? r).join(', ')}</div>
                      </div>
                      <span style={pill(KIND[f.kind][0], KIND[f.kind][1])}>{KIND[f.kind][2]}</span>
                    </li>
                  ))}
                </ul>
                {res.answer.limitations.length ? <div style={{ ...meta, marginTop: '6px' }}>{res.answer.limitations.join(' ')}</div> : null}
                <div style={{ ...meta, marginTop: '6px' }}>Model: {res.ai.provider === 'mock' ? 'Tropos test model (no AI service connected)' : `${res.ai.provider} · ${res.ai.model}`}{res.ai.cached ? ' · repeated answer' : ''}</div>
              </div>
            ) : (
              <p style={{ ...note, margin: 0 }}><strong>No AI explanation.</strong> {REASON[(res.ai as { reason: string }).reason] ?? 'AI is not available for this request.'} The calculated indicators are below.</p>
            )}
            {res.cautions.length ? (
              <div>
                <h3 style={{ font: '600 13px Archivo,sans-serif', margin: '0 0 4px' }}>Before you rely on these figures</h3>
                <ul style={{ ...note, color: '#14151A', margin: 0, paddingLeft: '18px', display: 'grid', gap: '4px', overflowWrap: 'anywhere' }}>{res.cautions.map((c) => <li key={c.kind}>{c.text}</li>)}</ul>
              </div>
            ) : null}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 4px' }}>
                <span style={{ font: '600 13px Archivo,sans-serif' }}>Evidence: calculated indicators</span>
                <span style={pill(basis[0], basis[1])}>{basis[2]}</span>
              </div>
              <div style={meta}>{byRef.get('context:period')?.value ?? ''}. Latest reading: {res.latestReading ? `${new Date(res.latestReading).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: res.timezone })} (site time)` : '—'}. Values with "—" have no data for the period; they are not zero.</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '6px', font: '400 12.5px Archivo,sans-serif' }}>
                <caption style={{ textAlign: 'left', position: 'absolute', left: '-9999px' }}>Indicators given to the Copilot as evidence</caption>
                <thead><tr><th scope="col" style={{ textAlign: 'left', padding: '4px 6px', color: '#5F6270', fontWeight: 500 }}>Indicator</th><th scope="col" style={{ textAlign: 'left', padding: '4px 6px', color: '#5F6270', fontWeight: 500 }}>Basis</th><th scope="col" style={{ textAlign: 'right', padding: '4px 6px', color: '#5F6270', fontWeight: 500 }}>Value</th></tr></thead>
                <tbody>{res.evidence.filter((e) => !e.ref.startsWith('context:')).map((e) => <tr key={e.ref} style={{ borderTop: '1px solid #F3F1EC' }}><td style={{ padding: '4px 6px' }}>{e.label}</td><td style={{ padding: '4px 6px', color: '#5F6270' }}>{basisOf(e)}</td><td style={{ padding: '4px 6px', textAlign: 'right', fontFamily: "'JetBrains Mono',monospace" }}>{fmt(e)}</td></tr>)}</tbody>
              </table>
            </div>
            <div style={{ ...meta, background: '#FDF6E7', border: '1px solid #F1DDB0', borderRadius: '10px', padding: '8px 10px', color: '#7A4E06' }}>{res.notice}</div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
