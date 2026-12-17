// C.9.6.3 (B34): portfolio maintenance and due-date management. Attention queue (which facilities need someone now,
// and why), due-date indicators computed from recorded data only, and the work list with server-side filters. These
// are operational due dates, not contractual service levels. Every figure comes from the API, which limits it to the
// facilities this person may read.
import { useEffect, useRef, useState } from 'react';
import { Badge, Card, DataTable, EmptyState, ErrorState, MetricCard, MetricGrid, Notice, Select, Skeleton, type Tone } from '@tropos/ui-web';

type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
type Due = 'overdue' | 'due_soon' | 'on_track' | 'no_due_date' | 'completed_on_time' | 'completed_late' | 'completed_no_due_date' | 'completed_date_unknown' | 'cancelled';
type WO = { id: string; organisation: string; siteId: string; siteName: string; synthetic: boolean; kind: string; title: string; state: string; device: string | null;
  alarm: { severity: string; message: string } | null; findingId: string | null; severity: string | null; severitySource: string | null; assignee: { id: string; name: string | null } | null;
  dueOn: string | null; createdOn: string; completedOn: string | null; dueStatus: Due; daysOverdue: number | null; daysOutstanding: number | null; daysToResolve: number | null; customerAck: string | null };
type Data = { label: string; basis: string;
  summary: { open: number; scheduled: number; inProgress: number; overdue: number; dueSoon: number; noDueDate: number; corrective: number; preventive: number; completed: number;
    completedOnTimePct: number | null; completedWithDueDate: number; completedDateUnknown: number; medianDaysOutstanding: number | null; medianDaysToResolve: number | null; openFindings: number };
  attention: { siteId: string; siteName: string; organisation: string; planned: boolean; synthetic: boolean; overdue: number; dueSoon: number; active: number; openAlarms: { critical: number; major: number; minor: number }; openFindings: number; reasons: string[] }[];
  recurring: { siteId: string; siteName: string; deviceId: string; device: string; deviceModel: string; count: number; firstCreatedOn: string; lastCreatedOn: string }[]; recurringWindowDays: number;
  modelFamilies?: { deviceModel: string; units: number; workOrders: number; sites: number }[];
  windows?: { outstanding: string; recurrence: { from: string; to: string; basis: string }; completion: { from: string; to: string | null; basis: string } };
  filters: { organisations: { id: string; name: string }[]; portfolios: string[]; sites: { id: string; name: string }[]; assignees: { id: string; name: string | null }[] };
  workOrders: WO[]; total: number; page: number; pageSize: number };

export const DUE: Record<Due, { label: string; tone: Tone }> = {
  overdue: { label: 'Overdue', tone: 'danger' }, due_soon: { label: 'Due soon', tone: 'warn' }, on_track: { label: 'On track', tone: 'ok' }, no_due_date: { label: 'No due date', tone: 'neutral' },
  completed_on_time: { label: 'Done on time', tone: 'ok' }, completed_late: { label: 'Done late', tone: 'warn' }, completed_no_due_date: { label: 'Done', tone: 'neutral' },
  completed_date_unknown: { label: 'Done (time not recorded)', tone: 'neutral' }, cancelled: { label: 'Cancelled', tone: 'neutral' },
};
const STATE: Record<string, string> = { open: 'Open', scheduled: 'Scheduled', in_progress: 'In progress', done: 'Done', cancelled: 'Cancelled' };
const KIND: Record<string, string> = { corrective: 'Corrective', preventive: 'Preventive', inspection: 'Inspection', thermal_drone: 'Thermal drone', power_quality: 'Power quality', commissioning: 'Commissioning' };
const SEV_TONE: Record<string, Tone> = { critical: 'danger', major: 'warn', minor: 'info', observation: 'neutral', info: 'neutral' };
const when = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');
const n = (v: number | null, unit = '') => (v == null ? '—' : `${Number.isInteger(v) ? v : v.toFixed(1)}${unit}`);

type Filters = { organisation: string; site: string; kind: string; state: string; due: string; assignee: string; severity: string; sort: string; page: number };
const EMPTY: Filters = { organisation: '', site: '', kind: '', state: 'active', due: '', assignee: '', severity: '', sort: 'due', page: 0 };

/** Filters live in the hash (#/maintenance?…) so a reload, a shared link and Back keep them. */
const readFilters = (): Filters => {
  const qs = new URLSearchParams(location.hash.split('?')[1] ?? '');
  return { ...EMPTY, ...Object.fromEntries([...qs.entries()].filter(([k]) => k in EMPTY)), page: Number(qs.get('page') ?? 0) || 0 } as Filters;
};
const writeFilters = (f: Filters) => {
  const qs = new URLSearchParams(Object.entries(f).filter(([k, v]) => v !== '' && !(k === 'page' && v === 0) && !(k === 'state' && v === 'active') && !(k === 'sort' && v === 'due')).map(([k, v]) => [k, String(v)]));
  history.replaceState(null, '', `#/maintenance${qs.size ? `?${qs}` : ''}`);
};

