// Tropos Energy — asset-management panels added in Phase 3 (documents, maintenance, alarms,
// equipment history, site onboarding, report schedules). Same card/pill/type system as the design.
import { useEffect, useState, type ReactNode } from 'react';
import { Badge, Button, Card, chooseAgain, ConfirmDialog, Field, fileText, Input, Select } from '@tropos/ui-web';
import { DEFAULT_TIMEZONE, codeFrom, localDate } from '@tropos/shared';
import { onDay } from './dates';
import { failureText, oncePerForm } from '@tropos/api-client';

type Client = { request: <T = any>(m: 'GET' | 'POST', p: string, b?: unknown) => Promise<T> };
type Act = (key: string, fn: () => Promise<unknown>, ok: string) => Promise<boolean>;

export const card = { background: '#fff', border: '1px solid #E4E2DD', borderRadius: '14px', padding: '16px' } as const;
export const h2 = { margin: '0 0 4px', font: '600 16px Archivo,sans-serif' } as const;
export const note = { margin: '0 0 12px', font: '400 12.5px/1.5 Archivo,sans-serif', color: '#5F6270' } as const;
export const btn = { minHeight: '30px', padding: '0 11px', border: '1px solid #D8D5CF', borderRadius: '8px', background: '#fff', color: '#14151A', font: '600 12px Archivo,sans-serif', cursor: 'pointer' } as const;
export const dark = { ...btn, minHeight: '34px', background: '#174C4F', border: '1px solid #174C4F', color: '#F6F5F2', fontSize: '12.5px' } as const;
export const input = { minHeight: '34px', padding: '0 10px', border: '1px solid #D8D5CF', borderRadius: '8px', font: '400 13px Archivo,sans-serif', background: '#fff', minWidth: 0 } as const;
export const lbl = { display: 'grid', gap: '4px', font: '500 12px Archivo,sans-serif', color: '#54576A' } as const;
/** "1 interval", "3 intervals" */
export const plural = (n: number, word: string) => `${n.toLocaleString('en-GB')} ${word}${n === 1 ? '' : 's'}`;
export const meta = { marginTop: '2px', font: '400 12px Archivo,sans-serif', color: '#5F6270' } as const;
export const pill = (bg: string, fg: string) => ({ flex: 'none' as const, padding: '2px 8px', borderRadius: '999px', background: bg, color: fg, font: "500 11px 'JetBrains Mono',monospace" });
export const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', padding: '8px 0', borderTop: '1px solid #F3F1EC' } as const;

type LoadState = { loading: boolean; error: boolean };
export function useJson<T>(client: Client, path: string | null, deps: unknown[]): [T | null, () => void, LoadState] {
  const [state, setState] = useState<{ path: string | null; data: T | null } & LoadState>({ path, data: null, loading: !!path, error: false });
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setState({ path, data: null, loading: !!path, error: false });
    if (path) void client.request<T>('GET', path).then(
      data => { if (live) setState({ path, data, loading: false, error: false }); },
      () => { if (live) setState({ path, data: null, loading: false, error: true }); },
    );
    return () => { live = false; };
  }, [path, n, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  // Bind data and status to their resource: never flash the previous site's list.
  const current = state.path === path;
  return [current ? state.data : null, () => setN(x => x + 1), {
    loading: !!path && (!current || state.loading), error: current && state.error,
  }];
}

export function DataState({ state, label, retry }: { state: LoadState; label: string; retry: () => void }) {
  if (state.error) return <p role="alert" style={meta}>{label} could not be loaded. <button type="button" style={btn} onClick={retry}>Retry {label.toLowerCase()}</button></p>;
  if (state.loading) return <p role="status" style={meta}>Loading {label.toLowerCase()}…</p>;
  return null;
}

export function PeriodChips({ value, onPick }: { value: string; onPick: (b: string) => void }) {
  const opts = [['hour', '48 h'], ['day', '30 days'], ['month', '12 months'], ['year', 'Years']];
  return (
    <div role="group" aria-label="Time resolution" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
      {opts.map(([k, l]) => <button key={k} onClick={() => onPick(k!)} aria-pressed={value === k} style={{ ...btn, minHeight: '36px', borderRadius: '10px', background: value === k ? '#101116' : '#fff', color: value === k ? '#fff' : '#54576A', borderColor: value === k ? '#101116' : '#D8D5CF' }}>{l}</button>)}
    </div>
  );
}

/** Only what the person changed, compared with what the form showed when it was opened. A form that sent every field put back what a colleague had
 *  corrected meanwhile (C.11H). */
