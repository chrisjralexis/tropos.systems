// C.10.6 (N12): the measuring instruments of the field team. Tropos Core could keep them and their calibration, but there was no page
// for it, so a technician could never choose one. "Calibrated" is said only for an instrument with a stored certificate that is in date.
import { useCallback, useEffect, useState } from 'react';
import { oncePerForm } from '@tropos/api-client';
import { Badge, Button, Card, DataTable, Dialog, EmptyState, ErrorState, Field, Input, Select, Skeleton, chooseAgain, fmtDate, type Tone } from '@tropos/ui-web';
import { ROLE_PERMISSIONS, type Role } from '@tropos/shared';
import { api, failure, type Fetcher, type Tenant, type Toast } from './fieldApi';

type Instrument = { id: string; tenantId: string; name: string; manufacturer: string | null; model: string | null; serial: string | null; calibrationDocumentId: string | null; calibrationDueOn: string | null; retiredAt: string | null; calibrationState: string };
const STATE: Record<string, { tone: Tone; label: string }> = { calibrated: { tone: 'ok', label: 'Calibrated' }, calibration_expired: { tone: 'danger', label: 'Calibration expired' }, no_calibration_evidence: { tone: 'warn', label: 'No certificate' } };
const stateOf = (i: Instrument): { tone: Tone; label: string } => (i.retiredAt ? { tone: 'neutral', label: 'Out of use' } : STATE[i.calibrationState] ?? { tone: 'neutral', label: i.calibrationState.replace(/_/g, ' ') });
const EMPTY = { tenantId: '', name: '', manufacturer: '', model: '', serial: '' };

