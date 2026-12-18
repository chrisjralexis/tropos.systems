// Tropos Design System 2.0 showcase (C.9.5): every shared web component in its default, hover/focus (keyboard),
// disabled, loading, empty and error states, with synthetic example values only. Served by Operations at
// /design-system.html; linked from the Experience Centre. Not a product screen.
import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import '@fontsource/archivo/400.css';
import '@fontsource/archivo/500.css';
import '@fontsource/archivo/600.css';
import '@fontsource/archivo/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@tropos/design-tokens/tokens.css';
import '@tropos/ui-web/ui.css';
import { chart, color, control, palette, type } from '@tropos/design-tokens';
import {
  AppShell, Badge, Button, Card, ChartFrame, ConfirmDialog, DataTable, DateRange, Dialog, EmptyState, ErrorState, Field, Input, MetricCard, MetricGrid,
  Notice, PageHeader, ProvenanceTag, SearchField, Segmented, Select, Skeleton, TabPanel, Tabs, TextArea, UploadProgress, fmtDate, fmtMoney, fmtNumber, fmtQty, sumByCurrency, useToasts,
  type Column,
} from '@tropos/ui-web';

type Row = { id: string; site: string; energyKwh: number | null; amountMinor: number | null; currency: string; status: 'ok' | 'warn' | 'danger' | 'pending'; at: string };
const ROWS: Row[] = Array.from({ length: 23 }, (_, i) => ({
  id: `ex_${i + 1}`, site: ['Example site A', 'Example site B', 'Example site C'][i % 3]!, energyKwh: i % 7 === 3 ? null : Math.round((12 + i * 3.7) * 10) / 10,
  amountMinor: i % 5 === 4 ? null : 1850 + i * 412, currency: i % 6 === 5 ? 'USD' : 'XCD', status: (['ok', 'warn', 'danger', 'pending'] as const)[i % 4]!, at: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
}));
const STATUS = { ok: 'Available', warn: 'Degraded', danger: 'Faulted', pending: 'Awaiting check' } as const;
const columns: Column<Row>[] = [
  { id: 'site', header: 'Site', cell: (r) => r.site, sort: (r) => r.site },
  { id: 'at', header: 'Date', cell: (r) => fmtDate(r.at), sort: (r) => r.at },
  { id: 'energy', header: 'Energy (kWh)', cell: (r) => fmtNumber(r.energyKwh, 1), sort: (r) => r.energyKwh, numeric: true },
  { id: 'amount', header: 'Amount', cell: (r) => fmtMoney(r.amountMinor, r.currency), sort: (r) => r.amountMinor, numeric: true },
  { id: 'status', header: 'Status', cell: (r) => <Badge tone={r.status} dot>{STATUS[r.status]}</Badge> },
];

const Section = ({ id, title, children, note }: { id: string; title: string; note?: string; children: React.ReactNode }) => (
  <section id={id} style={{ marginBottom: 40 }} aria-labelledby={`${id}-h`}>
    <h2 id={`${id}-h`} style={{ fontSize: type.h2.size, lineHeight: `${type.h2.line}px`, margin: '0 0 4px' }}>{title}</h2>
    {note ? <p style={{ margin: '0 0 16px', color: color.textSecondary, maxWidth: '72ch' }}>{note}</p> : null}
    <div className="tp-stack">{children}</div>
  </section>
);
const Swatch = ({ name, value, dark }: { name: string; value: string; dark?: boolean }) => (
  <div style={{ border: `1px solid ${color.line}`, borderRadius: 12, overflow: 'hidden', background: '#fff' }}>
    <div style={{ height: 56, background: value }} aria-hidden />
    <div style={{ padding: '8px 10px', fontSize: 12 }}><strong>{name}</strong><div className="tp-mono" style={{ color: dark ? color.text : color.textMuted }}>{value}</div></div>
  </div>
);

function Bars() {
  const data = [42, 51, 38, null, 47, 55, 49];
  const max = 60;
  return (
    <svg viewBox="0 0 700 220" width="100%" role="img" aria-label="Example daily generation, kWh, 7 days; day 4 has no data">
      {[0, 20, 40, 60].map((v) => <g key={v}><line x1="40" x2="690" y1={200 - (v / max) * 180} y2={200 - (v / max) * 180} stroke={chart.grid} /><text x="32" y={204 - (v / max) * 180} fontSize="11" textAnchor="end" fill={chart.axis} fontFamily="JetBrains Mono">{v}</text></g>)}
      {data.map((v, i) => v == null
        ? <g key={i}><rect x={60 + i * 90} y={20} width={50} height={180} fill={chart.missing} /><text x={85 + i * 90} y={110} fontSize="11" textAnchor="middle" fill={chart.axis}>no data</text></g>
        : <rect key={i} x={60 + i * 90} y={200 - (v / max) * 180} width={50} height={(v / max) * 180} rx={3} fill={chart.series.generation} />)}
      {data.map((_, i) => <text key={`l${i}`} x={85 + i * 90} y={216} fontSize="11" textAnchor="middle" fill={chart.axis} fontFamily="JetBrains Mono">{`0${i + 1} Nov`}</text>)}
    </svg>
  );
}