export function MaintenanceWorkspace({ fetcher }: { fetcher: Fetcher }) {
  const [f, setF] = useState<Filters>(readFilters);
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const gen = useRef(0);
  const set = (patch: Partial<Filters>) => setF((x) => { const next = { ...x, ...patch, page: 'page' in patch ? patch.page! : 0 }; writeFilters(next); return next; });
  useEffect(() => {
    const g = ++gen.current;
    const qs = new URLSearchParams({ sort: f.sort, page: String(f.page), pageSize: '25', ...(f.organisation ? { tenantId: f.organisation } : {}), ...(f.site ? { siteId: f.site } : {}),
      ...(f.kind ? { kind: f.kind } : {}), ...(f.state ? { state: f.state } : {}), ...(f.due ? { due: f.due } : {}), ...(f.assignee ? { assignee: f.assignee } : {}), ...(f.severity ? { severity: f.severity } : {}) });
    setErr('');
    fetcher(`/v1/energy/maintenance/portfolio?${qs}`).then(async (r) => {
      if (g !== gen.current) return;
      if (!r.ok) { setErr(r.status === 403 ? 'Your role does not include maintenance work.' : `Maintenance is unavailable (${r.status}).`); return; }
      setD(await r.json() as Data);
    }).catch(() => { if (g === gen.current) setErr('Maintenance is unavailable right now.'); });
  }, [JSON.stringify(f)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { gen.current++; }, []);

  if (err) return <Card title="Maintenance"><ErrorState detail={err} onRetry={() => setF({ ...f })} /></Card>;
  if (!d) return <Card title="Maintenance"><Skeleton height={20} width="40%" /><div style={{ height: 8 }} /><Skeleton /></Card>;
  const s = d.summary;
  const pages = Math.max(1, Math.ceil(d.total / d.pageSize));
  return (
    <div className="tp-root tp-stack" style={{ marginTop: 12 }}>
      <Notice tone="info" title={d.label}>{d.basis}{d.windows ? <> Outstanding: {d.windows.outstanding} Completed figures: {d.windows.completion.basis}</> : null}</Notice>
      <MetricGrid label="Maintenance indicators">
        <MetricCard label="Overdue" value={s.overdue} note="active work past its recorded due date" />
        <MetricCard label={`Due in 7 days`} value={s.dueSoon} />
        <MetricCard label="Open · scheduled · in progress" value={`${s.open} · ${s.scheduled} · ${s.inProgress}`} note={`${s.corrective} corrective, ${s.preventive} planned or inspection`} />
        <MetricCard label="Done on time" value={s.completedOnTimePct == null ? null : `${n(s.completedOnTimePct)}%`} note={s.completedWithDueDate ? `of ${s.completedWithDueDate} completed with a due date and a recorded completion time${s.completedDateUnknown ? `; ${s.completedDateUnknown} without a recorded completion time not counted` : ''}` : 'no completed work with a due date and completion time yet'} />
        <MetricCard label="Median days outstanding" value={n(s.medianDaysOutstanding)} note="active work, since it was raised" />
        <MetricCard label="Median days to resolve" value={n(s.medianDaysToResolve)} note="completed work, raised to completed" />
      </MetricGrid>

      <Card title="Needs attention" subtitle="Facilities with overdue work, open critical or major alarms or findings, or work due within 7 days — most urgent first.">
        {d.attention.length ? (
          <DataTable rows={d.attention} rowKey={(a) => a.siteId} caption="Facilities needing attention"
            columns={[
              { id: 'site', header: 'Facility', cell: (a) => <a href={`#/site/${a.siteId}/maintenance`}>{a.siteName}</a> },
              { id: 'org', header: 'Organisation', cell: (a) => a.organisation },
              { id: 'why', header: 'Why', cell: (a) => a.reasons.join(' · ') },
              { id: 'overdue', header: 'Overdue', cell: (a) => (a.overdue ? <Badge tone="danger">{a.overdue}</Badge> : '0'), numeric: true },
              { id: 'alarms', header: 'Open alarms (crit/maj)', cell: (a) => `${a.openAlarms.critical}/${a.openAlarms.major}`, numeric: true },
              { id: 'findings', header: 'Open findings', cell: (a) => a.openFindings, numeric: true },
            ]} />
        ) : <EmptyState title="Nothing needs attention">No overdue work, open critical or major alarms or findings, or work due within 7 days.</EmptyState>}
      </Card>

      <Card title="Work" subtitle={`${d.total} matching · sorted by ${f.sort === 'due' ? 'due date' : f.sort}`}>
        <div className="tp-form-grid" role="group" aria-label="Filter work" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', marginBottom: 12 }}>
          <label>Organisation<Select value={f.organisation} onChange={(e) => set({ organisation: e.target.value, site: '' })}><option value="">All</option>{d.filters.organisations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></label>
          <label>Facility<Select value={f.site} onChange={(e) => set({ site: e.target.value })}><option value="">All</option>{d.filters.sites.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></label>
          <label>Status<Select value={f.state} onChange={(e) => set({ state: e.target.value })}><option value="active">Not finished</option><option value="">All</option>{Object.entries(STATE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></label>
          <label>Due<Select value={f.due} onChange={(e) => set({ due: e.target.value })}><option value="">Any</option><option value="overdue">Overdue</option><option value="due_soon">Due in 7 days</option><option value="no_due_date">No due date</option><option value="completed_on_time">Done on time</option><option value="completed_late">Done late</option></Select></label>
          <label>Type<Select value={f.kind} onChange={(e) => set({ kind: e.target.value })}><option value="">All</option>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></label>
          <label>Assigned<Select value={f.assignee} onChange={(e) => set({ assignee: e.target.value })}><option value="">Anyone</option><option value="me">Me</option><option value="none">Unassigned</option>{d.filters.assignees.map((a) => <option key={a.id} value={a.id}>{a.name ?? a.id}</option>)}</Select></label>
          <label>Severity<Select value={f.severity} onChange={(e) => set({ severity: e.target.value })}><option value="">Any</option><option value="critical">Critical</option><option value="major">Major</option><option value="minor">Minor</option></Select></label>
          <label>Sort<Select value={f.sort} onChange={(e) => set({ sort: e.target.value })}><option value="due">Due date</option><option value="severity">Severity</option><option value="age">Longest outstanding</option><option value="site">Facility</option></Select></label>
        </div>
        {d.workOrders.length ? (
          <DataTable rows={d.workOrders} rowKey={(w) => w.id} caption="Work orders"
            columns={[
              { id: 'due', header: 'Due', cell: (w) => <><Badge tone={DUE[w.dueStatus].tone}>{DUE[w.dueStatus].label}</Badge><div className="tp-mono" style={{ fontSize: 11 }}>{when(w.dueOn)}{w.daysOverdue ? ` · ${w.daysOverdue} d late` : ''}</div></> },
              { id: 'title', header: 'Work', cell: (w) => <><a href={`#/site/${w.siteId}/maintenance`}>{w.title}</a><div style={{ fontSize: 12 }}>{KIND[w.kind] ?? w.kind}{w.device ? ` · ${w.device}` : ''}{w.alarm ? ` · from alarm: ${w.alarm.message}` : ''}</div></> },
              { id: 'site', header: 'Facility', cell: (w) => <>{w.siteName}<div style={{ fontSize: 12 }}>{w.organisation}</div></> },
              { id: 'state', header: 'Status', cell: (w) => STATE[w.state] ?? w.state },
              { id: 'sev', header: 'Severity', cell: (w) => (w.severity ? <><Badge tone={SEV_TONE[w.severity] ?? 'neutral'}>{w.severity}</Badge><div style={{ fontSize: 11 }}>from {w.severitySource}</div></> : <span title="Work orders carry no priority; severity is shown only when a linked alarm or inspection finding records one">—</span>) },
              { id: 'who', header: 'Assigned', cell: (w) => w.assignee?.name ?? (w.assignee ? w.assignee.id : <Badge tone="warn">Unassigned</Badge>) },
              { id: 'age', header: 'Days open', cell: (w) => (w.daysOutstanding ?? (w.daysToResolve != null ? `${w.daysToResolve} to resolve` : '—')), numeric: true },
            ]} />
        ) : <EmptyState title="No work matches">Change the filters to see more.</EmptyState>}
        {pages > 1 ? (
          <nav aria-label="Work pages" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
            <button type="button" className="tp-btn tp-btn--secondary" disabled={f.page === 0} onClick={() => set({ page: f.page - 1 })}>Previous</button>
            <span style={{ fontSize: 13 }}>Page {f.page + 1} of {pages}</span>
            <button type="button" className="tp-btn tp-btn--secondary" disabled={f.page + 1 >= pages} onClick={() => set({ page: f.page + 1 })}>Next</button>
          </nav>
        ) : null}
      </Card>

      {d.recurring.length ? (
        <Card title="Recurring corrective work" subtitle={`The same physical unit (by its equipment record and serial) with two or more corrective jobs created in the last ${d.recurringWindowDays} days. Identical models are not merged.`}>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{d.recurring.map((r) => <li key={r.deviceId}><a href={`#/site/${r.siteId}/maintenance`}>{r.siteName}</a> · {r.device} · {r.count} jobs ({r.firstCreatedOn} – {r.lastCreatedOn})</li>)}</ul>
        </Card>
      ) : null}
      {d.modelFamilies?.length ? (
        <Card title="Corrective work by equipment model" subtitle={`Model family view (not the same unit): corrective jobs created in the last ${d.recurringWindowDays} days on equipment of the same manufacturer and model.`}>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{d.modelFamilies.map((f) => <li key={f.deviceModel}>{f.deviceModel} · {f.workOrders} jobs on {f.units} unit{f.units === 1 ? '' : 's'} at {f.sites} facilit{f.sites === 1 ? 'y' : 'ies'}</li>)}</ul>
        </Card>
      ) : null}
      <p style={{ fontSize: 12.5, color: 'var(--tp-color-text-muted)', margin: 0 }}>To produce a customer-facing maintenance report, open the facility's Reports section and prepare a Maintenance report; it is reviewed by a second person before it is issued.</p>
    </div>
  );
}