const cents = (x: string): number | null => (x.trim() ? Math.round(Number(x) * 100) : null);
export const inUnits = (minor: number | null | undefined): string => (minor == null ? '' : (minor / 100).toFixed(2));
export function siteChanges(shown: Record<string, string>, f: Record<string, string>): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  if (f.name?.trim() && f.name.trim() !== shown.name) out.name = f.name.trim();
  for (const k of ['dcKwp', 'acKw', 'refYieldPerDay']) if (f[k]?.trim() && Number(f[k]) !== Number(shown[k]?.trim() || NaN)) out[k] = Number(f[k]);
  // Stage 5: prices are typed as on the bill and sent in cents. A price that changes is confirmed again or not at all.
  let otherPrice = false;
  for (const [k, name] of [['importTariff', 'importTariffMinorPerKwh'], ['exportCredit', 'exportCreditMinorPerKwh']] as const) if (f[k]?.trim() && cents(f[k]) !== cents(shown[k] ?? '')) { out[name] = cents(f[k])!; otherPrice = true; }
  if ((f.tariffsConfirmed === 'yes') !== (shown.tariffsConfirmed === 'yes') || (otherPrice && f.tariffsConfirmed === 'yes')) out.tariffsConfirmed = f.tariffsConfirmed === 'yes';
  // An emptied field takes the entry back; Core forgets source and days with another price, so what still stands in the form is sent again.
  for (const k of ['tariffSource', 'tariffEffectiveFrom', 'tariffEffectiveTo']) { const now = f[k]?.trim() ?? '', was = shown[k]?.trim() ?? ''; if (now !== was || (otherPrice && now)) out[k] = now || null; }
  return out;
}

