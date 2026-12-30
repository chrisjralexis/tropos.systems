// C.9E.1 Edge & Connectivity (ADR-0010 Consequences). Four facts are shown SEPARATELY and never merged into one
// "status": gateway connectivity, equipment communication, telemetry freshness, and observed energy. A missing value is
// "—", never zero. Approving a gateway means comparing the fingerprint it displays; the enrolment code is shown once.
// Read-only acquisition: nothing on this page can send a command to a gateway or to equipment.
//
// C.10.3A: a fact is shown with the moment it was true. While a gateway is out of contact, what it said about its
// equipment is the last thing heard, not the present state; a value that is too old is not called instantaneous; and
// equipment read from the simulator says so beside its name.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { GATEWAY_QUESTIONS } from '@tropos/shared';
import { AskEvidence, Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, Notice, ProvenanceTag, Select, Skeleton, fmtAge, fmtDate, type EvidenceAnswer, type Tone } from '@tropos/ui-web';
import { healthState, lossFigure, outOfDate, refusal, type HealthReport, type HealthState } from './edge-health';

type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
type Site = { id: string; tenantId: string; name: string };
type Gateway = { id: string; tenantId: string; energySiteId: string; siteName: string | null; name: string; status: string; configRevision: number; pollSeconds: number;
  agentVersion: string | null; lastSeenAt: string | null; connectivity: 'never_connected' | 'online' | 'offline'; lastHealth: { queueDepth?: number; oldestUnacknowledgedAt?: string | null } | null; healthReport?: HealthReport; revokeReason: string | null };
type Detail = { gateway: Gateway; keys: { fingerprint: string; status: string; submittedAt: string }[]; enrolmentCodes: { state: string; expiresAt: string }[];
  mappings: { id: string; deviceId: string; device: string; profile: string; host: string; port: number; unitId: number; communication: { ok: boolean; at: string; error: string | null } | null; lastObservedAt: string | null; lastGoodAt: string | null }[];
  dataLoss: { from: string; to: string; observations: number; reason: string }[]; queueDamage?: { at: string; recovered: number; reportedAt: string }[]; batches: { count: number; lastReceivedAt: string | null };
  signals: { signal: string; detail: { observations?: number; reasons?: string[]; equipment?: string[]; count?: number; queueDepth?: number | null; refusedObservations?: number; damagedQueues?: number; reason?: string | null }; openedAt: string; resolvedAt: string | null }[] };
/** What each communication problem means and what to look at. Never a statement about the condition of the equipment. */
const SIGNAL: Record<string, { title: string; look: string }> = {
  offline: { title: 'No contact with the gateway', look: 'Check its power and internet connection. A gateway that still runs keeps readings in its own storage and sends them when it is back. That storage is limited: in a long outage the oldest readings are lost, and a storage failure can lose more. The gateway reports the losses it could count.' },
  telemetry_stale: { title: 'In contact, but no reading accepted', look: 'Check the equipment communication below, and whether readings are being rejected.' },
  equipment_unreachable: { title: 'Some equipment does not answer', look: 'Check the local address, unit id and cabling of the equipment marked below.' },
  deliveries_rejected: { title: 'Readings were rejected', look: 'Usually the mapping, the profile or the gateway clock.' },
  queue_backlog: { title: 'Readings are waiting on the gateway', look: 'It is in contact but is not clearing its backlog.' },
  health_refused: { title: 'Its health reports are refused', look: 'What is known about its queue and equipment is no longer current.' },
  health_missing: { title: 'No health report arrives', look: 'What is known about its queue and equipment is no longer current. Look at the output of the agent on the gateway.' },
  data_loss: { title: 'The gateway reported lost readings', look: 'What is known is listed under reported data loss. It is never filled in.' },
};
type Obs = { data: { deviceId: string; parameter: string; value: number | null; unit: string; quality: string; observedAt: string; stale: boolean }[];
  counters: { deviceId: string; observedKwh: number; resets: number; gaps: number; intervals: unknown[] }[]; basis: string };
