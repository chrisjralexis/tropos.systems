// C.9.4.4 / C.9.5: commissioning checklist and operational acceptance for a facility, as a professional workflow.
// Results come from the commissioning engineer; Tropos records them and enforces the rules (every item answered before
// submission, no failed or untested item at acceptance, a different person accepts, the database refuses any other
// route to a commissioning date). Evidence is chosen from the facility's own documents; a document awaiting its
// malware scan can sit in a draft but blocks submission (C.9.6 §15.3). Legacy attestations need a second person's
// confirmation and a recorded date is cleared only by a two-person correction (C.9.6 §15.1–15.2). Tropos does not
// decide pass criteria and does not claim IEC 62446-1 compliance.
import { useEffect, useMemo, useState } from 'react';
import { responseText } from './load';
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, Input, Notice, Skeleton, TextArea, type Tone } from '@tropos/ui-web';
import { todayHere } from '@tropos/shared';
import { reason } from './unanswered';

type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
export type Result = 'pass' | 'fail' | 'not_applicable' | 'not_tested';
export type Item = { key: string; label: string; result: Result; note: string | null; evidenceDocumentId: string | null };
type Rec = { id: string; status: 'draft' | 'submitted' | 'accepted' | 'rejected'; items: Item[]; summary: { pass: number; fail: number; notApplicable: number; notTested: number };
  preparedBy?: string; preparedAt: string | null; submittedAt: string | null; decidedAt: string | null; decisionNote: string | null; operationalAcceptanceDate: string | null };
type Legacy = { id: string; status: 'pending' | 'confirmed' | 'rejected'; inServiceOn: string; statement: string; evidenceLevel: 'records_on_file' | 'incomplete'; evidenceDocumentId: string | null;
  attestedBy: string; attestedAt: string | null; confirmedBy: string | null; confirmedAt: string | null; decisionNote: string | null; singlePersonPre0060?: boolean };
type Correction = { id: string; status: 'requested' | 'applied' | 'rejected'; fromCommissionedOn: string; fromBasis: string; reason: string; requestedBy: string; requestedAt: string | null; decidedBy: string | null; decidedAt: string | null; decisionNote: string | null };
export type Evidence = { filename: string | null; state: string; scanStatus: string; deleted: boolean; eligibleForSubmission: boolean };
type Data = { commissionedOn: string | null; targetCommissioningOn: string | null; commissioningBasis: 'commissioning_record' | 'legacy_attested' | 'legacy_unverified' | null; legacy: Legacy | null;
  corrections?: Correction[]; evidence?: Record<string, Evidence>; userId?: string;
  standardReference: string; canPrepare: boolean; canDecide?: boolean; template: { key: string; label: string }[]; data: Rec[] };
export type Doc = { id: string; filename: string | null; kind: string; state: string; scanStatus?: string };

const RESULTS: { id: Result; label: string; tone: Tone }[] = [
  { id: 'pass', label: 'Pass', tone: 'ok' }, { id: 'fail', label: 'Fail', tone: 'danger' }, { id: 'not_applicable', label: 'Not applicable', tone: 'neutral' }, { id: 'not_tested', label: 'Not tested', tone: 'warn' },
];
const GROUPS: { title: string; keys: string[] }[] = [
  { title: 'Documentation and handover', keys: ['documentation', 'labelling', 'handover'] },
  { title: 'Mechanical and safety', keys: ['visual_inspection', 'earthing_bonding', 'battery_safety'] },
  { title: 'DC tests', keys: ['polarity', 'string_voc', 'string_current', 'insulation_resistance'] },
  { title: 'AC, protection and monitoring', keys: ['inverter_function', 'monitoring'] },
];
const BASIS = { commissioning_record: 'accepted commissioning record', legacy_attested: 'legacy attestation (commissioned before Tropos)', legacy_unverified: 'date recorded before commissioning records (not verified)' } as const;
const STATUS: Record<Rec['status'], { tone: Tone; label: string }> = { draft: { tone: 'info', label: 'Draft' }, submitted: { tone: 'pending', label: 'Awaiting acceptance' }, accepted: { tone: 'ok', label: 'Accepted' }, rejected: { tone: 'danger', label: 'Rejected' } };
export const when = (s: string | null) => (s ? new Date(s.length === 10 ? `${s}T12:00:00Z` : s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: s.length === 10 ? 'UTC' : 'America/Grenada' }) : '—');