export function SiteForm({ mode, initial, onSave, onCancel, tenants }: { mode: 'create' | 'edit'; initial?: Record<string, string>; tenants?: { id: string; name: string }[]; onSave: (f: Record<string, string>, shown: Record<string, string>) => void; onCancel: () => void }) {
  const [shown] = useState(initial ?? {});
  const [f, setF] = useState<Record<string, string>>(initial ?? { segment: 'commercial', parish: 'St. George', refYieldPerDay: '4.4', tenantId: tenants?.[0]?.id ?? '' });
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const price = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value, tariffsConfirmed: '', tariffSource: '', tariffEffectiveFrom: '', tariffEffectiveTo: '' })); // another price, another look at the bill
  const parishes = ['St. George', 'St. David', 'St. Andrew', 'St. Patrick', 'St. Mark', 'St. John', 'Carriacou', 'Petite Martinique'];
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ ...f, id: f.id ?? codeFrom('esite_', f.name ?? '') }, shown); }} style={{ ...card, marginTop: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,170px),1fr))', gap: '10px', alignItems: 'end' }}>
      <h2 style={{ ...h2, gridColumn: '1 / -1' }}>{mode === 'create' ? 'Register a client site' : 'Edit site'}</h2>
      {mode === 'create' ? (<>
        <label style={lbl}>Client organisation<select value={f.tenantId} onChange={set('tenantId')} style={input}>{(tenants ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label style={lbl}>Site name<input required minLength={3} value={f.name ?? ''} onChange={set('name')} style={input} /></label>
        <label style={lbl}>Portfolio name<input required minLength={2} value={f.portfolio ?? ''} onChange={set('portfolio')} style={input} /></label>
        <label style={lbl}>Site id<input required pattern="esite_[a-z0-9_]{3,40}" title="esite_ and at least three small letters, numbers or _" value={f.id ?? codeFrom('esite_', f.name ?? '')} onChange={set('id')} style={input} /></label>
        <label style={lbl}>Segment<select value={f.segment} onChange={set('segment')} style={input}>{['residential', 'commercial', 'industrial', 'utility'].map((s) => <option key={s}>{s}</option>)}</select></label>
        <label style={lbl}>Parish<select value={f.parish} onChange={set('parish')} style={input}>{parishes.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label style={lbl}>Latitude<input required type="number" min="11.9" max="12.6" step="any" inputMode="decimal" value={f.lat ?? ''} onChange={set('lat')} style={input} /></label>
        <label style={lbl}>Longitude<input required type="number" min="-61.85" max="-61.3" step="any" inputMode="decimal" value={f.lng ?? ''} onChange={set('lng')} style={input} /></label>
        <label style={lbl}>Target commissioning date (plan only)<input type="date" value={f.targetCommissioningOn ?? ''} onChange={set('targetCommissioningOn')} style={input} /></label>
      </>) : null}
      {mode === 'edit' ? <label style={{ ...lbl, gridColumn: '1 / -1' }}>Site name<input required minLength={3} value={f.name ?? ''} onChange={set('name')} style={input} /></label> : null}
      <label style={lbl}>DC capacity (kWp)<input required type="number" min="0.000001" max="100000" step="any" inputMode="decimal" value={f.dcKwp ?? ''} onChange={set('dcKwp')} style={input} /></label>
      <label style={lbl}>AC capacity (kW)<input type="number" min="0.000001" max="100000" step="any" inputMode="decimal" value={f.acKw ?? ''} onChange={set('acKw')} style={input} /></label>
      <label style={lbl}>Reference yield (kWh/kWp/day)<input type="number" min="2" max="7" step="any" inputMode="decimal" value={f.refYieldPerDay ?? ''} onChange={set('refYieldPerDay')} style={input} /></label>
      {mode === 'edit' ? <p style={{ ...note, gridColumn: '1 / -1', margin: 0 }}>Capacity and reference yield apply to every period. If you change them, the yield, performance and expected output of past periods are calculated again with the new values. Reports already issued keep their figures.</p> : null}
      {mode === 'edit' && f.currency ? <>
        <label style={lbl}>Price of a kWh from the grid ({f.currency})<input type="number" min="0" max="10" step="0.01" inputMode="decimal" value={f.importTariff ?? ''} onChange={price('importTariff')} style={input} /></label>
        <label style={lbl}>Credit for a kWh sent to the grid ({f.currency})<input type="number" min="0" max="10" step="0.01" inputMode="decimal" value={f.exportCredit ?? ''} onChange={price('exportCredit')} style={input} /></label>
        <label style={lbl}>Where the prices come from<input minLength={3} maxLength={300} placeholder="Schedule or bill of the utility" value={f.tariffSource ?? ''} onChange={set('tariffSource')} style={input} /></label>
        <label style={lbl}>They hold from<input type="date" value={f.tariffEffectiveFrom ?? ''} onChange={set('tariffEffectiveFrom')} style={input} /></label>
        <label style={lbl}>They hold until (empty: no end known)<input type="date" min={f.tariffEffectiveFrom || undefined} value={f.tariffEffectiveTo ?? ''} onChange={set('tariffEffectiveTo')} style={input} /></label>
        <label style={{ ...lbl, gridColumn: '1 / -1', gridTemplateColumns: 'auto 1fr', alignItems: 'center', gap: '8px' }}><input type="checkbox" checked={f.tariffsConfirmed === 'yes'} disabled={!f.importTariff?.trim() || !f.exportCredit?.trim()} onChange={(e) => setF((x) => ({ ...x, tariffsConfirmed: e.target.checked ? 'yes' : '' }))} />Both prices were compared with a recent electricity bill</label>
        <p style={{ ...note, gridColumn: '1 / -1', margin: 0 }}>Until somebody confirms the prices, every amount says that they are placeholders. One pair of prices is used for every period, also for past ones; reports already issued keep theirs. For a period that the days above do not cover, the amounts say that the prices are not confirmed for it.</p>
      </> : null}
      <span style={{ display: 'flex', gap: '8px' }}><button type="submit" style={dark}>Save</button><button type="button" onClick={onCancel} style={btn}>Cancel</button></span>
    </form>
  );
}

export function DocumentsCard({ client, siteId, canWrite, act, download, upload }: { client: Client; siteId: string; canWrite: boolean; act: Act; download: (id: string, name: string) => void; upload: (file: File, kind: string) => Promise<unknown> }) {
  const [docs, reload, state] = useJson<{ data: any[] }>(client, `/v1/documents?ownerType=energy_site&ownerId=${siteId}`, []);
  const [kind, setKind] = useState('datasheet');
  const kinds = [['datasheet', 'Technical datasheet'], ['commissioning_report', 'Commissioning report'], ['sld', 'Single-line diagram'], ['thermal_image', 'Thermal drone inspection'], ['power_quality_report', 'Power-quality report'], ['photo', 'Maintenance photograph'], ['warranty', 'Warranty document']];
  return (
    <div style={card}>
      <h2 style={h2}>Documents</h2>
      <p style={note}>Stored privately and served only through Tropos after a permission check. PDF, PNG, JPEG, WebP or CSV, up to 15 MB. The file content must match its type.</p>
      {canWrite ? (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'end', marginBottom: '10px' }}>
          <label style={lbl}>Type<select value={kind} onChange={(e) => setKind(e.target.value)} style={input}>{kinds.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label style={{ ...lbl }}>File<input type="file" data-testid="document-file" accept=".pdf,.png,.jpg,.jpeg,.webp,.csv" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { await upload(f, kind); reload(); e.target.value = ''; } }} style={{ font: '400 12.5px Archivo,sans-serif' }} /></label>
        </div>
      ) : null}
      <DataState state={state} label="Documents" retry={reload} />
      {docs && !docs.data.length ? <p style={{ margin: 0, font: '400 13px Archivo,sans-serif', color: '#5F6270' }}>No documents yet.</p> : null}
      {(docs?.data ?? []).map((d) => (
        <div key={d.id} style={row}>
          <div style={{ minWidth: 0 }}><div style={{ font: '500 13px Archivo,sans-serif', wordBreak: 'break-word' }}>{d.filename ?? d.kind}</div><div style={meta}>{String(d.kind).replace(/_/g, ' ')} · {d.sizeBytes == null ? 'metadata only' : `${Math.ceil(d.sizeBytes / 1024)} KB`} · {onDay(d.createdAt)}</div></div>
          <span style={{ display: 'flex', gap: '6px' }}>
            {/* C.9.5: an upload awaiting its malware scan is never shown as accepted, nor as missing. */}
            {d.state === 'stored' ? <button onClick={() => download(d.id, d.filename ?? 'document')} style={btn}>Download</button>
              : d.state === 'quarantined' && d.scanStatus === 'error' ? <span title="The scan could not complete; the file stays unavailable until a scan passes." style={pill('#FBEDEA', '#9A2D22')}>SCAN NOT COMPLETED</span>
              : d.state === 'quarantined' ? <span title="Stored, but not available or usable as evidence until the malware scan passes." style={{ ...pill('#FFFFFF', '#7A5510'), boxShadow: 'inset 0 0 0 1px #E8A93B' }}>AWAITING MALWARE SCAN</span>
              : d.state === 'rejected' || d.scanStatus === 'infected' ? <span title="Refused by the malware scan; the file was not kept." style={pill('#FBEDEA', '#9A2D22')}>REJECTED BY SCAN</span>
              : <span title="A record without a stored file." style={pill('#F3F1EC', '#5F6270')}>METADATA ONLY</span>}
            {canWrite ? <button onClick={() => act('doc-' + d.id, () => client.request('POST', `/v1/documents/${d.id}/delete`, {}), 'Document removed.').then(reload)} style={btn}>Remove</button> : null}
          </span>
        </div>
      ))}
    </div>
  );
}

