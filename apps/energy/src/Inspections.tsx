// Tropos Energy — REAP technical services: structured inspections, findings, follow-up work orders,
// closure evidence, risk acceptance and warranty claims. Same card/pill/type system as the design.
import { useState } from 'react';
import { oncePerForm } from '@tropos/api-client';
import { Button, chooseAgain, Dialog, Field, Input, useAsk } from '@tropos/ui-web';
import { btn, card, dark, DataState, h2, input, lbl, meta, note, pill, row, useJson } from './EnergyExtras';
import { todayHere } from '@tropos/shared';

type Client = { request: <T = any>(m: 'GET' | 'POST', p: string, b?: unknown) => Promise<T> };
type Act = (key: string, fn: () => Promise<unknown>, ok: string) => Promise<boolean>;
type Device = { id: string; label: string };

const KINDS = [['thermal_drone', 'Thermal drone (IEC TS 62446-3)'], ['electrical', 'Electrical'], ['power_quality', 'Power quality'], ['commissioning', 'Commissioning (IEC 62446-1)'], ['performance_diagnostic', 'Performance diagnostic'], ['preventive', 'Preventive'], ['warranty_assessment', 'Warranty assessment']] as const;
const DEFECTS = ['hotspot', 'bypass_diode', 'cell_crack', 'soiling', 'shading', 'string_offline', 'connector_overheating', 'inverter_fault', 'cabling', 'earthing', 'protection', 'labelling', 'vegetation', 'structural', 'pq_voltage', 'pq_harmonics', 'pq_flicker', 'documentation', 'other'];
const SEV: Record<string, [string, string]> = { critical: ['#FDF1EF', '#8E2B20'], major: ['#FDF6E7', '#7A4E06'], minor: ['#EEF1FE', '#2B54D8'], observation: ['#F3F1EC', '#54576A'] };
const STATE: Record<string, [string, string]> = { open: ['#FDF6E7', '#7A4E06'], work_ordered: ['#EEF1FE', '#2B54D8'], resolved: ['#E6F4F0', '#0A6E55'], risk_accepted: ['#F3F1EC', '#54576A'], draft: ['#F3F1EC', '#54576A'], submitted: ['#EEF1FE', '#2B54D8'], closed: ['#E6F4F0', '#0A6E55'] };
const P = ({ k, m }: { k: string; m: Record<string, [string, string]> }) => { const [bg, fg] = m[k] ?? ['#F3F1EC', '#54576A']; return <span style={pill(bg, fg)}>{k.replace(/_/g, ' ').toUpperCase()}</span>; };
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,160px),1fr))', gap: '10px', alignItems: 'end', marginTop: '10px' } as const;

