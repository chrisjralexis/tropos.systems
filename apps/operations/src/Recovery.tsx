// A system that was restored from a backup, waiting for a platform administrator (docs/58 §3). Nothing is shown in a system that is not in recovery mode.
// What has to be answered for, and whether the answers are enough, is decided by Core (services/core-api/src/modules/recovery.ts); this page only asks.
import { useState } from 'react';
import { btn, card, dark, errText, h, input, lbl, mono, sub, t16, useLoad, type ConsoleProps } from './PlatformConsole';

type View = {
  mode: 'normal' | 'recovery'; restoration: { id: string; restoredAt: string; backup: string | null; backupTakenAt: string | null } | null;
  items: { key: string; title: string; ask: string; inCopy: string }[]; administrators: { id: string; email: string }[]; waitingWork: { kind: string; count: number }[]; notRecovered: string | null;
};
const OUTCOMES = [['', 'Choose…'], ['reconciled', 'Found and put right'], ['none_found', 'The old database shows nothing'], ['confirmed_by_person', 'Confirmed by a person'], ['not_established', 'Cannot be established']] as const;
const KINDS = [['service_delegation', 'Access of a service company'], ['vehicle_consent', 'Consent for a vehicle'], ['reporting_consent', 'Consent for reporting'], ['edge_gateway', 'Gateway']] as const;