const PLAN_KINDS: [string, string][] = [['preventive', 'Preventive'], ['inspection', 'Inspection'], ['thermal_drone', 'Thermal drone'], ['power_quality', 'Power quality']];
export type OpenJob = { id: string; title: string; assigneeUserId: string | null };
/** `jobs`: the open ones. */
export function MaintenanceCard({ client, siteId, devices, jobs, canWrite, act }: { client: Client; siteId: string; devices: { id: string; label: string }[]; jobs: OpenJob[]; canWrite: boolean; act: Act }) {
  const [plans, reload, state] = useJson<{ data: any[] }>(client, `/v1/maintenance/plans?energySiteId=${siteId}`, []);
  const empty = () => ({ kind: 'preventive', everyDays: '90', firstDueOn: localDate(new Date(Date.now() + 14 * 86_400_000), DEFAULT_TIMEZONE) });
  const [f, setF] = useState<Record<string, string>>(empty);
  const [open, setOpen] = useState(false);
  const [once] = useState(() => oncePerForm('plan'));
  const [stop, setStop] = useState<{ id: string; title: string } | null>(null); // N11: a plan could be made here but not stopped
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div className="tp-root"><Card title="Preventive maintenance" subtitle="Plans create work orders seven days before each due date. Only people allowed to work on this site can be assigned.">
      <DataState state={state} label="Preventive maintenance" retry={reload} />
      {plans && !plans.data.length ? <p style={{ margin: 0 }}>No plans.</p> : null}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{(plans?.data ?? []).map((p) => (
        <li key={p.id} style={{ display: 'flex', gap: '6px 12px', justifyContent: 'space-between', flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid var(--tp-color-line)' }}>
          <div style={{ flex: '1 1 200px', minWidth: 0 }}><span style={{ fontWeight: 500 }}>{p.title}</span><div style={{ font: '400 12px/1.5 var(--tp-font-sans)', color: 'var(--tp-color-text-muted)' }}>{String(p.kind).replace('_', ' ')} · every {p.everyDays} days · next due {onDay(p.nextDueOn)}</div></div>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {canWrite && p.active ? <Button size="sm" onClick={() => setStop(p)} aria-label={`Stop the plan ${p.title}`}>Stop…</Button> : null}
            <Badge tone={p.active ? 'ok' : 'neutral'}>{p.active ? 'active' : 'stopped'}</Badge>
          </span>
        </li>))}</ul>
      {canWrite ? (open ? (
        <form className="tp-stack" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); void act('plan', () => once.send({ energySiteId: siteId, kind: f.kind, title: f.title, everyDays: Number(f.everyDays), firstDueOn: f.firstDueOn, ...(f.deviceId ? { deviceId: f.deviceId } : {}) }, (body) => client.request('POST', '/v1/maintenance/plans', body)), 'Maintenance plan created.').then((done) => { if (done) { setOpen(false); setF(empty()); reload(); } }); }}>
          <Field label="Title">{({ id }) => <Input id={id} required minLength={3} value={f.title ?? ''} onChange={set('title')} />}</Field>
          <Field label="Type">{({ id }) => <Select id={id} value={f.kind} onChange={set('kind')}>{PLAN_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}</Field>
          <Field label="Equipment">{({ id }) => <Select id={id} value={f.deviceId ?? ''} onChange={set('deviceId')}><option value="">Whole site</option>{devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</Select>}</Field>
          <Field label="Every (days)">{({ id }) => <Input id={id} type="number" min={7} max={1825} value={f.everyDays} onChange={set('everyDays')} />}</Field>
          <Field label="First due">{({ id }) => <Input id={id} type="date" value={f.firstDueOn} onChange={set('firstDueOn')} />}</Field>
          <span style={{ display: 'flex', gap: 8 }}><Button type="submit" variant="primary">Create plan</Button><Button onClick={() => setOpen(false)}>Cancel</Button></span>
        </form>
      ) : <Button style={{ marginTop: 12 }} onClick={() => setOpen(true)}>New maintenance plan</Button>) : null}
      {canWrite && jobs.length ? <Assign client={client} jobs={jobs} act={act} /> : null}
      <ConfirmDialog open={!!stop} title={`Stop the plan “${stop?.title ?? ''}”?`} consequence="It creates no more work orders. The work orders it has already created stay, and so does the plan as a record. To go on later, make a new plan." confirmLabel="Stop plan" onCancel={() => setStop(null)}
        onConfirm={() => { const p = stop!; setStop(null); void act('plan-' + p.id, () => client.request('POST', `/v1/maintenance/plans/${p.id}/deactivate`), 'Maintenance plan stopped.').then(reload); }} />
    </Card></div>
  );
}