export function InspectionsCard({ client, siteId, devices, canRecord, canDecide, act, upload }: { client: Client; siteId: string; devices: Device[]; canRecord: boolean; canDecide: boolean; act: Act; upload: (findingId: string, file: File) => Promise<string | null> }) {
  const [list, reload, state] = useJson<{ data: any[] }>(client, `/v1/inspections?energySiteId=${siteId}`, []);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, reloadDetail, detailState] = useJson<any>(client, openId ? `/v1/inspections/${openId}` : null, []);
  const [form, setForm] = useState<null | 'inspection' | 'finding'>(null);
  const empty = () => ({ kind: 'thermal_drone', performedOn: todayHere(), defectClass: 'hotspot', severity: 'major' });
  const [f, setF] = useState<Record<string, string>>(empty);
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const [inspectionOnce] = useState(() => oncePerForm('ins')), [findingOnce] = useState(() => oncePerForm('fnd')); // one for each form
  const refresh = () => { reload(); reloadDetail(); };
  const [ask, question] = useAsk();
  const numOr = (v?: string) => (v ? Number(v) : undefined);
  const resolve = async (findingId: string, file: File | undefined) => {
    if (!file) return;
    const note0 = await ask({ title: 'Close this finding?', consequence: `“${file.name}” is kept as the evidence.`, confirmLabel: 'Close with evidence', reason: { label: 'What was done', min: 5 } });
    if (note0 == null) return;
    const docId = await upload(findingId, file);
    if (docId) await act('res-' + findingId, () => client.request('POST', `/v1/findings/${findingId}/resolve`, { evidenceDocumentId: docId, note: note0 }), 'Finding resolved with evidence.').then(refresh);
  };
  return (
    <div style={card}>
      {question}
      <h2 style={h2}>Inspections</h2>
      <p style={note}>Structured findings with equipment, location, severity and ΔT. Each finding can raise a corrective work order; closing needs evidence. Thermography below 600 W/m² is flagged.</p>
      <DataState state={state} label="Inspections" retry={reload} />
      <DataState state={detailState} label="Inspection findings" retry={reloadDetail} />
      {list && !list.data.length ? <p style={meta}>No inspections recorded.</p> : null}
      {(list?.data ?? []).map((i) => (
        <div key={i.id}>
          <div style={row}>
            <div>
              <div style={{ font: '600 13px Archivo,sans-serif' }}>{i.title}</div>
              <div style={meta}>{i.kind.replace(/_/g, ' ')} · {i.performedOn} · {i.findings} finding{i.findings === 1 ? '' : 's'}{i.openFindings ? `, ${i.openFindings} open` : ''}</div>
              {i.validityNote ? <div style={{ ...meta, color: '#7A4E06' }}>{i.validityNote}</div> : null}
            </div>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <P k={i.status} m={STATE} />
              <button style={btn} aria-expanded={openId === i.id} onClick={() => setOpenId(openId === i.id ? null : i.id)}>{openId === i.id ? 'Hide' : 'Findings'}</button>
            </div>
          </div>
          {openId === i.id && detail?.id === i.id ? (
            <div style={{ padding: '6px 0 10px 12px', borderLeft: '2px solid #E4E2DD' }}>
              {!detail.findings.length ? <p style={meta}>No findings.</p> : null}
              {detail.findings.map((x: any) => (
                <div key={x.id} style={row}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}><P k={x.severity} m={SEV} /><span style={{ font: '600 12.5px Archivo,sans-serif' }}>{x.defectClass.replace(/_/g, ' ')}</span><span style={meta}>{x.equipmentRef ?? ''}{x.location ? ` · ${x.location}` : ''}</span></div>
                    <div style={{ ...meta, color: '#14151A' }}>{x.observation}{x.deltaTC != null ? ` (ΔT ${x.deltaTC} °C)` : ''}</div>
                    {x.recommendation ? <div style={meta}>Recommended: {x.recommendation}</div> : null}
                    {x.resolutionNote ? <div style={meta}>{x.status === 'risk_accepted' ? 'Risk accepted' : 'Closed'}: {x.resolutionNote}</div> : null}
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
                    <P k={x.status} m={STATE} />
                    {canRecord && x.status === 'open' ? <button style={btn} onClick={() => void act('wo-' + x.id, () => client.request('POST', `/v1/findings/${x.id}/work-order`), 'Corrective work order created.').then(refresh)}>Raise work order</button> : null}
                    {canRecord && (x.status === 'open' || x.status === 'work_ordered') ? (
                      <label style={{ ...btn, display: 'inline-flex', alignItems: 'center' }}>Close with evidence<input type="file" {...chooseAgain} accept="image/jpeg,image/png,application/pdf" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} aria-label={`Upload closure evidence for ${x.defectClass.replace(/_/g, ' ')}`} onChange={(e) => void resolve(x.id, e.target.files?.[0])} /></label>
                    ) : null}
                    {canDecide && x.status === 'open' && x.severity !== 'critical' ? <button style={btn} onClick={async () => { const r = await ask({ title: 'Accept this risk?', consequence: 'The finding stays on record as accepted. This is the asset manager’s decision and is kept in the audit log.', confirmLabel: 'Accept risk', reason: { label: 'Why is this risk acceptable?', min: 10 } }); if (r != null) void act('acc-' + x.id, () => client.request('POST', `/v1/findings/${x.id}/accept-risk`, { reason: r }), 'Risk accepted.').then(refresh); }}>Accept risk</button> : null}
                  </div>
                </div>
              ))}
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                {canRecord && detail.status !== 'closed' ? <button style={btn} onClick={() => setForm(form === 'finding' ? null : 'finding')}>Add finding</button> : null}
                {canRecord && detail.status === 'draft' ? <button style={btn} onClick={() => void act('sub-' + i.id, () => client.request('POST', `/v1/inspections/${i.id}/submit`), 'Inspection submitted.').then(refresh)}>Submit</button> : null}
                {canDecide && detail.status === 'submitted' ? <button style={dark} onClick={() => void act('close-' + i.id, () => client.request('POST', `/v1/inspections/${i.id}/close`), 'Inspection closed.').then(refresh)}>Close inspection</button> : null}
              </div>
              {form === 'finding' ? (
                <form onSubmit={(e) => { e.preventDefault(); void act('fnd', () => findingOnce.send({ defectClass: f.defectClass, severity: f.severity, observation: f.observation, ...(f.deviceId ? { deviceId: f.deviceId } : {}), ...(f.equipmentRef ? { equipmentRef: f.equipmentRef } : {}), ...(f.location ? { location: f.location } : {}), ...(f.deltaTC ? { deltaTC: numOr(f.deltaTC) } : {}), ...(f.recommendation ? { recommendation: f.recommendation } : {}) }, (body) => client.request('POST', `/v1/inspections/${i.id}/findings`, body)), 'Finding recorded.').then((done) => { if (done) { setForm(null); setF(empty()); refresh(); } }); }} style={grid}>
                  <label style={lbl}>Defect class<select style={input} value={f.defectClass} onChange={set('defectClass')}>{DEFECTS.map((d) => <option key={d} value={d}>{d.replace(/_/g, ' ')}</option>)}</select></label>
                  <label style={lbl}>Severity<select style={input} value={f.severity} onChange={set('severity')}>{Object.keys(SEV).map((s) => <option key={s}>{s}</option>)}</select></label>
                  <label style={lbl}>Device<select style={input} value={f.deviceId ?? ''} onChange={set('deviceId')}><option value="">—</option>{devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
                  <label style={lbl}>Equipment ref.<input style={input} value={f.equipmentRef ?? ''} onChange={set('equipmentRef')} placeholder="String S04 / module M12" /></label>
                  <label style={lbl}>Location<input style={input} value={f.location ?? ''} onChange={set('location')} /></label>
                  <label style={lbl}>ΔT (°C)<input style={input} type="number" step="0.1" value={f.deltaTC ?? ''} onChange={set('deltaTC')} /></label>
                  <label style={{ ...lbl, gridColumn: '1 / -1' }}>Observation<input style={input} required minLength={5} value={f.observation ?? ''} onChange={set('observation')} /></label>
                  <label style={{ ...lbl, gridColumn: '1 / -1' }}>Recommendation<input style={input} value={f.recommendation ?? ''} onChange={set('recommendation')} /></label>
                  <div><button type="submit" style={dark}>Save finding</button></div>
                </form>
              ) : null}
            </div>
          ) : null}
        </div>
      ))}
      {canRecord ? (form === 'inspection' ? (
        <form onSubmit={(e) => { e.preventDefault(); void act('ins', () => inspectionOnce.send({ energySiteId: siteId, kind: f.kind, title: f.title, performedOn: f.performedOn, ...(f.standard ? { standard: f.standard } : {}), ...(f.irradianceWm2 ? { irradianceWm2: numOr(f.irradianceWm2) } : {}), ...(f.ambientC ? { ambientC: numOr(f.ambientC) } : {}) }, (body) => client.request('POST', '/v1/inspections', body)), 'Inspection recorded.').then((done) => { if (done) { setForm(null); setF(empty()); reload(); } }); }} style={grid}>
          <label style={lbl}>Type<select style={input} value={f.kind} onChange={set('kind')}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label style={lbl}>Title<input style={input} required minLength={3} value={f.title ?? ''} onChange={set('title')} /></label>
          <label style={lbl}>Date<input style={input} type="date" required value={f.performedOn} onChange={set('performedOn')} /></label>
          <label style={lbl}>Standard<input style={input} value={f.standard ?? ''} onChange={set('standard')} placeholder="IEC TS 62446-3" /></label>
          <label style={lbl}>Irradiance (W/m²)<input style={input} type="number" value={f.irradianceWm2 ?? ''} onChange={set('irradianceWm2')} /></label>
          <label style={lbl}>Ambient (°C)<input style={input} type="number" value={f.ambientC ?? ''} onChange={set('ambientC')} /></label>
          <div style={{ display: 'flex', gap: '6px' }}><button type="submit" style={dark}>Save inspection</button><button type="button" style={btn} onClick={() => setForm(null)}>Cancel</button></div>
        </form>
      ) : <button style={{ ...btn, marginTop: '8px' }} onClick={() => setForm('inspection')}>Record inspection</button>) : null}
    </div>
  );
}