function Showcase() {
  const [tab, setTab] = useState('overview');
  const [period, setPeriod] = useState<'30d' | '12m' | 'all'>('30d');
  const [range, setRange] = useState({ from: '2026-11-01', to: '2026-11-30' });
  const [q, setQ] = useState('');
  const [dialog, setDialog] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const toasts = useToasts();
  const rows = ROWS.filter((r) => r.site.toLowerCase().includes(q.toLowerCase()));
  const totals = sumByCurrency(rows);
  return (
    <AppShell product="Tropos Design System" context="2.0 · component showcase · synthetic examples"
      banner={<div style={{ background: palette.lime, color: color.text, padding: '6px 16px', fontSize: 12 }}><strong className="tp-mono">SHOWCASE</strong> · Example values only; nothing here is customer or measured data.</div>}
      actions={<a className="tp-btn tp-btn--sm" href="/start.html" style={{ background: 'transparent', color: '#fff', borderColor: palette.teal500 }}>Experience Centre</a>}
      nav={[{ label: 'Foundations', items: [{ id: 'color', label: 'Colour', href: '#color' }, { id: 'type', label: 'Type', href: '#type' }] },
        { label: 'Components', items: ['actions', 'status', 'metrics', 'navigation', 'forms', 'tables', 'states', 'overlays', 'charts'].map((id) => ({ id, label: id[0]!.toUpperCase() + id.slice(1), href: `#${id}` })) }]}
      current="color">
      <PageHeader title="Design System 2.0" crumbs={[{ label: 'Experience Centre', href: '/start.html' }, { label: 'Design system' }]}
        subtitle="One token source for Operations, Energy, Transition and Driver; shared web components with their states. Brand foundations unchanged: deep teal, brand teal, energy lime, warm neutral, ink, Archivo and JetBrains Mono."
        actions={<><Button onClick={() => toasts.push('Example notification: saved.')}>Show a notification</Button><Button variant="primary" onClick={() => setDialog(true)}>Open a dialog</Button></>} />

      <Section id="color" title="Colour" note="Semantic tokens. Every text token meets 4.5:1 on the page and on cards; chart colours meet 3:1 against cards (checked by a test).">
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
          {(['brandDeep', 'brand', 'brandAccent', 'energy', 'surface', 'card', 'text', 'textSecondary', 'textMuted', 'successText', 'warningText', 'dangerText', 'infoText'] as const).map((k) => <Swatch key={k} name={k} value={color[k]} />)}
        </div>
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
          {chart.categorical.map((c, i) => <Swatch key={c} name={`chart ${i + 1}`} value={c} />)}
        </div>
      </Section>

      <Section id="type" title="Type" note="Roles, not raw sizes. Figures use tabular JetBrains Mono so digits align.">
        <Card>{(['display', 'h1', 'h2', 'h3', 'title', 'bodyLg', 'body', 'small', 'caption', 'eyebrow', 'figureLg'] as const).map((k) => (
          <div key={k} style={{ display: 'flex', gap: 16, alignItems: 'baseline', padding: '6px 0', borderBottom: `1px solid ${palette.stone100}`, flexWrap: 'wrap' }}>
            <span className="tp-mono" style={{ width: 90, fontSize: 11, color: color.textMuted }}>{k} {type[k].size}/{type[k].line}</span>
            <span style={{ fontSize: type[k].size, lineHeight: `${type[k].line}px`, fontWeight: type[k].weight, fontFamily: type[k].family === 'mono' ? 'JetBrains Mono' : 'Archivo', textTransform: k === 'eyebrow' ? 'uppercase' : undefined, letterSpacing: `${type[k].tracking}em` }}>{k === 'figureLg' ? '31.7 MWh' : 'Energy transition, measured honestly'}</span>
          </div>))}</Card>
      </Section>

      <Section id="actions" title="Actions" note={`Minimum target ${control.md} px on the web (${control.touch} px in Driver). Focus is always visible with the keyboard (Tab through this row).`}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Button variant="primary">Primary</Button><Button>Secondary</Button><Button variant="ghost">Ghost</Button><Button variant="danger">Delete entry</Button>
          <Button variant="primary" loading>Saving</Button><Button disabled>Disabled</Button><Button size="sm">Small</Button><Button size="lg" variant="primary">Large (44 px)</Button>
        </div>
      </Section>

      <Section id="status" title="Status and provenance" note="Status always carries text, never colour alone. Every figure can say where it came from.">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Badge tone="ok" dot>Available</Badge><Badge tone="warn" dot>Degraded</Badge><Badge tone="danger" dot>Faulted</Badge><Badge tone="info">Submitted</Badge><Badge tone="neutral">Superseded</Badge><Badge tone="pending">Awaiting malware scan</Badge><Badge tone="brand">Proposed</Badge>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {(['measured', 'reported', 'calculated', 'estimated', 'simulated', 'manual', 'none'] as const).map((s) => <ProvenanceTag key={s} source={s} freshness="2026-12-10T04:15:00Z" />)}
        </div>
        <Notice tone="info" title="Advisory only.">Tropos recommends; it does not control chargers, inverters or batteries.</Notice>
        <Notice tone="warn" title="Partial period.">December is in progress: 10 of 31 days.</Notice>
        <Notice tone="danger" title="Not saved.">The server refused the change (409): another person submitted this record first.</Notice>
      </Section>

      <Section id="metrics" title="Metric cards" note="Unknown values render as “—” with the reason. Loading keeps the card’s size.">
        <MetricGrid label="Example metrics">
          <MetricCard label="Generation (30 d)" value="31.7" unit="MWh" source="measured" note="Expected 33.8 MWh (estimated)" />
          <MetricCard label="Performance ratio" value={null} source="none" note="No irradiance sensor on site" />
          <MetricCard label="Spend, November" value={fmtMoney(18450, 'XCD')} source="calculated" note="12 sessions · VAT-inclusive" />
          <MetricCard label="Data completeness" value="96.8" unit="%" loading />
        </MetricGrid>
      </Section>

      <Section id="navigation" title="Navigation" note="Tabs follow the WAI-ARIA pattern: arrow keys, Home and End move between tabs.">
        <Card>
          <Tabs label="Example site sections" value={tab} onChange={setTab} items={[{ id: 'overview', label: 'Overview' }, { id: 'performance', label: 'Performance' }, { id: 'commissioning', label: 'Commissioning', count: 12 }, { id: 'documents', label: 'Documents', count: 4 }]} />
          <TabPanel id={tab}><p style={{ margin: 0 }}>Panel for <strong>{tab}</strong>. The selected tab, the URL and the browser history stay in step in the products.</p></TabPanel>
        </Card>
      </Section>

      <Section id="forms" title="Forms" note="Labels, hints and errors are wired to the control for assistive technology.">
        <Card title="Log a home charge" subtitle="Example form">
          <div className="tp-form-grid">
            <Field label="Energy" hint="kWh, from your charger or meter" required>{(f) => <Input id={f.id} inputMode="decimal" defaultValue="18.4" aria-describedby={f.describedBy} />}</Field>
            <Field label="Currency">{(f) => <Select id={f.id} defaultValue="XCD"><option value="XCD">EC$ (XCD)</option><option value="USD">US$ (USD)</option></Select>}</Field>
            <Field label="Cost" error="Enter an amount of 0 or more.">{(f) => <Input id={f.id} defaultValue="-3" aria-invalid={f.invalid} aria-describedby={f.describedBy} />}</Field>
            <Field label="Disabled">{(f) => <Input id={f.id} disabled defaultValue="Read-only value" />}</Field>
          </div>
          <div style={{ marginTop: 12 }}><Field label="Note" hint="Optional, up to 280 characters">{(f) => <TextArea id={f.id} aria-describedby={f.describedBy} />}</Field></div>
        </Card>
        <Card title="Filters and periods">
          <div className="tp-toolbar"><SearchField label="Search sites" value={q} onChange={setQ} /><Segmented label="Period" value={period} onChange={setPeriod} options={[{ id: '30d', label: '30 days' }, { id: '12m', label: '12 months' }, { id: 'all', label: 'All time' }]} /></div>
          <DateRange from={range.from} to={range.to} onChange={setRange} max="2026-12-10" presets={[{ label: 'November 2026', from: '2026-11-01', to: '2026-11-30' }, { label: 'October 2026', from: '2026-10-01', to: '2026-10-31' }]} />
        </Card>
      </Section>

      <Section id="tables" title="Tables" note="Sortable (nulls last), paginated, numeric columns right-aligned in tabular figures. Amounts are totalled per currency, never combined.">
        <DataTable rows={rows} columns={columns} rowKey={(r) => r.id} caption={`Example entries · ${rows.length} rows`} pageSize={8} initialSort={{ id: 'at', dir: 'desc' }} />
        <p style={{ margin: 0, fontSize: 13 }}>Totals: {totals.map((t) => `${fmtMoney(t.amountMinor, t.currency)} (${t.count} entries)`).join(' · ') || '—'} · energy {fmtQty(rows.reduce((a, r) => a + (r.energyKwh ?? 0), 0), 'kWh', 1)} ({rows.filter((r) => r.energyKwh == null).length} without a reading)</p>
        <DataTable rows={[] as Row[]} columns={columns} rowKey={(r) => r.id} caption="Empty state" empty={<EmptyState title="No entries in this period" action={<Button variant="primary">Log a home charge</Button>}>Choose another period, or add your first entry.</EmptyState>} />
        <DataTable rows={[] as Row[]} columns={columns} rowKey={(r) => r.id} caption="Loading state" loading />
      </Section>

      <Section id="states" title="Loading, empty, error and upload states">
        <div className="tp-grid-2">
          <Card title="Loading"><div className="tp-stack" style={{ gap: 8 }}><Skeleton height={20} width="40%" /><Skeleton /><Skeleton width="80%" /></div></Card>
          <Card title="Error"><ErrorState detail="Tropos Core did not answer (network error)." onRetry={() => toasts.push('Retrying…')} /></Card>
          <Card title="Uploads">
            <div className="tp-stack">
              <UploadProgress name="single-line-diagram.pdf" state="uploading" percent={62} />
              <UploadProgress name="warranty-certificate.pdf" state="pending_scan" detail="Stored but not usable as evidence until the malware scan passes." />
              <UploadProgress name="datasheet.pdf" state="accepted" />
              <UploadProgress name="unknown.exe" state="rejected" detail="Refused by the malware scan; nothing was kept." />
            </div>
          </Card>
        </div>
      </Section>

      <Section id="overlays" title="Dialogs, drawers and confirmation" note="Native dialog: focus moves in, Escape closes, focus returns to the button.">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Button onClick={() => setDialog(true)}>Dialog</Button><Button onClick={() => setDrawer(true)}>Drawer</Button><Button variant="danger" onClick={() => setConfirm(true)}>Delete entry…</Button></div>
      </Section>

      <Section id="charts" title="Charts" note="Every chart has a title, unit, period, legend, source and freshness, an explicit missing-data treatment and a table alternative. Gaps are never interpolated.">
        <ChartFrame title="Daily generation" unit="kWh" period="1–7 Nov 2026 (example)" legend={[{ label: 'Generation', color: chart.series.generation }, { label: 'No data', color: chart.missing }]} source="simulated" freshness="2026-12-10T04:15:00Z"
          missing="4 Nov: no readings received (shown as a grey band, not zero)."
          table={<DataTable rows={[42, 51, 38, null, 47, 55, 49].map((v, i) => ({ id: String(i), day: `0${i + 1} Nov 2026`, v }))} rowKey={(r) => r.id} columns={[{ id: 'd', header: 'Day', cell: (r) => r.day }, { id: 'v', header: 'Generation (kWh)', cell: (r) => fmtNumber(r.v, 1), numeric: true }]} />}>
          <Bars />
        </ChartFrame>
      </Section>

      <Dialog open={dialog} onClose={() => setDialog(false)} title="Example dialog" actions={<><Button onClick={() => setDialog(false)}>Cancel</Button><Button variant="primary" onClick={() => setDialog(false)}>Done</Button></>}>
        <p style={{ margin: 0 }}>Dialogs hold one task. They are not used for information that belongs on the page.</p>
      </Dialog>
      <Dialog open={drawer} drawer onClose={() => setDrawer(false)} title="Example detail drawer" actions={<Button onClick={() => setDrawer(false)}>Close</Button>}>
        <dl className="tp-dl"><dt>Vehicle</dt><dd>Example EV 1</dd><dt>Departure</dt><dd>07:30</dd><dt>Data quality</dt><dd><Badge tone="warn">Stale · 3 h</Badge></dd></dl>
      </Dialog>
      <ConfirmDialog open={confirm} title="Delete this home charge?" consequence="The entry (18.4 kWh on 9 Dec 2026) is removed from your log and from your totals. This cannot be undone." confirmLabel="Delete entry"
        onCancel={() => setConfirm(false)} onConfirm={() => { setConfirm(false); toasts.push('Entry deleted.'); }} />
      {toasts.view}
    </AppShell>
  );
}

createRoot(document.getElementById('root')!).render(<Showcase />);