function Assign({ client, jobs, act }: { client: Client; jobs: OpenJob[]; act: Act }) {
  const [picked, setPicked] = useState(''), [who, setWho] = useState('');
  // A job that was closed meanwhile is not in the list any more, and neither is it chosen.
  const job = jobs.find((x) => x.id === picked) ?? jobs[0]!;
  const [people, reload, state] = useJson<{ data: { userId: string; name: string; role: string }[] }>(client, `/v1/work-orders/${job.id}/assignees`, []);
  const now = people?.data.find((p) => p.userId === job.assigneeUserId);
  useEffect(() => setWho(''), [job.id]);
  return (
    <div className="tp-stack" style={{ marginTop: 16 }}>
      <h3 style={{ margin: 0, font: '600 14px/1.4 var(--tp-font-sans)' }}>Assign a technician</h3>
      <DataState state={state} label="Technicians" retry={reload} />
      <Field label="Work order" hint={job.assigneeUserId ? `Now with ${now?.name ?? 'somebody who is no longer in the list'}` : 'Nobody is assigned yet'}>{({ id, describedBy }) => <Select id={id} aria-describedby={describedBy} value={job.id} onChange={(e) => setPicked(e.target.value)}>{jobs.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}</Select>}</Field>
      <Field label="Technician">{({ id }) => <Select id={id} value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choose…</option>{(people?.data ?? []).map((p) => <option key={p.userId} value={p.userId}>{p.name} · {p.role.replace(/_/g, ' ')}</option>)}</Select>}</Field>
      <span><Button variant="primary" disabled={!who} onClick={() => void act('assign', () => client.request('POST', `/v1/work-orders/${job.id}/assign`, { assigneeUserId: who }), 'Technician assigned.').then((done) => { if (done) setWho(''); })}>Assign</Button></span>
    </div>
  );
}