export function RecoveryPanel({ client, toast }: ConsoleProps) {
  const [view, reload] = useLoad<View>(client, '/v1/platform/recovery');
  const [answers, setAnswers] = useState<Record<string, { outcome: string; note: string }>>({});
  const [old, setOld] = useState(''), [list, setList] = useState(''), [understood, setUnderstood] = useState(false), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [end, setEnd] = useState({ kind: KINDS[0][0] as string, id: '', reason: '' });
  if (view?.mode !== 'recovery' || !view.restoration) return null;
  const r = view.restoration, of = (k: string) => answers[k] ?? { outcome: '', note: '' }, set = (k: string, x: Partial<{ outcome: string; note: string }>) => setAnswers((a) => ({ ...a, [k]: { ...of(k), ...x } }));
  const complete = view.items.every((i) => of(i.key).outcome) && old !== '' && understood;
  const act = async (path: string, body: unknown, done: string) => {
    setBusy(true); setWrong(null);
    try { await client.request('POST', `/v1/platform/recovery/${path}`, body); toast(done); reload(); return true; } catch (e) { setWrong(errText(e)); return false; } finally { setBusy(false); }
  };
  const accept = () => act('accept', { recoveryId: r.id, oldDatabase: old, ...(old === 'read' ? { listSha256: list.trim().toLowerCase() || undefined } : {}), understood: true,
    items: Object.fromEntries(view.items.map((i) => { const { outcome, note } = of(i.key); return [i.key, { outcome, ...(note.trim() ? { note: note.trim() } : {}) }]; })) }, 'Accepted. Tropos is open to everybody again.');
  const endAgain = async () => { if (await act('end-again', { ...end, id: end.id.trim(), reason: end.reason.trim() }, 'Ended once more, and written into the audit log.')) setEnd((e) => ({ ...e, id: '' })); };
  return (
    <section aria-labelledby="recovery-h" data-testid="recovery" style={{ ...card, borderColor: 'var(--tp-color-warning-text)' }}>
      <h2 id="recovery-h" style={{ ...h, margin: 0 }}>Restored from a backup: not open yet</h2>
      <p style={{ ...sub, margin: '4px 0 0' }}>Only platform administrators are let in, and no background work runs. Whatever was withdrawn after the backup is in force again here. Look at each point, put it right, and then open Tropos.</p>
      <p style={{ ...mono, margin: '8px 0 0', overflowWrap: 'anywhere' }}>Backup {r.backup ?? '—'} of {r.backupTakenAt ? `${t16(r.backupTakenAt)} UTC` : '— (not known)'} · restored {t16(r.restoredAt)} UTC</p>
      <p style={{ ...sub, margin: '8px 0 0' }}>Platform administrators in this copy: {view.administrators.map((a) => a.email).join(', ') || '—'}. Somebody who should not be there is suspended below, first of all.</p>
      <p style={{ ...sub, margin: '4px 0 0' }}>Work that starts by itself when it opens: {view.waitingWork.map((w) => `${w.kind} × ${w.count}`).join(', ') || 'none'}.</p>

      <fieldset style={{ border: 0, padding: 0, margin: '16px 0 0', display: 'grid', gap: '8px' }}>
        <legend style={{ ...h, fontSize: '13.5px', padding: 0 }}>End something once more</legend>
        <span style={sub}>For what a customer ended after the backup, with the id from the list. It only takes away. Accounts are suspended in the table below.</span>
        <div style={{ display: 'grid', gap: '8px', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,190px),1fr))', alignItems: 'end' }}>
          <label style={lbl}>What<select style={input} value={end.kind} onChange={(e) => setEnd({ ...end, kind: e.target.value })}>{KINDS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label style={lbl}>Id<input style={input} value={end.id} maxLength={80} onChange={(e) => setEnd({ ...end, id: e.target.value })} /></label>
          <label style={lbl}>Reason (10 characters or more)<input style={input} value={end.reason} maxLength={300} onChange={(e) => setEnd({ ...end, reason: e.target.value })} /></label>
          <button type="button" style={btn} disabled={busy || !end.id.trim() || end.reason.trim().length < 10} onClick={() => void endAgain()}>End it</button>
        </div>
      </fieldset>

      <fieldset style={{ border: 0, padding: 0, margin: '16px 0 0', display: 'grid', gap: '8px' }}>
        <legend style={{ ...h, fontSize: '13.5px', padding: 0 }}>Could the old database be read?</legend>
        <label style={{ font: '400 13px/1.5 Archivo,sans-serif' }}><input type="radio" name="old" checked={old === 'read'} onChange={() => setOld('read')} /> Yes, the list of what is missing was made from it (scripts/db-since.sh)</label>
        <label style={{ font: '400 13px/1.5 Archivo,sans-serif' }}><input type="radio" name="old" checked={old === 'unavailable'} onChange={() => setOld('unavailable')} /> No. Then nobody can see what is missing: each point needs a person who confirms it, or it cannot be established</label>
        {old === 'read' ? <label style={lbl}>Reference of the list (its last lines)<input style={{ ...input, width: '100%' }} value={list} maxLength={64} spellCheck={false} onChange={(e) => setList(e.target.value)} /></label> : null}
      </fieldset>

      <ol style={{ listStyle: 'none', margin: '16px 0 0', padding: 0, display: 'grid', gap: '12px' }}>
        {view.items.map((i) => (
          <li key={i.key} style={{ borderTop: '1px solid var(--tp-color-line)', paddingTop: '12px', display: 'grid', gap: '6px' }}>
            <b style={{ font: '600 13.5px Archivo,sans-serif' }}>{i.title}</b>
            <span style={{ ...sub, margin: 0 }}>{i.ask}</span><span style={mono}>{i.inCopy}</span>
            <div style={{ display: 'grid', gap: '8px', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))' }}>
              <label style={lbl}>Answer<select aria-label={`${i.title}: answer`} style={input} value={of(i.key).outcome} onChange={(e) => set(i.key, { outcome: e.target.value })}>
                {OUTCOMES.map(([k, t]) => <option key={k} value={k} disabled={k === 'none_found' && old === 'unavailable'}>{t}</option>)}</select></label>
              <label style={lbl}>What was done, or who confirmed it (ids, no names)<input aria-label={`${i.title}: note`} style={input} value={of(i.key).note} maxLength={500} onChange={(e) => set(i.key, { note: e.target.value })} /></label>
            </div>
          </li>))}
      </ol>
      <label style={{ display: 'block', marginTop: '16px', font: '400 13px/1.5 Archivo,sans-serif' }}><input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} /> I understand: {view.notRecovered}</label>
      {wrong ? <p role="alert" style={{ ...sub, margin: '10px 0 0', color: 'var(--tp-color-danger-text)' }}>{wrong}</p> : null}
      <button type="button" style={{ ...dark, marginTop: '12px', opacity: complete && !busy ? 1 : 0.55 }} disabled={!complete || busy} onClick={() => void accept()}>Accept, and open Tropos to everybody</button>
      {complete ? null : <span style={{ ...sub, display: 'block' }}>Possible when every point has an answer.</span>}
    </section>
  );
}