const STATUS_TONE: Record<string, Tone> = { pending: 'neutral', awaiting_approval: 'warn', active: 'ok', revoked: 'danger', decommissioned: 'neutral' };
const CONN: Record<Gateway['connectivity'], { label: string; tone: Tone }> = { online: { label: 'Online', tone: 'ok' }, offline: { label: 'Offline', tone: 'danger' }, never_connected: { label: 'Never connected', tone: 'neutral' } };
const words = (s: string) => s.replace(/_/g, ' ');
const REPORT: Record<HealthState, { label: string; tone: Tone }> = { current: { label: 'Accepted', tone: 'ok' }, refused: { label: 'Refused', tone: 'warn' }, overdue: { label: 'Overdue', tone: 'warn' },
  unreachable: { label: 'Not known now', tone: 'neutral' }, none: { label: 'None received', tone: 'neutral' } };
/** Where a fact comes from when it is not present: the last contact, or the last report that was accepted. */
const asOf = (s: HealthState) => (s === 'refused' || s === 'overdue' ? 'in the last accepted report' : 'at the last contact');

async function api<T>(f: Fetcher, method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const r = await f(path, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message ?? `request failed (${r.status})`);
  return j as T;
}

export function EdgeWorkspace({ fetcher, sites, canWrite, toast }: { fetcher: Fetcher; sites: Site[]; canWrite: (tenantId: string) => boolean; toast: (m: string, tone?: string) => void }) {
  const [rows, setRows] = useState<Gateway[] | null>(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // the open gateway is read again whenever the list is
  const [created, setCreated] = useState<{ code: string; expiresAt: string; gateway: string } | null>(null);
  const load = useCallback(async () => { try { setErr(''); setRows((await api<{ data: Gateway[] }>(fetcher, 'GET', '/v1/edge/gateways')).data); setTick((n) => n + 1); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } }, [fetcher]);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 15_000); return () => clearInterval(t); }, [load]); // gateways enrol and report on their own
  const writable = sites.filter((s) => canWrite(s.tenantId));
  const [f, setF] = useState({ siteId: '', name: '' });
  const create = async () => {
    const site = sites.find((s) => s.id === f.siteId);
    if (!site) return;
    try {
      const r = await api<{ gateway: Gateway; enrolmentCode: string; expiresAt: string }>(fetcher, 'POST', '/v1/edge/gateways', { tenantId: site.tenantId, energySiteId: site.id, name: f.name.trim() });
      setCreated({ code: r.enrolmentCode, expiresAt: r.expiresAt, gateway: r.gateway.name }); setF({ siteId: '', name: '' }); await load();
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'warn'); }
  };
  return (
    <div className="tp-root" style={{ display: 'grid', gap: 12, marginTop: 12 }}>
      <Notice tone="info" title="Read-only acquisition">Gateways read equipment registers and report them. Nothing here can control equipment, change setpoints or update a gateway remotely. Only the synthetic simulator profile exists; real equipment needs a verified profile first.</Notice>
      {created ? (
        <Notice tone="warn" title={`Enrolment code for ${created.gateway} — shown once`} role="alert">
          <p style={{ fontFamily: 'var(--tp-font-mono)', fontSize: 18, margin: '4px 0' }}>{created.code}</p>
          <p>Enter it on the gateway before {fmtDate(created.expiresAt, { time: true })}. It is single-use and stored only as a hash; issue a new one if it is lost.</p>
          <Button size="sm" onClick={() => { setCreated(null); void load(); }}>I have recorded it</Button>
        </Notice>
      ) : null}
      <Card title="Gateways" actions={<Button size="sm" onClick={() => void load()}>Refresh</Button>}>
        {err ? <ErrorState detail={err} onRetry={() => void load()} /> : rows == null ? <Skeleton height={80} /> : (
          <DataTable rows={rows} rowKey={(g) => g.id} caption="Edge gateways of the installations you can see" empty="No gateways yet."
            columns={[
              { id: 'name', header: 'Gateway', cell: (g) => <><strong>{g.name}</strong><br /><span style={{ color: 'var(--tp-color-text-muted)' }}>{g.siteName ?? '—'}</span></> },
              { id: 'status', header: 'Status', cell: (g) => <Badge tone={STATUS_TONE[g.status] ?? 'neutral'}>{words(g.status)}</Badge> },
              { id: 'conn', header: 'Gateway connectivity', cell: (g) => <><Badge tone={CONN[g.connectivity].tone} dot>{CONN[g.connectivity].label}</Badge>{g.lastSeenAt ? <span style={{ color: 'var(--tp-color-text-muted)' }}> · {fmtAge(g.lastSeenAt)}</span> : null}
                {g.status === 'active' && ['refused', 'overdue'].includes(healthState(g)) ? <><br /><Badge tone="warn">{healthState(g) === 'refused' ? 'Health report refused' : 'No recent health report'}</Badge></> : null}</> },
              { id: 'queue', header: 'Queued on gateway', numeric: true, cell: (g) => (g.lastHealth?.queueDepth == null ? '—' : <>{g.lastHealth.queueDepth}{healthState(g) === 'current' ? null : <Then> {asOf(healthState(g))}</Then>}</>) },
              { id: 'agent', header: 'Agent', cell: (g) => g.agentVersion ?? '—' },
              { id: 'open', header: '', cell: (g) => <Button size="sm" onClick={() => setOpen(open === g.id ? null : g.id)}>{open === g.id ? 'Close' : 'Details'}</Button> },
            ]} />
        )}
      </Card>
      {open ? <GatewayDetail key={open} id={open} tick={tick} fetcher={fetcher} canWrite={canWrite} toast={toast} onChanged={() => void load()} /> : null}
      {writable.length ? (
        <Card title="Add a gateway" subtitle="One gateway belongs to one installation. Its organisation and installation can never change.">
          <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            <Field label="Installation">{(i) => <Select id={i.id} value={f.siteId} onChange={(e) => setF({ ...f, siteId: e.target.value })}><option value="">—</option>{writable.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
            <Field label="Gateway name">{(i) => <Input id={i.id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
          </div>
          <Button variant="primary" style={{ marginTop: 12 }} disabled={!f.siteId || !f.name.trim()} onClick={() => void create()}>Create gateway and enrolment code</Button>
        </Card>
      ) : null}
    </div>
  );
}

const Then = ({ children }: { children: ReactNode }) => <span style={{ color: 'var(--tp-color-text-muted)', fontSize: 12.5 }}>{children}</span>;

function GatewayDetail({ id, tick, fetcher, canWrite, toast, onChanged }: { id: string; tick: number; fetcher: Fetcher; canWrite: (tenantId: string) => boolean; toast: (m: string, tone?: string) => void; onChanged: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [obs, setObs] = useState<Obs | null>(null);
  const [err, setErr] = useState('');
  const [devices, setDevices] = useState<{ id: string; kind: string; serial: string | null }[]>([]);
  const [profiles, setProfiles] = useState<{ ref: string; verification: string; manufacturer: string; model: string }[]>([]);
  const [fp, setFp] = useState('');
  const [reason, setReason] = useState('');
  const [m, setM] = useState({ deviceId: '', profile: '', host: '', port: '502', unitId: '1' });
  const load = useCallback(async () => {
    try {
      setErr('');
      const det = await api<Detail>(fetcher, 'GET', `/v1/edge/gateways/${id}`);
      setD(det);
      setObs(await api<Obs>(fetcher, 'GET', `/v1/edge/observations?energySiteId=${encodeURIComponent(det.gateway.energySiteId)}`));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, [fetcher, id]);
  useEffect(() => { void load(); }, [load, tick]);
  // The choices of the mapping form change rarely: read once, not with every refresh.
  const siteId = d?.gateway.energySiteId;
  useEffect(() => {
    if (!siteId) return;
    void Promise.all([api<{ data: typeof devices }>(fetcher, 'GET', `/v1/energy/devices?energySiteId=${encodeURIComponent(siteId)}`), api<{ data: typeof profiles }>(fetcher, 'GET', '/v1/edge/profiles')])
      .then(([x, y]) => { setDevices(x.data); setProfiles(y.data); }).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [fetcher, siteId]);
  if (err) return <ErrorState detail={err} onRetry={() => void load()} />;
  if (!d) return <Skeleton height={120} />;
  const g = d.gateway;
  const write = canWrite(g.tenantId) && !['revoked', 'decommissioned'].includes(g.status);
  const pending = d.keys.find((k) => k.status === 'pending');
  const act = async (path: string, body: unknown, msg: string) => { try { await api(fetcher, 'POST', `/v1/edge/gateways/${id}/${path}`, body); toast(msg); await load(); onChanged(); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'warn'); } };
  const offline = g.connectivity === 'offline' && g.status === 'active';
  // What the gateway says about its queue and equipment is present only while its reports are accepted.
  const report = healthState(g), present = g.status === 'active' && report === 'current', hr = g.healthReport, damages = d.queueDamage ?? [];
  const loss = lossFigure(d.dataLoss.reduce((n, l) => n + l.observations, 0), d.dataLoss.length, damages.length);
  const latest = (dev: string, p: string) => obs?.data.filter((o) => o.deviceId === dev && o.parameter === p).at(-1);
  return (
    <Card title={`${g.name} · ${g.siteName ?? '—'}`} subtitle={`Configuration revision ${g.configRevision} · poll every ${g.pollSeconds} s · ${d.batches.count} batch${d.batches.count === 1 ? '' : 'es'} received`}>
      {g.status === 'awaiting_approval' && pending ? (
        <Notice tone="warn" title="A key is waiting for approval">
          <p>Read the fingerprint shown on the gateway itself and type it here. Approve only if it matches; anything else could be another device.</p>
          {write ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <Field label="Fingerprint shown on the gateway">{(i) => <Input id={i.id} value={fp} onChange={(e) => setFp(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" style={{ fontFamily: 'var(--tp-font-mono)', minWidth: 320 }} />}</Field>
            <Button variant="primary" disabled={!/^([0-9A-Fa-f]{4}-){7}[0-9A-Fa-f]{4}$/.test(fp.trim())} onClick={() => void act('approve', { fingerprint: fp.trim() }, 'Gateway approved.')}>Approve gateway</Button>
          </div> : null}
        </Notice>
      ) : null}
      {g.status === 'revoked' || g.status === 'decommissioned' ? <Notice tone="danger" title={`Gateway ${g.status}`}>{g.revokeReason ?? '—'}</Notice> : null}
      {/* Contact is judged now, on this page; the monitoring signal of the same name follows within minutes. */}
      {offline ? (
        <Notice tone="danger" title={`No contact with the gateway since ${fmtDate(g.lastSeenAt, { time: true })}`}>
          Everything below is what it last reported. {SIGNAL.offline!.look}
        </Notice>
      ) : null}
      {g.status === 'active' && report === 'refused' ? (
        <Notice tone="warn" title="Tropos Core refuses this gateway’s health report">
          <p>Last refused {fmtAge(hr!.refusedAt!)}, because {refusal(hr!.refusedReason).why}. {refusal(hr!.refusedReason).todo}</p>
          <p style={{ marginBottom: 0 }}>{hr!.acceptedAt ? `What is shown below about its queue and equipment is from the last accepted report, ${fmtDate(hr!.acceptedAt, { time: true })}.` : 'No report has been accepted yet, so its queue and equipment are not known.'} The gateway keeps its records of lost readings and sends them again. Readings are accepted separately.</p>
        </Notice>
      ) : null}
      {g.status === 'active' && report === 'overdue' ? (
        <Notice tone="warn" title={hr?.acceptedAt ? `In contact, but no health report accepted since ${fmtDate(hr.acceptedAt, { time: true })}` : 'In contact, but no health report has been accepted'}>
          <p style={{ marginBottom: hr?.acceptedAt ? undefined : 0 }}>No recent report has arrived. Tropos Core cannot see why: look at the output of the agent on the gateway.{hr?.refusedAt && (!hr.acceptedAt || hr.refusedAt > hr.acceptedAt) ? ` The last one that arrived was refused on ${fmtDate(hr.refusedAt, { time: true })}, because ${refusal(hr.refusedReason).why}.` : ''}</p>
          {hr?.acceptedAt ? <p style={{ marginBottom: 0 }}>What is shown below about its queue and equipment is from the last accepted report.</p> : null}
        </Notice>
      ) : null}
      {/* Contact and the health reports are judged on this page (above), at once; their signals are in the list below. */}
      {d.signals.filter((x) => !x.resolvedAt && !['offline', 'health_refused', 'health_missing'].includes(x.signal)).map((x) => (
        <Notice key={x.signal} tone={x.signal === 'data_loss' ? 'danger' : 'warn'} title={`${SIGNAL[x.signal]?.title ?? words(x.signal)} · since ${fmtDate(x.openedAt, { time: true })}`}>
          {x.detail.observations != null ? `${x.detail.observations} readings. ` : ''}{x.detail.damagedQueues ? 'Its storage failed, and an unknown number of readings was lost. ' : ''}{x.detail.reasons?.length ? `Reason: ${x.detail.reasons.join('; ')}. ` : ''}{SIGNAL[x.signal]?.look ?? ''}
        </Notice>
      ))}
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', margin: '8px 0' }}>
        <Fact label="Gateway connectivity" value={<Badge tone={CONN[g.connectivity].tone} dot>{CONN[g.connectivity].label}</Badge>} note={g.lastSeenAt ? `last contact ${fmtAge(g.lastSeenAt)}` : 'no contact yet'} />
        <Fact label="Queued on the gateway" value={g.lastHealth?.queueDepth == null ? '—' : String(g.lastHealth.queueDepth)} note={`${g.lastHealth?.oldestUnacknowledgedAt ? `oldest ${fmtAge(g.lastHealth.oldestUnacknowledgedAt)}` : g.lastHealth ? 'nothing waiting' : '—'}${g.lastHealth && !present ? ` · ${asOf(report)}` : ''}`} />
        <Fact label="Health report" value={<Badge tone={g.status === 'active' ? REPORT[report].tone : 'neutral'}>{g.status === 'active' || report === 'none' ? REPORT[report].label : 'Not known now'}</Badge>} note={report === 'refused' ? `refused ${fmtAge(hr!.refusedAt!)}` : hr?.acceptedAt ? `last accepted ${fmtAge(hr.acceptedAt)}` : 'none accepted yet'} />
        <Fact label="Reported data loss" value={loss.value} note={loss.note} />
        <Fact label="Key" value={d.keys.find((k) => k.status === 'approved')?.fingerprint.slice(0, 19) ?? '—'} note={d.keys.find((k) => k.status === 'approved') ? 'approved' : 'no approved key'} />
      </div>
      <AskEvidence key={id} title="Ask about this gateway" intro="When it last delivered, and where readings are missing. About the gateway and its data, not about the plant." questions={GATEWAY_QUESTIONS} failed={(e) => (e instanceof Error ? e.message : String(e))}
        ask={(question) => api<EvidenceAnswer>(fetcher, 'POST', `/v1/intelligence/evidence/edge.gateway:${id}/ask`, { question })} />
      <h3 style={{ margin: '12px 0 4px' }}>Equipment</h3>
      {!d.mappings.length ? <EmptyState title="No equipment mapped">Map registered equipment of this installation to a verified profile.</EmptyState> : (
        <DataTable rows={d.mappings} rowKey={(x) => x.id} caption="Mapped equipment: communication, freshness and observed values are separate facts"
          columns={[
            { id: 'dev', header: 'Equipment', cell: (x) => <>{x.device}{x.profile.startsWith('synthetic.') ? <> <ProvenanceTag source="simulated" /><br /><Then>A simulator, not real equipment</Then></> : null}<br /><span style={{ color: 'var(--tp-color-text-muted)', fontFamily: 'var(--tp-font-mono)', fontSize: 12 }}>{x.profile} · {x.host}:{x.port} · unit {x.unitId}</span></> },
            { id: 'comm', header: 'Equipment communication', cell: (x) => (!x.communication ? <><Badge tone="neutral">Not reported</Badge></>
              : !present ? <><Badge tone="neutral">Not known now</Badge><br /><Then>{x.communication.ok ? 'Answered' : 'Did not answer'} {asOf(report)}</Then></>
              : <Badge tone={x.communication.ok ? 'ok' : 'danger'}>{x.communication.ok ? 'Answered last poll' : `No answer: ${x.communication.error ?? '—'}`}</Badge>) },
            { id: 'fresh', header: 'Telemetry freshness', cell: (x) => { const old = !!x.lastGoodAt && outOfDate(x.lastGoodAt, g.pollSeconds);
              return !x.lastGoodAt ? <Badge tone="neutral">No reading received</Badge> : <><Badge tone={old ? 'warn' : offline ? 'neutral' : 'ok'}>{old ? 'Out of date' : offline ? 'Last known' : 'Current'}</Badge><br /><Then>last good value {fmtAge(x.lastGoodAt)}</Then></>; } },
            { id: 'p', header: 'AC power, latest reading', numeric: true, cell: (x) => { const o = latest(x.deviceId, 'ac_active_power'); return o?.value == null ? '—' : <>{o.value} {o.unit}{offline || outOfDate(o.observedAt, g.pollSeconds) ? <><br /><Then>{fmtAge(o.observedAt)}, not the present output</Then></> : null}</>; } },
            { id: 'e', header: 'Observed energy, last 24 h', numeric: true, cell: (x) => { const c = obs?.counters.find((k) => k.deviceId === x.deviceId); return !c || !c.intervals.length ? '—' : `${c.observedKwh} kWh${c.resets ? ` · ${c.resets} counter reset${c.resets === 1 ? '' : 's'} not counted` : ''}${c.gaps ? ` · ${c.gaps} gap${c.gaps === 1 ? '' : 's'}` : ''}`; } },
            ...(write ? [{ id: 'rm', header: '', cell: (x: Detail['mappings'][number]) => <Button size="sm" onClick={() => void act(`mappings/${x.id}/remove`, {}, 'Mapping removed.')}>Remove</Button> }] : []),
          ]} />
      )}
      {obs ? <p style={{ color: 'var(--tp-color-text-muted)', fontSize: 13 }}>{obs.basis}</p> : null}
      {write ? (
        <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', alignItems: 'end' }}>
          <Field label="Equipment">{(i) => <Select id={i.id} value={m.deviceId} onChange={(e) => setM({ ...m, deviceId: e.target.value })}><option value="">—</option>{devices.map((x) => <option key={x.id} value={x.id}>{words(x.kind)} {x.serial ?? ''}</option>)}</Select>}</Field>
          <Field label="Profile">{(i) => <Select id={i.id} value={m.profile} onChange={(e) => setM({ ...m, profile: e.target.value })}><option value="">—</option>{profiles.map((p) => <option key={p.ref} value={p.ref}>{p.ref} ({words(p.verification)})</option>)}</Select>}</Field>
          <Field label="Local address">{(i) => <Input id={i.id} value={m.host} onChange={(e) => setM({ ...m, host: e.target.value })} placeholder="192.168.1.20" />}</Field>
          <Field label="Port">{(i) => <Input id={i.id} inputMode="numeric" value={m.port} onChange={(e) => setM({ ...m, port: e.target.value })} />}</Field>
          <Field label="Unit id">{(i) => <Input id={i.id} inputMode="numeric" value={m.unitId} onChange={(e) => setM({ ...m, unitId: e.target.value })} />}</Field>
          <Button disabled={!m.deviceId || !m.profile || !m.host} onClick={() => void act('mappings', { deviceId: m.deviceId, profile: m.profile, host: m.host.trim(), port: Number(m.port), unitId: Number(m.unitId) }, 'Equipment mapped; the gateway picks it up at its next configuration pull.')}>Map equipment</Button>
          <span style={{ gridColumn: '1 / -1' }}><Then>The local address is one of the private network at the installation.</Then></span>
        </div>
      ) : null}
      {d.signals.length ? (
        <>
          <h3 style={{ margin: '12px 0 4px' }}>Problems noticed</h3>
          <DataTable rows={d.signals} rowKey={(x) => `${x.signal}-${x.openedAt}`} caption="The latest 20. Tropos looks every five minutes, and the operator is alerted once when a problem begins and once when it is over"
            columns={[
              { id: 'what', header: 'Problem', cell: (x) => <>{SIGNAL[x.signal]?.title ?? words(x.signal)}{x.signal === 'health_refused' ? <><br /><Then>Because {refusal(x.detail.reason ?? null).why}</Then></> : null}</> },
              { id: 'from', header: 'Noticed', cell: (x) => fmtDate(x.openedAt, { time: true }) },
              { id: 'to', header: 'Over', cell: (x) => (x.resolvedAt ? fmtDate(x.resolvedAt, { time: true }) : <Badge tone="warn">Not over</Badge>) },
            ]} />
        </>
      ) : null}
      {d.dataLoss.length || damages.length ? <><h3 style={{ margin: '12px 0 4px' }}>Reported data loss</h3><ul>
        {damages.map((x) => <li key={x.at}>An unknown number of observations: the gateway’s storage was damaged. Noticed {fmtDate(x.at, { time: true })}; {x.recovered === 0 ? 'none of the waiting ones' : `${x.recovered} of the waiting ones`} could be saved.</li>)}
        {d.dataLoss.map((l, i) => <li key={i}>{l.observations} observations from {fmtDate(l.from, { time: true })} to {fmtDate(l.to, { time: true })} ({words(l.reason)})</li>)}</ul></> : null}
      {write ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 12 }}>
          {['pending', 'active'].includes(g.status) ? <Button onClick={() => void (async () => { try { const r = await api<{ enrolmentCode: string; expiresAt: string }>(fetcher, 'POST', `/v1/edge/gateways/${id}/enrolment-code`); toast(`New enrolment code (shown once): ${r.enrolmentCode}`); await load(); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'warn'); } })()}>{g.status === 'active' ? 'Rotate key (new code)' : 'New enrolment code'}</Button> : null}
          <Field label="Reason to revoke">{(i) => <Input id={i.id} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
          <Button variant="danger" disabled={reason.trim().length < 5} onClick={() => void act('revoke', { reason: reason.trim() }, 'Gateway revoked; it can no longer send data.')}>Revoke gateway</Button>
        </div>
      ) : null}
    </Card>
  );
}

function Fact({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return <div style={{ border: '1px solid var(--tp-color-line)', borderRadius: 'var(--tp-radius-md)', padding: 10 }}><div style={{ fontSize: 12, color: 'var(--tp-color-text-muted)' }}>{label}</div><div style={{ fontWeight: 600, margin: '4px 0' }}>{value}</div><div style={{ fontSize: 12, color: 'var(--tp-color-text-muted)' }}>{note}</div></div>;
}