export function HistoryCard({ client, devices }: { client: Client; devices: { id: string; label: string }[] }) {
  const [dev, setDev] = useState(devices[0]?.id ?? '');
  const [hist, reload, state] = useJson<{ events: { at: string; type: string; title: string; detail: string }[] }>(client, dev ? `/v1/energy/devices/${dev}/history` : null, []);
  const col: Record<string, [string, string]> = { work_order: ['#EEF1FE', '#2B54D8'], alarm: ['#FDF1EF', '#8E2B20'], document: ['#F3F1EC', '#54576A'] };
  return (
    <div style={card}>
      <h2 style={h2}>Equipment service history</h2>
      <label style={{ ...lbl, marginBottom: '8px' }}>Equipment<select value={dev} onChange={(e) => setDev(e.target.value)} style={input}>{devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
      <DataState state={state} label="Equipment history" retry={reload} />
      {hist && !hist.events.length ? <p style={{ margin: 0, font: '400 13px Archivo,sans-serif', color: '#5F6270' }}>No service events recorded.</p> : null}
      {(hist?.events ?? []).slice(0, 12).map((e, i) => (
        <div key={i} style={row}>
          <div style={{ minWidth: 0 }}><div style={{ font: '500 13px/1.45 Archivo,sans-serif' }}>{e.title}</div><div style={meta}>{onDay(e.at)} · {e.detail}</div></div>
          <span style={pill(...(col[e.type] ?? col.document!))}>{e.type.replace('_', ' ').toUpperCase()}</span>
        </div>
      ))}
    </div>
  );
}

const REPORT_KINDS = [
  { kind: 'annual', label: 'Annual review' },
  { kind: 'maintenance', label: 'Maintenance & reliability' },
  { kind: 'inspection', label: 'Inspection report' },
] as const;

/** Uncontrolled previews (any viewer) and, for report staff, schedules that prepare DRAFTS for review (C.9.6.3). */
export function ScheduleReport({ client, siteId, canWrite, act, toast }: { client: Client; siteId: string; canWrite: boolean; act: Act; toast: (m: string, tone?: string) => void }) {
  type Sched = { id: string; cadence: string; kind?: string; nextRunOn: string; status?: 'active' | 'paused'; pausedReason?: string | null; preparer?: { id: string | null; name: string | null }; lastReport?: { id: string; reference: string | null } | null };
  const [s, reload, state] = useJson<{ data: Sched[] }>(client, canWrite ? `/v1/reports/schedules?energySiteId=${siteId}` : null, []);
  const [busy, setBusy] = useState('');
  const [once] = useState(() => oncePerForm('sched'));
  const schedule = (body: object) => client.request('POST', '/v1/reports/schedules', body);
  // Previews open as print-ready HTML (Print → Save as PDF). They are NOT controlled reports.
  const open = async (kind: string) => {
    setBusy(kind);
    try {
      const html = await client.request<string>('GET', `/v1/energy/sites/${siteId}/report?kind=${kind}`);
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (e) { toast(`The preview could not be prepared. ${failureText(e)}`, 'warn'); } finally { setBusy(''); }
  };
  const has = (cadence: string) => (s?.data ?? []).some((x) => x.cadence === cadence);
  return (
    <section style={{ ...card, marginTop: '12px' }} aria-labelledby="more-reports">
      <h2 id="more-reports" style={h2}>Previews and schedules</h2>
      <p style={{ ...meta, margin: '0 0 10px' }}>A preview is generated from current data and is not a controlled report (not reviewed, approved or issued). Use Engineering reports above for anything a customer relies on.</p>
      <div role="group" aria-label="Report previews" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {REPORT_KINDS.map((k) => <button key={k.kind} onClick={() => void open(k.kind)} disabled={busy === k.kind} aria-busy={busy === k.kind} style={btn}>{busy === k.kind ? 'Preparing…' : `Preview: ${k.label}`}</button>)}
      </div>
      {canWrite ? (<>
        <DataState state={state} label="Report schedules" retry={reload} />
        {(s?.data ?? []).map((x) => (
          <div key={x.id} style={{ ...meta, marginTop: '6px' }}>
            {x.status === 'paused' ? <b style={{ color: '#8A5A08' }}>Paused · </b> : null}
            Scheduled {x.cadence} {x.kind && x.kind !== 'performance' ? `${x.kind} ` : ''}draft · next on {x.nextRunOn} · prepared in the name of {x.preparer?.name ?? '—'}
            {x.lastReport ? ` · latest ${x.lastReport.reference ?? x.lastReport.id}` : ''}. Drafts are reviewed by a second person; nothing is issued or sent automatically.
            {x.status === 'paused' ? <> <span>{x.pausedReason}</span> <button onClick={() => void act('resume', () => client.request('POST', `/v1/reports/schedules/${x.id}/resume`, {}), 'Schedule resumed; you are now its preparer.').then(reload)} style={{ ...btn, marginLeft: '6px' }}>Resume as preparer</button></> : null}
          </div>))}
        {!has('monthly') ? <button onClick={() => void act('sched', () => once.send({ energySiteId: siteId, cadence: 'monthly' }, schedule), 'Monthly draft scheduled in your name.').then(reload)} style={{ ...btn, marginTop: '6px', marginRight: '6px' }}>Schedule monthly draft</button> : null}
        {!has('annual') ? <button onClick={() => void act('sched-annual', () => once.send({ energySiteId: siteId, cadence: 'annual', kind: 'annual' }, schedule), 'Annual review draft scheduled in your name.').then(reload)} style={{ ...btn, marginTop: '6px' }}>Schedule annual review draft</button> : null}
      </>) : null}
    </section>
  );
}

/** A long form beside the shorter cards that belong to it; one below the other where the page is narrow. */
export function MainAndSide({ main, side }: { main: ReactNode; side: ReactNode }) { return <div style={{ marginTop: '12px', display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: '12px' }}><div style={{ flex: '2 1 560px', minWidth: 0, maxWidth: '100%' }}>{main}</div><div style={{ flex: '1 1 320px', minWidth: 0, maxWidth: '100%', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '12px' }}>{side}</div></div>; }
export function Stack({ children }: { children: ReactNode }) { return <div style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,360px),1fr))', gap: '12px' }}>{children}</div>; }