export function Instruments({ fetcher, tenants, toast }: { fetcher: Fetcher; tenants: Tenant[]; toast: Toast }) {
  const [rows, setRows] = useState<Instrument[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [once] = useState(() => oncePerForm('instrument'));
  const [cal, setCal] = useState<{ i: Instrument; file: File | null; dueOn: string; documentId: string } | null>(null);
  const [out, setOut] = useState<{ i: Instrument; reason: string } | null>(null);
  const load = useCallback(async () => { try { setErr(''); setRows((await api<{ data: Instrument[] }>(fetcher, 'GET', '/v1/field/instruments')).data); } catch (e) { setErr(failure(e)); } }, [fetcher]);
  useEffect(() => { void load(); }, [load]);
  const mine = tenants.filter((t) => (ROLE_PERMISSIONS[t.role as Role] ?? []).includes('field.review')).map((t) => [t.id, t.name] as const), orgs = [...new Map(mine)];
  const org = f.tenantId || orgs[0]?.[0] || '';
  const run = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); toast(ok); await load(); return true; } catch (e) { toast(failure(e), 'warn'); return false; } finally { setBusy(false); } };
  /** The certificate is stored first (and scanned); then the date is recorded with it. A certificate that waits for its scan is kept, so the
   *  second step can be tried again without sending the file twice. */
  const calibrate = async () => {
    const c = cal!;
    setBusy(true);
    try {
      let id = c.documentId;
      if (!id) {
        const r = await fetcher(`/v1/documents/upload?ownerType=field_instrument&ownerId=${encodeURIComponent(c.i.id)}&kind=calibration_certificate`, { method: 'POST', headers: { 'content-type': c.file!.type || 'application/octet-stream', 'x-filename': encodeURIComponent(c.file!.name) }, body: c.file! });
        const j = await r.json().catch(() => null) as { id?: string; error?: { message?: string } } | null;
        if (!r.ok || !j?.id) throw new Error(j?.error?.message ?? `The certificate was not accepted (${r.status}).`);
        id = j.id; setCal({ ...c, documentId: id });
      }
      await api(fetcher, 'POST', `/v1/field/instruments/${c.i.id}/calibration`, { documentId: id, dueOn: c.dueOn });
      toast('Calibration recorded.'); setCal(null); await load();
    } catch (e) { toast(failure(e), 'warn'); } finally { setBusy(false); }
  };
  if (err) return <ErrorState detail={err} onRetry={() => void load()} />;
  if (rows == null) return <Skeleton height={80} />;
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <Card title={`Instruments (${rows.filter((i) => !i.retiredAt).length} in use)`} subtitle="Technicians choose from this list when they record a reading. A reading keeps the state its instrument had on that day.">
        {!rows.length ? <EmptyState title="No instruments yet">Register the first one below. Until then a reading can only be recorded as taken by hand or from a display.</EmptyState> : (
          <DataTable rows={rows} rowKey={(i) => i.id} caption="Instruments of your organisation" columns={[
            { id: 'name', header: 'Instrument', sort: (i) => i.name, cell: (i) => <><strong>{i.name}</strong><div style={{ fontSize: 12.5, color: 'var(--tp-color-text-muted)' }}>{[i.manufacturer, i.model].filter(Boolean).join(' ') || '—'}</div></> },
            { id: 'serial', header: 'Serial number', cell: (i) => i.serial ?? '—' },
            { id: 'state', header: 'Calibration', cell: (i) => <Badge tone={stateOf(i).tone}>{stateOf(i).label}</Badge> },
            { id: 'due', header: 'Valid until', sort: (i) => i.calibrationDueOn, cell: (i) => (i.calibrationDueOn ? fmtDate(i.calibrationDueOn) : '—') },
            { id: 'do', header: 'Actions', cell: (i) => (i.retiredAt ? null : <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <Button size="sm" aria-label={`New certificate for ${i.name}`} onClick={() => setCal({ i, file: null, dueOn: '', documentId: '' })}>New certificate…</Button>
              <Button size="sm" aria-label={`Take ${i.name} out of use`} onClick={() => setOut({ i, reason: '' })}>Out of use…</Button></span>) },
          ]} />)}
      </Card>
      {orgs.length ? (
        <Card title="Register an instrument">
          <form onSubmit={(e) => { e.preventDefault(); void run(() => once.send({ tenantId: org, name: f.name.trim(), ...(f.manufacturer.trim() ? { manufacturer: f.manufacturer.trim() } : {}), ...(f.model.trim() ? { model: f.model.trim() } : {}), ...(f.serial.trim() ? { serial: f.serial.trim() } : {}) }, (body) => api(fetcher, 'POST', '/v1/field/instruments', body)), 'Instrument registered. Add its calibration certificate next.').then((ok) => { if (ok) setF(EMPTY); }); }} style={{ display: 'grid', gap: 12 }}>
            <div className="tp-form-grid">
              {orgs.length > 1 ? <Field label="Organisation">{(x) => <Select id={x.id} value={org} onChange={(e) => setF({ ...f, tenantId: e.target.value })}>{orgs.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select>}</Field> : null}
              <Field label="Name" required hint="As the technicians call it.">{(x) => <Input id={x.id} aria-describedby={x.describedBy} required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
              <Field label="Manufacturer">{(x) => <Input id={x.id} maxLength={120} value={f.manufacturer} onChange={(e) => setF({ ...f, manufacturer: e.target.value })} />}</Field>
              <Field label="Model">{(x) => <Input id={x.id} maxLength={120} value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} />}</Field>
              <Field label="Serial number">{(x) => <Input id={x.id} maxLength={120} value={f.serial} onChange={(e) => setF({ ...f, serial: e.target.value })} />}</Field>
            </div>
            <div><Button type="submit" variant="primary" loading={busy} disabled={!f.name.trim()}>Register instrument</Button></div>
          </form>
        </Card>
      ) : null}
      <Dialog open={!!cal} onClose={() => setCal(null)} title={cal ? `Calibration of ${cal.i.name}` : ''} actions={<><Button onClick={() => setCal(null)}>Cancel</Button><Button type="submit" form="fin-cal" variant="primary" loading={busy} disabled={!cal?.dueOn || (!cal.file && !cal.documentId)}>Record calibration</Button></>}>
        {cal ? <form id="fin-cal" onSubmit={(e) => { e.preventDefault(); void calibrate(); }} style={{ display: 'grid', gap: 12 }}>
          <p style={{ margin: 0, color: 'var(--tp-color-text-secondary)' }}>Enter what the certificate says. Tropos does not check the calibration itself. The certificate before is kept.</p>
          {cal.documentId ? <p style={{ margin: 0 }} role="status">The certificate is stored. If it still waits for its malware scan, try again in a moment.</p>
            : <Field label="Certificate" required hint="PDF, JPEG or PNG, up to 15 MB.">{(x) => <input id={x.id} aria-describedby={x.describedBy} className="tp-input" type="file" accept="application/pdf,image/jpeg,image/png" onClick={(e) => { chooseAgain.onClick(e); setCal({ ...cal, file: null }); }} onChange={(e) => setCal({ ...cal, file: e.target.files?.[0] ?? null })} />}</Field>}
          <Field label="Valid until" required hint="The date on the certificate.">{(x) => <Input id={x.id} aria-describedby={x.describedBy} type="date" required value={cal.dueOn} onChange={(e) => setCal({ ...cal, dueOn: e.target.value })} />}</Field>
        </form> : null}
      </Dialog>
      <Dialog open={!!out} onClose={() => setOut(null)} title={out ? `Take ${out.i.name} out of use?` : ''} actions={<><Button onClick={() => setOut(null)}>Cancel</Button><Button variant="danger" loading={busy} disabled={(out?.reason.trim().length ?? 0) < 5} onClick={() => { const o = out!; void run(() => api(fetcher, 'POST', `/v1/field/instruments/${o.i.id}/retire`, { reason: o.reason.trim() }), 'Instrument taken out of use.').then((ok) => { if (ok) setOut(null); }); }}>Take out of use</Button></>}>
        {out ? <div style={{ display: 'grid', gap: 12 }}><p style={{ margin: 0, color: 'var(--tp-color-text-secondary)' }}>It can no longer be chosen for a reading. Readings already made with it, and its certificates, stay.</p>
          <Field label="Why" required hint="At least 5 characters, for example lost, broken or replaced.">{(x) => <Input id={x.id} aria-describedby={x.describedBy} value={out.reason} maxLength={500} onChange={(e) => setOut({ ...out, reason: e.target.value })} />}</Field></div> : null}
      </Dialog>
    </div>
  );
}