/** Whether a file can be final evidence, in words. The answer is Tropos Core's (state and malware scan), not the document list's. */
export function EvidenceBadge({ id, e }: { id: string | null; e: Omit<Evidence, 'eligibleForSubmission'> | undefined }) {
  if (!id || !e) return null;
  if (e.deleted) return <Badge tone="danger">Evidence deleted</Badge>;
  if (e.state === 'rejected' || e.scanStatus === 'infected') return <Badge tone="danger">Rejected by scan</Badge>;
  if (e.state !== 'stored' || !['clean', 'not_scanned'].includes(e.scanStatus)) return <Badge tone="pending">Awaiting scan</Badge>;
  return <Badge tone="ok">{e.scanStatus === 'clean' ? 'Scanned clean' : 'Stored'}</Badge>;
}

/** The twelve items in four groups: to fill in, or to read. For a facility, and for equipment that replaced other equipment (B39). */
/** C.10.9: an empty list of evidence would say that the facility has no documents. */
export const DocumentsMissing = ({ retry }: { retry: () => unknown }) => (
  <Notice tone="warn" title="The documents of this facility could not be loaded.">Evidence cannot be chosen now. What is recorded already stays as it is. <Button size="sm" onClick={() => void retry()}>Try again</Button></Notice>
);
export function ChecklistFields({ items, edited, editable, docs, docsMissing, set, evidence }: { items: Item[]; edited: Record<string, unknown>; editable: boolean; docs: Doc[]; /** They could not be loaded: a document without a name is not one that is gone. */ docsMissing?: boolean; set: (key: string, patch: Partial<Item>) => void; evidence: (id: string | null) => Omit<Evidence, 'eligibleForSubmission'> | undefined }) {
  const docLabel = (id: string | null) => { const x = docs.find((y) => y.id === id); return x ? (x.filename ?? x.kind) : id ? (docsMissing ? 'document (its name could not be loaded)' : 'document no longer listed') : null; };
  const evBadge = (id: string | null) => <EvidenceBadge id={id} e={evidence(id)} />;
  return (
    <>
        {GROUPS.map((g) => {
          const gi = items.filter((i) => g.keys.includes(i.key));
          return (
            <fieldset key={g.title} style={{ border: '1px solid var(--tp-color-line)', borderRadius: 12, padding: '12px 14px', margin: 0, minWidth: 0 }}>
              <legend style={{ padding: '0 6px', fontWeight: 600 }}>{g.title} <span className="tp-mono" style={{ fontSize: 11, color: 'var(--tp-color-text-muted)' }}>{gi.filter((i) => i.result !== 'not_tested').length}/{gi.length}</span></legend>
              {gi.map((i) => (
                <div key={i.key} style={{ padding: '10px 0', borderTop: '1px solid var(--tp-stone100)', display: 'grid', gap: 8 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <span style={{ fontWeight: 500, flex: '1 1 260px' }}>{i.label}{edited[i.key] ? <span className="tp-mono" style={{ fontSize: 11, color: 'var(--tp-color-warning-text)', marginLeft: 6 }}>edited</span> : null}</span>
                    {editable ? (
                      <span className="tp-segmented" role="radiogroup" aria-label={`Result: ${i.label}`}>
                        {RESULTS.map((r) => <button key={r.id} type="button" role="radio" aria-checked={i.result === r.id} className="tp-chip" onClick={() => set(i.key, { result: r.id })}>{r.label}</button>)}
                      </span>) : <Badge tone={RESULTS.find((r) => r.id === i.result)!.tone}>{RESULTS.find((r) => r.id === i.result)!.label}</Badge>}
                  </div>
                  {editable && (i.result !== 'not_tested' || i.note || i.evidenceDocumentId) ? (
                    <div className="tp-form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))' }}>
                      <Field label="Note" hint={i.result === 'fail' ? 'Describe the finding and the corrective action needed.' : 'Optional: measured values, conditions, instrument.'} error={i.result === 'fail' && !i.note?.trim() ? 'A failed check should say what was found.' : null}>
                        {(f) => <Input id={f.id} aria-describedby={f.describedBy} value={i.note ?? ''} maxLength={1000} onChange={(e) => set(i.key, { note: e.target.value || null })} />}
                      </Field>
                      <Field label="Evidence" hint="A document of this facility. A file awaiting its malware scan can be attached to the draft; submission waits until the scan passes.">
                        {(f) => <select id={f.id} className="tp-input" value={i.evidenceDocumentId ?? ''} onChange={(e) => set(i.key, { evidenceDocumentId: e.target.value || null })}>
                          <option value="">No evidence attached</option>
                          {docs.map((x) => <option key={x.id} value={x.id} disabled={x.state === 'rejected' || x.state === 'registered'}>{x.filename ?? x.kind}{x.state === 'quarantined' ? ' (awaiting scan: can be saved, not submitted)' : x.state === 'rejected' ? ' (rejected by scan)' : x.state !== 'stored' ? ' (no stored file)' : ''}</option>)}
                        </select>}
                      </Field>
                    </div>
                  ): !editable && (i.note || i.evidenceDocumentId) ? <div style={{ fontSize: 13, color: 'var(--tp-color-text-secondary)' }}>{i.note}{i.evidenceDocumentId ? <> · Evidence: {docLabel(i.evidenceDocumentId)} {evBadge(i.evidenceDocumentId)}</> : null}</div> : null}
                </div>
              ))}
            </fieldset>
          );
        })}
    </>
  );
}

export function CommissioningCard({ siteId, fetcher, canDecide, toast, onChanged }: { siteId: string; fetcher: Fetcher; canDecide: boolean; /** The rest of the page shows the same facts: the state of the facility, its setup list, what stands in the way of closing. */ onChanged?: () => void; toast: (m: string, t?: 'warn') => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]), [docsMissing, setDocsMissing] = useState(false);
  const [err, setErr] = useState('');
  const [edits, setEdits] = useState<Record<string, Partial<Item>>>({});
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState({ date: '', note: '' });
  const [confirmAccept, setConfirmAccept] = useState(false);
  const [legacy, setLegacy] = useState({ open: false, date: '', statement: '', doc: '' });
  const [legacyNote, setLegacyNote] = useState(''), [checklist, setChecklist] = useState(false);
  const [correction, setCorrection] = useState({ open: false, reason: '', note: '' });
  const loadDocs = () => fetcher(`/v1/documents?ownerType=energy_site&ownerId=${encodeURIComponent(siteId)}`).then(async (r) => { setDocsMissing(!r.ok); if (r.ok) setDocs(((await r.json()) as { data: Doc[] }).data); }).catch(() => setDocsMissing(true));
  const load = () => Promise.all([
    fetcher(`/v1/energy/sites/${siteId}/commissioning`).then(async (r) => { if (r.ok) { setD(await r.json() as Data); setEdits({}); } else setErr(await responseText(r)); }),
    loadDocs(),
  ]).catch(() => setErr('Tropos Core could not be reached. Check the connection, then try again.'));
  useEffect(() => { setD(null); setErr(''); void load(); }, [siteId]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = Object.keys(edits).length;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty]);

  const open = d?.data.find((r) => r.status === 'draft' || r.status === 'submitted');
  const base: Item[] = useMemo(() => (open?.items ?? d?.template.map((t) => ({ key: t.key, label: t.label, result: 'not_tested' as Result, note: null, evidenceDocumentId: null })) ?? []), [open, d]);
  if (err) return <Card title="Commissioning and acceptance"><ErrorState detail={err} onRetry={() => { setErr(''); void load(); }} /></Card>;
  if (!d) return <Card title="Commissioning and acceptance"><Skeleton height={20} width="40%" /><div style={{ height: 8 }} /><Skeleton /></Card>;

  const items = base.map((i) => ({ ...i, ...edits[i.key] }) as Item);
  // In service by an attestation: there is nothing to commission. The checklist can still be opened, for example after a rebuild (C.11B).
  const settled = d.legacy?.status === 'confirmed' && !open && !!d.commissionedOn;
  const editable = d.canPrepare && (!open || open.status === 'draft');
  const count = (r: Result) => items.filter((i) => i.result === r).length;
  const answered = items.length - count('not_tested');
  const failWithoutNote = items.filter((i) => i.result === 'fail' && !i.note?.trim());
  const docLabel = (id: string | null) => { const x = docs.find((y) => y.id === id); return x ? (x.filename ?? x.kind) : id ? (docsMissing ? 'document (its name could not be loaded)' : 'document no longer listed') : null; };
  const set = (key: string, patch: Partial<Item>) => setEdits((e) => {
    const next = { ...e[key], ...patch }; const orig = base.find((b) => b.key === key)!;
    const same = (Object.keys(next) as (keyof Item)[]).every((k) => (next[k] ?? null) === (orig[k] ?? null));
    const copy = { ...e }; if (same) delete copy[key]; else copy[key] = next; return copy;
  });
  const post = async (path: string, body: unknown, ok: string) => {
    setBusy(true);
    try {
      const r = await fetcher(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (r.ok) { const j = await r.json().catch(() => ({})) as { note?: string }; toast(j.note ?? ok); await load(); onChanged?.(); return true; }
      toast(((await r.json().catch(() => null)) as any)?.error?.message ?? `Not saved (${r.status}).`, 'warn'); return false;
    } catch (e) { toast(reason(e), 'warn'); return false; } finally { setBusy(false); }
  };
  const saveDraft = () => post(`/v1/energy/sites/${siteId}/commissioning`, { items: Object.keys(edits).map((key) => { const i = items.find((x) => x.key === key)!;
    return { key, result: i.result, ...(i.note?.trim() ? { note: i.note.trim() } : {}), ...(i.evidenceDocumentId ? { evidenceDocumentId: i.evidenceDocumentId } : {}) }; }) }, 'Checklist saved as a draft.');
  // C.9.6 §15.3: evidence status comes from the API (state and malware scan), not from the client's document list.
  const ev = (id: string | null) => (id ? d.evidence?.[id] : undefined);
  const notReady = items.filter((i) => i.evidenceDocumentId && ev(i.evidenceDocumentId) && !ev(i.evidenceDocumentId)!.eligibleForSubmission);
  const submitBlock = dirty ? 'Save your changes before submitting.' : count('not_tested') ? `${count('not_tested')} item(s) still need a result (pass, fail or not applicable).`
    : notReady.length ? `${notReady.length} evidence file(s) are not ready (awaiting the malware scan, deleted or rejected).` : null;
  const evBadge = (id: string | null) => <EvidenceBadge id={id} e={ev(id)} />;
  const me = d.userId;
  const pendingLegacy = d.legacy?.status === 'pending' ? d.legacy : null;
  const openCorrection = d.corrections?.find((k) => k.status === 'requested');

  const lifecycle = d.commissionedOn
    ? <><Badge tone="ok" dot>Operating</Badge> <span>since {when(d.commissionedOn)} · {BASIS[d.commissioningBasis ?? 'legacy_unverified']}</span></>
    : <><Badge tone="info" dot>Planned</Badge> <span>{d.targetCommissioningOn ? `target ${when(d.targetCommissioningOn)} (a plan, not a commissioning date)` : 'no target date recorded'}</span></>;

  return (
    <div className="tp-root tp-stack">
      <Card title="Commissioning and acceptance" subtitle={d.standardReference}
        actions={open ? <Badge tone={STATUS[open.status].tone}>{STATUS[open.status].label}</Badge> : null}>
        <div className="tp-stack">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: 13 }}>{lifecycle}</div>
          {d.legacy?.status === 'confirmed' ? <Notice tone="info" title="Legacy attestation (confirmed).">In service since {when(d.legacy.inServiceOn)}. Attested {when(d.legacy.attestedAt)}{d.legacy.confirmedAt ? `, confirmed by a second person ${when(d.legacy.confirmedAt)}` : ' (single-person attestation recorded before C.9.6)'}. Evidence: {d.legacy.evidenceLevel === 'records_on_file' ? 'records on file' : 'statement only (incomplete evidence)'}. “{d.legacy.statement}” No commissioning checklist exists in Tropos for this facility.</Notice> : null}
          {pendingLegacy ? (
            <Card title="Legacy attestation awaiting confirmation" subtitle={`In service since ${when(pendingLegacy.inServiceOn)} · attested ${when(pendingLegacy.attestedAt)} · ${pendingLegacy.evidenceLevel === 'records_on_file' ? 'records on file' : 'statement only'}`}>
              <div className="tp-stack">
                <p style={{ margin: 0, fontSize: 13 }}>“{pendingLegacy.statement}”{pendingLegacy.evidenceDocumentId ? <> · Evidence: {docLabel(pendingLegacy.evidenceDocumentId)} {evBadge(pendingLegacy.evidenceDocumentId)}</> : null}</p>
                {canDecide && pendingLegacy.attestedBy !== me ? (<>
                  <Field label="Note" hint="Required to reject.">{(f) => <TextArea id={f.id} value={legacyNote} onChange={(e) => setLegacyNote(e.target.value)} />}</Field>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Button variant="primary" loading={busy} onClick={() => void post(`/v1/energy/legacy-commissioning/${pendingLegacy.id}/decision`, { decision: 'confirmed', ...(legacyNote.trim() ? { note: legacyNote.trim() } : {}) }, 'Confirmed.')}>Confirm attestation</Button>
                    <Button variant="danger" disabled={legacyNote.trim().length < 5 || busy} onClick={() => void post(`/v1/energy/legacy-commissioning/${pendingLegacy.id}/decision`, { decision: 'rejected', note: legacyNote.trim() }, 'Rejected.')}>Reject with this note</Button>
                  </div></>)
                  : <Notice tone="info">A second person (the owner's representative, energy manager or organisation administrator) confirms this attestation. No date is set until then.</Notice>}
              </div>
            </Card>) : null}
          {canDecide && !d.commissionedOn && !open && !pendingLegacy && !d.targetCommissioningOn && !d.data.some((r) => r.status === 'accepted') ? (legacy.open ? (
            <form className="tp-stack" onSubmit={(e) => { e.preventDefault(); void post(`/v1/energy/sites/${siteId}/legacy-commissioning`, { inServiceOn: legacy.date, statement: legacy.statement, ...(legacy.doc ? { evidenceDocumentId: legacy.doc } : {}) }, 'Attestation recorded; awaiting confirmation.'); }}>
              <Notice tone="warn" title="Only for a facility commissioned before it was registered in Tropos.">The in-service date must precede the facility's registration. Record what you hold (installer certificate, utility interconnection letter). A second person confirms it before any date is set; no commissioning checklist is created, and the date is never moved afterwards.</Notice>
              <div className="tp-form-grid">
                <Field label="In-service date" required>{(f) => <Input id={f.id} type="date" required value={legacy.date} max={todayHere()} onChange={(e) => setLegacy({ ...legacy, date: e.target.value })} />}</Field>
                <Field label="Evidence (optional)" hint="Attaching a scanned document records the evidence as 'records on file'.">{(f) => <select id={f.id} className="tp-input" value={legacy.doc} onChange={(e) => setLegacy({ ...legacy, doc: e.target.value })}>
                  <option value="">Statement only</option>
                  {docs.filter((x) => x.state === 'stored').map((x) => <option key={x.id} value={x.id}>{x.filename ?? x.kind}</option>)}
                </select>}</Field>
                <Field label="Statement" hint="At least 20 characters: what evidence exists and where it is held." required>{(f) => <TextArea id={f.id} required minLength={20} value={legacy.statement} onChange={(e) => setLegacy({ ...legacy, statement: e.target.value })} />}</Field>
              </div>
              <div style={{ display: 'flex', gap: 8 }}><Button type="submit" variant="primary" disabled={!legacy.date || legacy.statement.trim().length < 20} loading={busy}>Record attestation</Button><Button onClick={() => setLegacy({ open: false, date: '', statement: '', doc: '' })}>Cancel</Button></div>
            </form>) : <Notice tone="info" title="Has this facility been in service since before Tropos?"><p>Then the checklist below is not needed. One person says since when, a second person confirms it.</p><Button onClick={() => setLegacy({ ...legacy, open: true })}>Say since when</Button></Notice>) : null}
          {settled && !checklist ? (d.canPrepare ? <div><Button variant="ghost" onClick={() => setChecklist(true)}>Open the commissioning checklist</Button></div> : null) : open || d.canPrepare ? (<>
            <div>
              <div className="tp-steps" role="img" aria-label={`${answered} of ${items.length} items answered: ${count('pass')} pass, ${count('fail')} fail, ${count('not_applicable')} not applicable, ${count('not_tested')} not tested`}>
                {items.map((i) => <span key={i.key} data-state={i.result === 'pass' ? 'done' : i.result === 'fail' ? 'fail' : i.result === 'not_applicable' ? 'na' : undefined} />)}
              </div>
              <p style={{ margin: '8px 0 0', fontSize: 13 }}><strong>{answered} of {items.length}</strong> answered · {count('pass')} pass · {count('fail')} fail · {count('not_applicable')} not applicable · {count('not_tested')} not tested
                {dirty ? <> · <Badge tone="warn">{dirty} unsaved change{dirty === 1 ? '' : 's'}</Badge></> : null}</p>
            </div>
            {!open && editable ? <Notice tone="info">No open record. The commissioning engineer enters the results; a different person (the owner's representative, energy manager or organisation administrator) accepts them.</Notice> : null}
            {open?.status === 'submitted' && !canDecide ? <Notice tone="info" title="Submitted.">The record is frozen while it awaits acceptance. If it is rejected, a new record starts from the corrective actions.</Notice> : null}

            {docsMissing ? <DocumentsMissing retry={loadDocs} /> : null}
            <ChecklistFields items={items} edited={edits} editable={editable} docs={docs} docsMissing={docsMissing} set={set} evidence={ev} />

            {editable ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <Button onClick={() => void saveDraft()} disabled={!dirty} loading={busy}>Save draft</Button>
                <Button onClick={() => setEdits({})} disabled={!dirty || busy} variant="ghost">Discard changes</Button>
                {open ? <Button variant="primary" disabled={!!submitBlock || busy} onClick={() => void post(`/v1/energy/commissioning/${open.id}/submit`, {}, 'Submitted for acceptance by the owner or energy manager.')}>Submit for acceptance</Button> : null}
                {submitBlock && open ? <span style={{ fontSize: 12, color: 'var(--tp-color-text-muted)' }}>{submitBlock}</span> : null}
                {failWithoutNote.length ? <span style={{ fontSize: 12, color: 'var(--tp-color-warning-text)' }}>{failWithoutNote.length} failed item(s) without a note.</span> : null}
              </div>) : null}

            {open?.status === 'submitted' && canDecide ? (
              <Card title="Review and decision" subtitle="You are deciding on another person's record. Check every result, the not-applicable items and the evidence.">
                <div className="tp-stack">
                  {count('fail') ? <Notice tone="danger" title={`${count('fail')} failed check(s).`}>A record with a failed check cannot be accepted. Reject it with the corrective action needed; the preparer starts a new record.</Notice> : null}
                  {count('not_applicable') ? <Notice tone="warn" title={`${count('not_applicable')} item(s) marked not applicable.`}>Confirm each is genuinely not applicable to this facility: {items.filter((i) => i.result === 'not_applicable').map((i) => i.label).join('; ')}.</Notice> : null}
                  <p style={{ margin: 0, fontSize: 13 }}>Evidence attached to {items.filter((i) => i.evidenceDocumentId).length} of {items.length} items. Tropos does not set pass criteria; the commissioning engineer's results are recorded as entered.</p>
                  <div className="tp-form-grid">
                    <Field label="Operational acceptance date" hint="Not in the future. Sets the commissioning date only if none is recorded.">{(f) => <Input id={f.id} type="date" value={decision.date} max={todayHere()} onChange={(e) => setDecision({ ...decision, date: e.target.value })} />}</Field>
                    <Field label="Note" hint="Required to reject: the corrective action needed.">{(f) => <TextArea id={f.id} value={decision.note} onChange={(e) => setDecision({ ...decision, note: e.target.value })} />}</Field>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Button variant="primary" disabled={!decision.date || count('fail') > 0 || busy} onClick={() => setConfirmAccept(true)}>Accept…</Button>
                    <Button variant="danger" disabled={decision.note.trim().length < 5 || busy} onClick={() => void post(`/v1/energy/commissioning/${open.id}/decision`, { decision: 'rejected', note: decision.note }, 'Rejected.')}>Reject with this note</Button>
                  </div>
                </div>
              </Card>) : null}
          </>) : <EmptyState title="No commissioning record yet">Records are prepared by the commissioning engineer or an energy manager of this facility.</EmptyState>}


          {/* C.9.6 §15.1: a recorded date is cleared only by a two-person correction; it is never edited or moved. */}
          {openCorrection ? (
            <Notice tone="warn" title={`Correction requested ${when(openCorrection.requestedAt)}: clear the commissioning date ${when(openCorrection.fromCommissionedOn)}.`}>
              “{openCorrection.reason}”
              {canDecide && openCorrection.requestedBy !== me ? (
                <div className="tp-stack" style={{ marginTop: 8 }}>
                  <Field label="Decision note" required>{(f) => <TextArea id={f.id} value={correction.note} onChange={(e) => setCorrection({ ...correction, note: e.target.value })} />}</Field>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Button variant="danger" disabled={correction.note.trim().length < 5 || busy} onClick={() => void post(`/v1/energy/commissioning-corrections/${openCorrection.id}/decision`, { decision: 'applied', note: correction.note.trim() }, 'Correction applied.')}>Apply correction</Button>
                    <Button disabled={correction.note.trim().length < 5 || busy} onClick={() => void post(`/v1/energy/commissioning-corrections/${openCorrection.id}/decision`, { decision: 'rejected', note: correction.note.trim() }, 'Correction rejected.')}>Reject</Button>
                  </div>
                </div>) : <div style={{ marginTop: 6 }}>A second person (owner's representative, energy manager or organisation administrator) decides it.</div>}
            </Notice>) : null}
          {canDecide && d.commissionedOn && !openCorrection ? (correction.open ? (
            <form className="tp-stack" onSubmit={(e) => { e.preventDefault(); void post(`/v1/energy/sites/${siteId}/commissioning-corrections`, { reason: correction.reason.trim() }, 'Correction requested.').then((ok) => ok && setCorrection({ open: false, reason: '', note: '' })); }}>
              <Notice tone="warn" title="Request a correction of the commissioning date.">A correction clears the recorded date after a second person approves it. The facility then returns to planned and is re-commissioned through a record or attestation. Accepted records and the correction itself are kept.</Notice>
              <Field label="Reason" required hint="At least 20 characters.">{(f) => <TextArea id={f.id} required minLength={20} value={correction.reason} onChange={(e) => setCorrection({ ...correction, reason: e.target.value })} />}</Field>
              <div style={{ display: 'flex', gap: 8 }}><Button type="submit" variant="primary" disabled={correction.reason.trim().length < 20} loading={busy}>Request correction</Button><Button onClick={() => setCorrection({ open: false, reason: '', note: '' })}>Cancel</Button></div>
            </form>) : <div><Button variant="ghost" style={{ whiteSpace: 'normal', height: 'auto', minHeight: 44, textAlign: 'left' }} onClick={() => setCorrection({ ...correction, open: true })}>Date recorded in error? Request a correction</Button></div>) : null}
        </div>
      </Card>

      {d.data.length ? (
        <DataTable rows={d.data} rowKey={(r) => r.id} caption="Commissioning history (records are kept, never deleted)"
          columns={[
            { id: 'status', header: 'Status', cell: (r) => <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge> },
            { id: 'prepared', header: 'Prepared', cell: (r) => when(r.preparedAt), sort: (r) => r.preparedAt },
            { id: 'submitted', header: 'Submitted', cell: (r) => when(r.submittedAt) },
            { id: 'decided', header: 'Decided', cell: (r) => when(r.decidedAt) },
            { id: 'results', header: 'Results', cell: (r) => `${r.summary.pass} pass · ${r.summary.fail} fail · ${r.summary.notApplicable} N/A · ${r.summary.notTested} not tested` },
            { id: 'note', header: 'Decision note', cell: (r) => r.decisionNote ?? (r.operationalAcceptanceDate ? `Operational acceptance ${when(r.operationalAcceptanceDate)}` : '—') },
          ]} />) : null}

      {open ? <ConfirmDialog open={confirmAccept} danger={false} busy={busy} title="Accept this commissioning record?"
        consequence={`The facility becomes operating from ${when(decision.date)}${d.commissionedOn ? ' (it already has a commissioning date, which is not changed)' : ''}. The decision is recorded with your name and the record can no longer be edited; a date recorded in error is cleared only by a two-person correction.`}
        confirmLabel="Accept record" onCancel={() => setConfirmAccept(false)}
        onConfirm={() => { void post(`/v1/energy/commissioning/${open.id}/decision`, { decision: 'accepted', operationalAcceptanceDate: decision.date, ...(decision.note ? { note: decision.note } : {}) }, 'Accepted.').then(() => setConfirmAccept(false)); }} /> : null}
    </div>
  );
}