const NEXT: Record<string, string[]> = { draft: ['submitted', 'closed'], submitted: ['approved', 'rejected'], approved: ['replaced', 'closed'], rejected: ['closed'], replaced: ['closed'], closed: [] };

export function WarrantyCard({ client, siteId, devices, canWrite, act }: { client: Client; siteId: string; devices: Device[]; canWrite: boolean; act: Act }) {
  const [list, reload, state] = useJson<{ data: any[] }>(client, `/v1/warranty-claims?energySiteId=${siteId}`, []);
  const empty = () => ({ deviceId: devices[0]?.id ?? '' });
  const [f, setF] = useState<Record<string, string>>(empty);
  const [open, setOpen] = useState(false);
  const label = (id: string) => devices.find((d) => d.id === id)?.label ?? id;
  const [ask, question] = useAsk();
  // The device that takes the place of the faulty one: three named fields instead of one line to separate by hand (C.10.6).
  const [rep, setRep] = useState<{ claim: any; manufacturer: string; model: string; serial: string; note: string } | null>(null);
  const advance = async (w: any, status: string, given?: { note: string; replacement: { manufacturer: string; model: string; serial: string } }) => {
    if (status === 'replaced' && !given) { setRep({ claim: w, manufacturer: '', model: '', serial: '', note: '' }); return; }
    const n = given?.note ?? await ask({ title: `Mark the claim for ${label(w.deviceId)} as ${status}?`, confirmLabel: status === 'submitted' ? 'Mark submitted' : `Mark ${status}`, reason: { label: 'Note' } });
    if (n == null) return;
    const replacement = given?.replacement;
    void act('wc-' + w.id, () => client.request('POST', `/v1/warranty-claims/${w.id}/status`, { status, note: n, ...(replacement ? { replacement } : {}) }), `Claim ${status}.`).then(reload);
  };
  return (
    <div style={card}>
      {question}
      <Dialog open={!!rep} onClose={() => setRep(null)} title={rep ? `Replace ${label(rep.claim.deviceId)}` : ''} actions={<><Button onClick={() => setRep(null)}>Cancel</Button><Button type="submit" form="wc-replace" variant="primary">Record the replacement</Button></>}>
        {rep ? <form id="wc-replace" onSubmit={(e) => { e.preventDefault(); const r = rep; setRep(null); void advance(r.claim, 'replaced', { note: r.note.trim(), replacement: { manufacturer: r.manufacturer.trim(), model: r.model.trim(), serial: r.serial.trim() } }); }} style={{ display: 'grid', gap: 12 }}>
          <p style={{ margin: 0, color: 'var(--tp-color-text-secondary)' }}>The new unit is added to the asset register. The old one stays on record as decommissioned.</p>
          {(['manufacturer', 'model', 'serial'] as const).map((k, i) => <Field key={k} label={k === 'serial' ? 'Serial number' : k[0]!.toUpperCase() + k.slice(1)} required>{(f) => <Input id={f.id} aria-describedby={f.describedBy} required pattern=".*\S.*" title="Fill this in" maxLength={120} autoFocus={i === 0} value={rep[k]} onChange={(e) => setRep({ ...rep, [k]: e.target.value })} />}</Field>)}
          <Field label="Note" required>{(f) => <Input id={f.id} aria-describedby={f.describedBy} required minLength={3} maxLength={500} value={rep.note} onChange={(e) => setRep({ ...rep, note: e.target.value })} />}</Field>
        </form> : null}
      </Dialog>
      <h2 style={h2}>Warranty claims</h2>
      <p style={note}>Track claims with the manufacturer. A replacement is added to the asset register; the old unit stays on record as decommissioned.</p>
      <DataState state={state} label="Warranty claims" retry={reload} />
      {list && !list.data.length ? <p style={meta}>No claims.</p> : null}
      {(list?.data ?? []).map((w) => (
        <div key={w.id} style={row}>
          <div><div style={{ font: '600 13px Archivo,sans-serif' }}>{label(w.deviceId)}</div><div style={meta}>{w.faultDescription}{w.manufacturerRef ? ` · ref ${w.manufacturerRef}` : ''}</div></div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
            <span style={pill('#F3F1EC', '#54576A')}>{w.status.toUpperCase()}</span>
            {canWrite ? NEXT[w.status]!.map((s) => <button key={s} style={btn} onClick={() => void advance(w, s)}>{s === 'submitted' ? 'Mark submitted' : s[0]!.toUpperCase() + s.slice(1)}</button>) : null}
          </div>
        </div>
      ))}
      {canWrite ? (open ? (
        <form onSubmit={(e) => { e.preventDefault(); void act('wc', () => client.request('POST', '/v1/warranty-claims', { deviceId: f.deviceId, faultDescription: f.fault, ...(f.ref ? { manufacturerRef: f.ref } : {}) }), 'Claim opened.').then((done) => { if (done) { setOpen(false); setF(empty()); reload(); } }); }} style={grid}>
          <label style={lbl}>Device<select style={input} value={f.deviceId} onChange={(e) => setF({ ...f, deviceId: e.target.value })}>{devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
          <label style={{ ...lbl, gridColumn: 'span 2' }}>Fault<input style={input} required minLength={10} value={f.fault ?? ''} onChange={(e) => setF({ ...f, fault: e.target.value })} /></label>
          <label style={lbl}>Manufacturer ref.<input style={input} value={f.ref ?? ''} onChange={(e) => setF({ ...f, ref: e.target.value })} /></label>
          <div style={{ display: 'flex', gap: '6px' }}><button type="submit" style={dark}>Open claim</button><button type="button" style={btn} onClick={() => setOpen(false)}>Cancel</button></div>
        </form>
      ) : <button style={{ ...btn, marginTop: '8px' }} onClick={() => setOpen(true)}>Open warranty claim</button>) : null}
    </div>
  );
}
