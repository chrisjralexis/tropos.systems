// Alarms and work orders of one facility (C.10.7: on the design system; before, the actions for an alarm stood in a second list below the first,
// and an alarm that was acknowledged or already had a job looked like one that nobody had seen). What is open stands first.
import type { ReactNode } from 'react';
import { Badge, Button, Card, Field, Input, Select, TextArea, type Tone } from '@tropos/ui-web';

const small = { margin: '3px 0 0', font: '400 12px/1.5 var(--tp-font-sans)', color: 'var(--tp-color-text-muted)', overflowWrap: 'anywhere' } as const;
const list = { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 0 } as const;
const item = { display: 'flex', gap: '6px 12px', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', padding: '10px 0' } as const;
/** A line between two rows, and none under the heading. */
const row = (i: number) => (i ? { ...item, borderTop: '1px solid var(--tp-color-line)' } : { ...item, padding: '0 0 10px' });
const wide = { flex: '1 1 260px', minWidth: 0 } as const;
const actions = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } as const;

export type AlarmRow = { id: string; severity: string; message: string; meta: string; open: boolean; acknowledged: string | null; job: { id: string; title: string } | null; acknowledge?: () => void; raise?: () => void; busy: boolean };
const SEVERITY: Record<string, Tone> = { critical: 'danger', major: 'danger', minor: 'warn', info: 'neutral' };

export function SiteAlarms({ rows, more }: { rows: AlarmRow[]; more: string | null }) {
  return (
    <div className="tp-root"><Card title="Alarms">
      {!rows.length ? <p style={{ margin: 0 }}>No alarms have been recorded.</p> : (
        <ul style={list}>{rows.map((a, i) => (
          <li key={a.id} style={row(i)}>
            <div style={wide}>
              <Badge tone={a.open ? SEVERITY[a.severity] ?? 'warn' : 'neutral'}>{a.severity}</Badge> <span>{a.message}</span>
              <p style={small}>{a.meta}{a.open && a.acknowledged ? ` · seen ${a.acknowledged}` : ''}{a.job ? ` · job: ${a.job.title}` : ''}</p>
            </div>
            {a.acknowledge || a.raise ? <span style={actions}>
              {a.acknowledge ? <Button size="sm" loading={a.busy} aria-label={`Acknowledge: ${a.message}`} onClick={a.acknowledge}>Acknowledge</Button> : null}
              {a.raise ? <Button size="sm" loading={a.busy} aria-label={`Raise work order: ${a.message}`} onClick={a.raise}>Raise work order</Button> : null}
            </span> : null}
          </li>))}</ul>)}
      {more ? <p style={{ ...small, marginTop: 12 }}>{more}</p> : null}
    </Card></div>
  );
}

export type JobRow = { id: string; title: string; state: string; meta: string; findings: string; ack: string; busy: boolean; accept?: () => void; dispute?: () => void; advance?: () => void; nextLabel: string; planHref: string };
const STATE: Record<string, Tone> = { done: 'ok', scheduled: 'info', in_progress: 'warn', cancelled: 'neutral', open: 'brand' };

export type JobForms = {
  form: string | null; busy: boolean; closing: string; draft: Record<string, string>; set: (k: string) => (e: { target: { value: string } }) => void;
  open: () => void; close: () => void; submit: () => void; submitFindings: () => void; kinds: { value: string; label: string }[]; devices: { id: string; label: string }[]; canWrite: boolean;
};

export function SiteJobs({ rows, more, forms: f }: { rows: JobRow[]; more: string | null; forms: JobForms }) {
  const field = (label: string, control: (i: { id: string }) => ReactNode) => <Field label={label}>{({ id }) => control({ id })}</Field>;
  return (
    <div className="tp-root"><Card title="Work orders">
      {!rows.length ? <p style={{ margin: 0 }}>None.</p> : (
        <ul style={list}>{rows.map((w, i) => (
          <li key={w.id} style={row(i)}>
            <div style={wide}>
              <Badge tone={STATE[w.state] ?? 'neutral'}>{w.state.replace('_', ' ')}</Badge> <span style={{ fontWeight: 500 }}>{w.title}</span>
              <p style={small}>{w.meta}</p>
              {w.findings ? <p style={{ ...small, padding: '8px 10px', background: 'var(--tp-color-card-muted)', borderRadius: 8 }}>Findings: {w.findings}</p> : null}
              {w.ack ? <p style={small}>{w.ack}</p> : null}
              {w.accept || w.advance || w.planHref ? <div style={{ ...actions, marginTop: 8 }}>
                {w.accept ? <><Button size="sm" loading={w.busy} aria-label={`Confirm work done: ${w.title}`} onClick={w.accept}>Confirm work done</Button><Button size="sm" disabled={w.busy} aria-label={`Dispute: ${w.title}`} onClick={w.dispute}>Dispute</Button></> : null}
                {w.advance ? <Button size="sm" loading={w.busy} aria-label={`${w.nextLabel}: ${w.title}`} onClick={w.advance}>{w.nextLabel}</Button> : null}
                {w.planHref ? <a className="tp-link" href={w.planHref} aria-label={`Plan a visit for ${w.title}`}>Plan a visit</a> : null}
              </div> : null}
            </div>
          </li>))}</ul>)}
      {more ? <p style={{ ...small, marginTop: 12 }}>{more}</p> : null}
      {f.form === 'findings' ? (
        <form onSubmit={(e) => { e.preventDefault(); f.submitFindings(); }} className="tp-stack" style={{ marginTop: 12 }}>
          {field(`Findings for “${f.closing}” (required to close)`, (i) => <TextArea {...i} required minLength={5} rows={3} value={f.draft.findings ?? ''} onChange={f.set('findings')} />)}
          <div style={actions}><Button type="submit" variant="primary" loading={f.busy}>Close work order</Button><Button onClick={f.close}>Cancel</Button></div>
        </form>) : null}
      {!f.canWrite ? null : f.form !== 'wo' ? <Button style={{ marginTop: 12 }} onClick={f.open}>New work order</Button> : (
        <form onSubmit={(e) => { e.preventDefault(); f.submit(); }} className="tp-stack" style={{ marginTop: 12 }}>
          {field('Type', (i) => <Select {...i} value={f.draft.woKind ?? 'inspection'} onChange={f.set('woKind')}>{f.kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select>)}
          {field('Title', (i) => <Input {...i} required minLength={3} value={f.draft.woTitle ?? ''} onChange={f.set('woTitle')} />)}
          {field('Equipment', (i) => <Select {...i} value={f.draft.woDevice ?? ''} onChange={f.set('woDevice')}><option value="">Whole site</option>{f.devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</Select>)}
          {field('Due', (i) => <Input {...i} type="date" value={f.draft.woDue ?? ''} onChange={f.set('woDue')} />)}
          <div style={actions}><Button type="submit" variant="primary" loading={f.busy}>Raise work order</Button><Button onClick={f.close}>Cancel</Button></div>
        </form>)}
    </Card></div>
  );
}