// ── Energy data and customer acknowledgement (Phase 5 endpoints, docs/53) ──
type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
type ImportReport = { rows: number; intervals: number; firstInterval: string | null; lastInterval: string | null; errors: { line: number; message: string }[]; resets: number; missingCells: number; hourly: boolean; columns?: string[]; ignoredColumns?: string[];
  errorCount?: number; warnings?: { code: string; message: string }[]; days?: { covered: number; complete: number }; firstLocal?: string | null; lastLocal?: string | null; timezone?: string };

/** CSV import: check first (the check is bound to this exact file, settings and site), confirm, then import. */
export function EnergyDataCard({ siteId, siteName, timeZone, canWrite, fetcher, onImported }: { siteId: string; siteName: string; timeZone: string; canWrite: boolean; fetcher: Fetcher; onImported: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [interval, setInterval] = useState<'15' | '60'>('15');
  const [mode, setMode] = useState<'interval' | 'cumulative'>('interval');
  const [busy, setBusy] = useState('');
  type Result = { dry: boolean; written?: number; corrected?: number; unchanged?: number; keptMeasured?: number; report: ImportReport; token?: string | null };
  const [out, setOut] = useState<Result | null>(null);
  const [err, setErr] = useState('');
  // Any change to what would be imported invalidates the previous check.
  useEffect(() => { setOut(null); setErr(''); }, [file, interval, mode, siteId]);
  const MAX_BYTES = 8 * 1024 * 1024;
  const send = async (dry: boolean) => {
    if (!file) return;
    if (file.size > MAX_BYTES) { setErr(`This file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 8 MB: split it by period (a year of 15-minute data is about 3 MB).`); return; }
    setBusy(dry ? 'check' : 'import'); setErr('');
    try {
      const confirm = !dry && out?.token ? `&confirm=${out.token}` : '';
      const r = await fetcher(`/v1/energy/sites/${siteId}/import?interval=${interval}&mode=${mode}${dry ? '&dryRun=1' : ''}${confirm}`, { method: 'POST', headers: { 'content-type': 'text/csv' }, body: await fileText(file) });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok && !j.report) throw new Error(j?.error?.message ?? `Import failed (${r.status})`);
      setOut({ dry, written: j.written, corrected: j.corrected, unchanged: j.unchanged, keptMeasured: j.keptMeasured, report: j.report, token: j.validationToken });
      if (!dry && r.ok) onImported();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Import failed'); setOut(null); } finally { setBusy(''); }
  };
  const exportCsv = async () => {
    setBusy('export'); setErr('');
    try {
      // The last thirty days of the facility's own calendar, today included (the end is not part of the period). By the date in London, today was
      // in the file only in the evening (C.10.8A).
      const at = (days: number) => localDate(new Date(Date.now() + days * 86_400_000), timeZone), to = at(1), from = at(-29);
      const r = await fetcher(`/v1/energy/sites/${siteId}/intervals.csv?from=${from}&to=${to}`);
      if (!r.ok) throw new Error(`Export failed (${r.status})`);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = `${siteId}-intervals-${from}_${to}.csv`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Export failed'); } finally { setBusy(''); }
  };
  const rep = out?.report;
  const checked = !!out?.dry && !!rep && !rep.errors.length && !!out.token;
  return (
    <section style={card} aria-labelledby="energy-data">
      <h2 id="energy-data" style={h2}>Energy data</h2>
      <p style={{ ...meta, margin: '0 0 10px' }}>Bring in data from any manufacturer's portal export. Empty cells stay missing, never zero. Readings from a live connector or a manufacturer's platform are never overwritten by an import.</p>
      {canWrite ? (
        <div style={{ display: 'grid', gap: '8px' }}>
          <label style={lbl}>CSV file (up to 8 MB)<input disabled={!!busy} type="file" accept=".csv,text/csv" onClick={(e) => { chooseAgain.onClick(e); setFile(null); }} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,210px),1fr))', gap: '8px' }}>
            <label style={lbl}>Interval<select disabled={!!busy} value={interval} onChange={(e) => setInterval(e.target.value as '15')} style={input}><option value="15">15 minutes</option><option value="60">Hourly (stored as calculated quarters)</option></select></label>
            <label style={lbl}>Values are<select disabled={!!busy} value={mode} onChange={(e) => setMode(e.target.value as 'interval')} style={input}><option value="interval">Energy per interval</option><option value="cumulative">Meter register readings</option></select></label>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            <button onClick={() => void send(true)} disabled={!file || !!busy} style={btn}>{busy === 'check' ? 'Checking…' : 'Check file'}</button>
          </div>
          <p style={{ ...meta, margin: 0 }}>Columns: <code>timestamp</code> plus any of <code>generation_kwh</code>, <code>consumption_kwh</code>, <code>grid_import_kwh</code>, <code>grid_export_kwh</code>, <code>battery_charge_kwh</code>, <code>battery_discharge_kwh</code>, in kWh with a point for decimals. Local times (2026-11-01 08:00) use the facility's time zone.</p>
        </div>
      ) : <p style={{ ...meta, margin: 0 }}>Your role can export data but not import it.</p>}
      {rep ? (
        <div role="status" aria-live="polite" style={{ marginTop: '10px', padding: '10px 12px', borderRadius: '10px', background: rep.errors.length ? '#FDF1EF' : '#E6F4F0', color: rep.errors.length ? '#8E2B20' : '#0A6E55', font: '500 12.5px/1.5 Archivo,sans-serif' }}>
          {rep.errors.length
            ? <>{plural(rep.errorCount ?? rep.errors.length, 'problem')} found; nothing was written. Fix the file and check it again.<ul style={{ margin: '4px 0 0', paddingLeft: '18px' }}>{rep.errors.slice(0, 8).map((e) => <li key={e.line + e.message}>Line {e.line}: {e.message}</li>)}</ul>{(rep.errorCount ?? rep.errors.length) > 8 ? <div>…and {((rep.errorCount ?? rep.errors.length) - 8).toLocaleString('en-GB')} more.</div> : null}</>
            : out!.dry
              ? <>
                  <div><b>Ready to import into {siteName}.</b> {plural(rep.rows, 'row')} → {plural(rep.intervals, 'interval')}{rep.firstLocal ? `, ${rep.firstLocal} to ${rep.lastLocal} on the facility's clock (${rep.timezone})` : ''}{rep.days?.covered ? `. ${rep.days.complete} of ${plural(rep.days.covered, 'day')} complete` : ''}.</div>
                  {(rep.warnings ?? []).map((w) => <div key={w.code} style={{ margin: '6px 0', padding: '6px 10px', borderRadius: '8px', background: '#FFF6E5', color: '#7A4B00' }}><b>Before you import:</b> {w.message}</div>)}
                  <div>Channels: {(rep.columns ?? []).join(', ') || '—'}{rep.ignoredColumns?.length ? `. Ignored columns: ${rep.ignoredColumns.join(', ')}` : ''}.</div>
                  <div>{rep.missingCells ? `${plural(rep.missingCells, 'empty cell')} kept as missing. ` : ''}{rep.resets ? `${plural(rep.resets, 'meter reset')} recorded as missing. ` : ''}{rep.hourly ? 'Hourly values will be stored as calculated quarter-hours, not measured 15-minute data. ' : ''}Better readings that Tropos already holds, for example from a connector, are kept.</div>
                  <button onClick={() => void send(false)} disabled={!checked || !!busy} style={{ ...dark, marginTop: '8px' }}>{busy === 'import' ? 'Importing…' : `Import ${plural(rep.intervals, 'interval')}`}</button>
                </>
              : <>Imported {plural(out!.written ?? 0, 'new interval')}{out!.corrected ? `, ${out!.corrected.toLocaleString('en-GB')} corrected` : ''}{out!.unchanged ? `, ${out!.unchanged.toLocaleString('en-GB')} already there and unchanged` : ''}{out!.keptMeasured ? `, ${out!.keptMeasured.toLocaleString('en-GB')} kept, because Tropos already holds a better reading` : ''}.</>}
        </div>
      ) : null}
      {err ? <p role="alert" style={{ ...meta, color: '#8E2B20' }}>{err}</p> : null}
      <div style={{ marginTop: '10px' }}><button onClick={() => void exportCsv()} disabled={!!busy} style={btn}>{busy === 'export' ? 'Preparing…' : 'Export last 30 days (CSV with provenance)'}</button></div>
    </section>
  );
}

