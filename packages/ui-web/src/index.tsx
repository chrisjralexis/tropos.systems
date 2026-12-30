// Tropos Design System 2.0 — shared web components for Operations, Energy and Transition (Phase C.9.5).
//
// Principles (docs/handbook/14-design-language.md):
//  • Tokens only: every value comes from @tropos/design-tokens (CSS custom properties in tokens.css).
//  • Honest data: an unknown value is null and renders as "—" with a reason; every figure can carry its source
//    (provenance) and freshness; a status is never colour alone (badges always carry text).
//  • Accessible by default: native elements first (button, dialog, table, label), visible focus, 36 px targets,
//    keyboard support for tabs, reduced motion respected.
//  • Adopted incrementally: apps import what they need; nothing here fetches data or holds business rules.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode, type KeyboardEvent, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

export { enter, replaceAddress, screenTitle, useScreen, type ScreenOptions } from './screen';
export { AskEvidence, Explanation, type EvidenceAnswer, type ExplainedStatement } from './explanation';

/** Gives the reader a file that the page made, for example a copy of their own data (C.10.9). */
export function saveFile(name: string, text: string | Blob, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ───────────────────────────── Formatting (one convention everywhere) ─────────────────────────────

/** Number with grouping; null/undefined/NaN → "—". `digits` is fixed precision (default: up to 1 decimal). */
export function fmtNumber(v: number | null | undefined, digits?: number): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return v.toLocaleString('en-GB', digits == null ? { maximumFractionDigits: 1 } : { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '−');
}
const SYMBOL: Record<string, string> = { XCD: 'EC$', USD: 'US$', BBD: 'Bds$', TTD: 'TT$', JMD: 'J$', BSD: 'B$', KYD: 'CI$', BZD: 'BZ$', GYD: 'G$' };
/** Money from integer minor units. Display symbol (EC$, US$) in the interface; ISO codes only in tables headed
 *  "Currency" and in exports. Amounts in different currencies are never added (see `sumByCurrency`). */
export function fmtMoney(minor: number | null | undefined, currency: string): string {
  if (minor == null || !Number.isFinite(minor)) return '—';
  const v = minor / 100;
  const s = Math.abs(v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${v < 0 ? '−' : ''}${SYMBOL[currency] ?? `${currency} `}${SYMBOL[currency] ? ' ' : ''}${s}`;
}
/** Group amounts by currency. Never converts and never adds across currencies. */
export function sumByCurrency(rows: { amountMinor: number | null | undefined; currency: string }[]): { currency: string; amountMinor: number; count: number }[] {
  const m = new Map<string, { currency: string; amountMinor: number; count: number }>();
  for (const r of rows) {
    if (r.amountMinor == null) continue;
    const e = m.get(r.currency) ?? { currency: r.currency, amountMinor: 0, count: 0 };
    e.amountMinor += r.amountMinor; e.count += 1; m.set(r.currency, e);
  }
  return [...m.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}
/** Engineering quantity with its unit, e.g. fmtQty(31.7, 'MWh'). */
export const fmtQty = (v: number | null | undefined, unit: string, digits?: number) => (v == null || !Number.isFinite(v) ? '—' : `${fmtNumber(v, digits)} ${unit}`);
/** Dates: "10 Dec 2026"; date-times add 24-hour local time and the zone abbreviation when given. */
export function fmtDate(iso: string | null | undefined, opts: { time?: boolean; timeZone?: string } = {}): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return '—';
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: opts.timeZone ?? (iso.length === 10 ? 'UTC' : undefined) });
  return opts.time ? `${date}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: opts.timeZone })}` : date;
}
/** "12 min ago", "3 h ago", "2 days ago" — for freshness, always paired with the absolute time in a title. */
export function fmtAge(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return '—';
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 172800) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

// ───────────────────────────── Shell and navigation ─────────────────────────────

export type NavItem = { id: string; label: string; href: string; badge?: string };
export type NavGroup = { label: string; items: NavItem[] };

/** Product shell: one header (product, context, user), optional section navigation, main content. Demo persona
 *  switching is NOT part of this shell: apps render it inside a clearly labelled sandbox banner (`banner`). */
export function AppShell({ product, context, user, actions, banner, nav, current, children }: {
  product: string; context?: ReactNode; user?: ReactNode; actions?: ReactNode; banner?: ReactNode;
  nav?: NavGroup[]; current?: string; children: ReactNode;
}) {
  return (
    <div className="tp-root tp-shell">
      <a href="#tp-main" className="tp-sr tp-focusable" onFocus={(e) => e.currentTarget.classList.remove('tp-sr')} onBlur={(e) => e.currentTarget.classList.add('tp-sr')}>Skip to content</a>
      <div>
        {banner}
        <header className="tp-shell__header">
          <span className="tp-shell__product">{product}</span>
          {context ? <span className="tp-shell__context">{context}</span> : null}
          <span className="tp-shell__spacer" />
          {actions}
          {user}
        </header>
      </div>
      <div className={cx('tp-shell__body', !!nav?.length && 'tp-shell__body--nav')}>
        {nav?.length ? (
          <nav className="tp-nav" aria-label={`${product} sections`}>
            {nav.map((g) => (
              <div key={g.label} style={{ display: 'contents' }}>
                <div className="tp-nav__label">{g.label}</div>
                <ul className="tp-nav__group">{g.items.map((i) => (
                  <li key={i.id}><a href={i.href} aria-current={i.id === current ? 'page' : undefined}>{i.label}{i.badge ? <span className="tp-badge tp-badge--neutral" style={{ marginLeft: 'auto' }}>{i.badge}</span> : null}</a></li>
                ))}</ul>
              </div>
            ))}
          </nav>
        ) : null}
        <main id="tp-main" className="tp-shell__main" tabIndex={-1}>{children}</main>
      </div>
    </div>
  );
}

export type Crumb = { label: string; href?: string };
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav className="tp-crumbs" aria-label="Breadcrumb">
      <ol>{items.map((c, i) => <li key={`${c.label}-${i}`}>{c.href && i < items.length - 1 ? <a className="tp-link" href={c.href}>{c.label}</a> : <span aria-current={i === items.length - 1 ? 'page' : undefined}>{c.label}</span>}</li>)}</ol>
    </nav>
  );
}

export function PageHeader({ title, subtitle, crumbs, meta, actions }: { title: string; subtitle?: ReactNode; crumbs?: Crumb[]; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="tp-page-header">
      <div style={{ minWidth: 0 }}>
        {crumbs?.length ? <Breadcrumbs items={crumbs} /> : null}
        <h1 className="tp-page-header__title">{title}</h1>
        {subtitle ? <p className="tp-page-header__sub">{subtitle}</p> : null}
        {meta ? <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>{meta}</div> : null}
      </div>
      {actions ? <div className="tp-page-header__actions">{actions}</div> : null}
    </header>
  );
}

// ───────────────────────────── Actions ─────────────────────────────

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg'; loading?: boolean; block?: boolean };
export function Button({ variant = 'secondary', size = 'md', loading, block, className, children, disabled, type = 'button', ...rest }: ButtonProps) {
  return (
    <button {...rest} type={type} disabled={disabled || loading} aria-busy={loading || undefined}
      className={cx('tp-btn', variant !== 'secondary' && `tp-btn--${variant}`, size !== 'md' && `tp-btn--${size}`, block && 'tp-btn--block', className)}>
      {loading ? <span className="tp-spinner" aria-hidden /> : null}{children}
    </button>
  );
}

// ───────────────────────────── Status, provenance, badges ─────────────────────────────

export type Tone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral' | 'pending' | 'brand';
export function Badge({ tone = 'neutral', dot, children, title }: { tone?: Tone; dot?: boolean; children: ReactNode; title?: string }) {
  return <span className={`tp-badge tp-badge--${tone}`} title={title}>{dot ? <span className="tp-badge__dot" aria-hidden /> : null}{children}</span>;
}

/** Provenance of a figure (ADR-0008). `simulated` is synthetic demo data; `none` means no data. */
export type Provenance = 'measured' | 'reported' | 'calculated' | 'estimated' | 'simulated' | 'manual' | 'none';
const PROV: Record<Provenance, { tone: Tone; label: string; help: string }> = {
  measured: { tone: 'ok', label: 'Measured', help: 'Read from a meter or device' },
  reported: { tone: 'info', label: 'Reported', help: 'Supplied by a person or organisation' },
  calculated: { tone: 'neutral', label: 'Calculated', help: 'Derived from other recorded values' },
  estimated: { tone: 'warn', label: 'Estimated', help: 'Modelled; not a measurement' },
  simulated: { tone: 'brand', label: 'Simulated', help: 'Synthetic demonstration data' },
  manual: { tone: 'neutral', label: 'Manual', help: 'Entered by the user; not measured by Tropos' },
  none: { tone: 'neutral', label: 'No data', help: 'No value is available' },
};
export function ProvenanceTag({ source, freshness }: { source: Provenance; freshness?: string | null }) {
  const p = PROV[source];
  return <Badge tone={p.tone} title={`${p.help}${freshness ? ` · updated ${fmtDate(freshness, { time: true })}` : ''}`}>{p.label}</Badge>;
}

// ───────────────────────────── Cards and metrics ─────────────────────────────

export function Card({ title, subtitle, actions, children, as: Tag = 'section', id }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children?: ReactNode; as?: 'section' | 'div' | 'article'; id?: string }) {
  const hid = useId();
  return (
    <Tag className="tp-card" aria-labelledby={title ? hid : undefined} id={id}>
      {title || actions ? (
        <div className="tp-card__head">
          <div style={{ minWidth: 0 }}>{title ? <h2 id={hid} className="tp-card__title">{title}</h2> : null}{subtitle ? <p className="tp-card__sub">{subtitle}</p> : null}</div>
          {actions ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{actions}</div> : null}
        </div>) : null}
      {children}
    </Tag>
  );
}

/** A KPI. `value` null → "—" and `note` should say why. Loading shows a skeleton of the same size. */
export function MetricCard({ label, value, unit, source, note, loading, href }: { label: string; value: string | number | null; unit?: string; source?: Provenance; note?: ReactNode; loading?: boolean; href?: string }) {
  const none = value == null || value === '—';
  const body = (
    <>
      <div className="tp-metric__label"><span>{label}</span>{source ? <ProvenanceTag source={source} /> : null}</div>
      {loading ? <Skeleton height={32} width="60%" /> : <div className={cx('tp-metric__value', none && 'tp-metric__value--none')}>{none ? '—' : typeof value === 'number' ? fmtNumber(value) : value}{!none && unit ? <span className="tp-metric__unit">{unit}</span> : null}</div>}
      {note ? <div className="tp-metric__note">{note}</div> : null}
    </>
  );
  return href ? <a className="tp-metric tp-focusable" href={href} style={{ color: 'inherit', textDecoration: 'none' }}>{body}</a> : <div className="tp-metric">{body}</div>;
}
export const MetricGrid = ({ children, label }: { children: ReactNode; label?: string }) => <div className="tp-metrics" role="group" aria-label={label}>{children}</div>;

export function Notice({ tone = 'info', title, children, role }: { tone?: 'info' | 'warn' | 'danger' | 'ok'; title?: ReactNode; children?: ReactNode; role?: 'status' | 'alert' }) {
  return <div className={`tp-notice tp-notice--${tone}`} role={role ?? (tone === 'danger' ? 'alert' : 'status')}><div>{title ? <div className="tp-notice__title">{title}</div> : null}{children}</div></div>;
}

// ───────────────────────────── Tabs (WAI-ARIA tabs; arrow keys, Home, End) ─────────────────────────────

export type TabItem = { id: string; label: string; count?: number | null };
export function Tabs({ items, value, onChange, label }: { items: TabItem[]; value: string; onChange: (id: string) => void; label: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = items.findIndex((t) => t.id === value);
    const next = e.key === 'ArrowRight' ? (i + 1) % items.length : e.key === 'ArrowLeft' ? (i - 1 + items.length) % items.length : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault(); onChange(items[next]!.id); refs.current[next]?.focus();
  };
  return (
    <div className="tp-tabs" role="tablist" aria-label={label} onKeyDown={onKey}>
      {items.map((t, i) => (
        <button key={t.id} ref={(el) => { refs.current[i] = el; }} role="tab" id={`tab-${t.id}`} aria-selected={t.id === value} aria-controls={`panel-${t.id}`} tabIndex={t.id === value ? 0 : -1} className="tp-tab" onClick={() => onChange(t.id)}>
          {t.label}{t.count != null ? <span className="tp-tab__count">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
export const TabPanel = ({ id, children }: { id: string; children: ReactNode }) => <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} tabIndex={0}>{children}</div>;

// ───────────────────────────── Forms ─────────────────────────────

/** Label + control + hint + error, wired with ids so assistive technology reads them together. */
export function Field({ label, hint, error, children, required }: { label: string; hint?: ReactNode; error?: string | null; required?: boolean; children: (ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined; const errId = error ? `${id}-err` : undefined;
  return (
    <div className="tp-field">
      <label className="tp-field__label" htmlFor={id}>{label}{required ? <span aria-hidden> *</span> : null}</label>
      {children({ id, describedBy: [hintId, errId].filter(Boolean).join(' ') || undefined, invalid: !!error })}
      {hint ? <span id={hintId} className="tp-field__hint">{hint}</span> : null}
      {error ? <span id={errId} className="tp-field__error">{error}</span> : null}
    </div>
  );
}
/**
 * For every `<input type="file">`: `<input type="file" {...chooseAgain} …>`. A browser says nothing when the file that is already chosen is chosen
 * again, also when it was corrected in the meantime: "fix the file and check it again" led nowhere but to a reload of the page (C.10.8A).
 */
export const chooseAgain = { onClick: (e: { currentTarget: HTMLInputElement }) => { e.currentTarget.value = ''; } };
/** The text of a chosen file. A browser refuses to read a file that was changed after it was chosen; its own message speaks of permissions. */
export async function fileText(file: File): Promise<string> {
  try { return await file.text(); } catch { throw new Error(`“${file.name}” was changed or moved after you chose it. Choose it again.`); }
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx('tp-input', p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx('tp-input', p.className)} />;
export const TextArea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx('tp-input', p.className)} />;

export function SearchField({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string }) {
  return <div className="tp-search"><input className="tp-input" type="search" aria-label={label} placeholder={placeholder ?? label} value={value} onChange={(e) => onChange(e.target.value)} /></div>;
}

/** Single-choice chips (period selectors, filters). Rendered as toggle buttons in a labelled group. */
export function Segmented<T extends string>({ options, value, onChange, label }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return <div className="tp-segmented" role="group" aria-label={label}>{options.map((o) => <button key={o.id} type="button" className="tp-chip" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>)}</div>;
}

/** Multiple-choice chips. A choice that would break `min` or `max` stays focusable, does nothing and says so to assistive
 *  technology; state the rule in visible text next to the group. `color` adds an identity mark, never the only cue. */
export function ChipSet({ options, value, onChange, label, min = 0, max = Infinity }: { options: { id: string; label: string; color?: string }[]; value: string[]; onChange: (v: string[]) => void; label: string; min?: number; max?: number }) {
  return <div className="tp-chipset" role="group" aria-label={label}>{options.map((o) => {
    const on = value.includes(o.id), blocked = on ? value.length <= min : value.length >= max;
    return <button key={o.id} type="button" className="tp-chip" aria-pressed={on} aria-disabled={blocked || undefined}
      onClick={() => { if (!blocked) onChange(options.map((x) => x.id).filter((x) => (x === o.id ? !on : value.includes(x)))); }}>
      {o.color ? <i className="tp-chip__mark" style={{ background: o.color }} aria-hidden /> : null}{o.label}</button>;
  })}</div>;
}

/** Inclusive date range with presets. Dates are ISO yyyy-mm-dd; `to` is never before `from`. */
export function DateRange({ from, to, onChange, presets, max }: { from: string; to: string; onChange: (r: { from: string; to: string }) => void; presets?: { label: string; from: string; to: string }[]; max?: string }) {
  const err = from && to && to < from ? 'The end date is before the start date.' : null;
  return (
    <div className="tp-toolbar" role="group" aria-label="Reporting period">
      {presets?.map((p) => <button key={p.label} type="button" className="tp-chip" aria-pressed={p.from === from && p.to === to} onClick={() => onChange({ from: p.from, to: p.to })}>{p.label}</button>)}
      <Field label="From" error={err}>{(f) => <Input id={f.id} type="date" value={from} max={max} aria-describedby={f.describedBy} aria-invalid={f.invalid} onChange={(e) => onChange({ from: e.target.value, to })} />}</Field>
      <Field label="To">{(f) => <Input id={f.id} type="date" value={to} max={max} min={from} onChange={(e) => onChange({ from, to: e.target.value })} />}</Field>
    </div>
  );
}

// ───────────────────────────── Tables ─────────────────────────────

export type Column<R> = { id: string; header: string; cell: (r: R) => ReactNode; sort?: (r: R) => string | number | null; numeric?: boolean; width?: number | string };
/** Sortable table with caption, empty and loading states and optional client pagination. Sorting is stable;
 *  nulls sort last in both directions. Server-paged data passes `pagination` instead of `pageSize`. */
export function DataTable<R>({ rows, columns, rowKey, caption, empty, loading, pageSize, onRowClick, selected, initialSort, pagination }: {
  rows: R[]; columns: Column<R>[]; rowKey: (r: R) => string; caption?: string; empty?: ReactNode; loading?: boolean; pageSize?: number;
  onRowClick?: (r: R) => void; selected?: string | null; initialSort?: { id: string; dir: 'asc' | 'desc' }; pagination?: ReactNode;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);
  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.id === sort.id);
    if (!col?.sort) return rows;
    const k = col.sort;
    return [...rows].map((r, i) => ({ r, i })).sort((a, b) => {
      const x = k(a.r), y = k(b.r);
      if (x == null && y == null) return a.i - b.i; if (x == null) return 1; if (y == null) return -1;
      const c = x < y ? -1 : x > y ? 1 : 0; return (sort!.dir === 'asc' ? c : -c) || a.i - b.i;
    }).map((x) => x.r);
  }, [rows, sort, columns]);
  useEffect(() => { setPage(0); }, [rows.length, sort?.id, sort?.dir]);
  const pages = pageSize ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const shown = pageSize ? sorted.slice(page * pageSize, page * pageSize + pageSize) : sorted;
  return (
    <div className="tp-table-wrap" role="region" aria-label={caption ?? 'Table'} tabIndex={0}>
      <table className="tp-table" aria-busy={loading || undefined}>
        {caption ? <caption>{caption}</caption> : null}
        <thead><tr>{columns.map((c) => {
          const dir = sort?.id === c.id ? sort.dir : null;
          return (
            <th key={c.id} scope="col" className={c.numeric ? 'tp-num' : undefined} style={{ width: c.width }} aria-sort={dir ? (dir === 'asc' ? 'ascending' : 'descending') : c.sort ? 'none' : undefined}>
              {c.sort ? <button type="button" className="tp-sort" onClick={() => setSort({ id: c.id, dir: dir === 'asc' ? 'desc' : 'asc' })}>{c.header}<span aria-hidden>{dir === 'asc' ? '▲' : dir === 'desc' ? '▼' : '↕'}</span></button> : c.header}
            </th>);
        })}</tr></thead>
        <tbody>
          {loading ? [0, 1, 2].map((i) => <tr key={`sk${i}`}>{columns.map((c) => <td key={c.id}><Skeleton height={14} /></td>)}</tr>)
            : shown.length ? shown.map((r) => {
              const k = rowKey(r);
              return (
                <tr key={k} aria-selected={selected === k || undefined} onClick={onRowClick ? () => onRowClick(r) : undefined} style={onRowClick ? { cursor: 'pointer' } : undefined}>
                  {columns.map((c, ci) => <td key={c.id} className={c.numeric ? 'tp-num' : undefined}>{ci === 0 && onRowClick ? <button type="button" className="tp-sort tp-focusable tp-row-open" style={{ textTransform: 'none', letterSpacing: 0, textAlign: 'left', fontWeight: 600 }} onClick={(e) => { e.stopPropagation(); onRowClick(r); }}>{c.cell(r)}</button> : c.cell(r)}</td>)}
                </tr>);
            })
            : <tr><td colSpan={columns.length}>{empty ?? <EmptyState title="Nothing to show" />}</td></tr>}
        </tbody>
      </table>
      {pagination ?? (pageSize && sorted.length > pageSize ? (
        <Pagination page={page} pages={pages} total={sorted.length} pageSize={pageSize} onPage={setPage} />) : null)}
    </div>
  );
}

export function Pagination({ page, pages, total, pageSize, onPage, label = 'rows' }: { page: number; pages: number; total: number | null; pageSize: number; onPage: (p: number) => void; label?: string }) {
  const first = page * pageSize + 1; const last = total == null ? first + pageSize - 1 : Math.min(total, (page + 1) * pageSize);
  return (
    <nav className="tp-pagination" aria-label="Pagination">
      <span aria-live="polite">{total === 0 ? `No ${label}` : `${first}–${last}${total != null ? ` of ${total}` : ''} ${label}`}</span>
      <span style={{ display: 'flex', gap: 6 }}>
        <Button size="sm" onClick={() => onPage(page - 1)} disabled={page <= 0}>Previous</Button>
        <Button size="sm" onClick={() => onPage(page + 1)} disabled={page >= pages - 1}>Next</Button>
      </span>
    </nav>
  );
}

// ───────────────────────────── Empty, error, loading ─────────────────────────────

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="tp-empty"><p className="tp-empty__title">{title}</p>{children ? <p className="tp-empty__body">{children}</p> : null}{action}</div>;
}
export function ErrorState({ title = 'This could not be loaded', detail, onRetry }: { title?: string; detail?: ReactNode; onRetry?: () => void }) {
  return <div className="tp-empty" role="alert"><p className="tp-empty__title">{title}</p>{detail ? <p className="tp-empty__body">{detail}</p> : null}{onRetry ? <Button onClick={onRetry}>Try again</Button> : null}<p className="tp-empty__body" style={{ marginTop: 10 }}>No figures are shown until the data loads; nothing is estimated in their place.</p></div>;
}
export const Skeleton = ({ height = 16, width = '100%' }: { height?: number; width?: number | string }) => <span className="tp-skeleton" aria-hidden style={{ height, width }} />;

// ───────────────────────────── Dialogs, drawers, confirmation, toasts ─────────────────────────────

/** Native <dialog>: focus is trapped and restored by the browser; Escape closes. */
export function Dialog({ open, onClose, title, children, actions, drawer }: { open: boolean; onClose: () => void; title: string; children?: ReactNode; actions?: ReactNode; drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const hid = useId();
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) d.showModal(); else if (!open && d.open) d.close();
  }, [open]);
  // While the dialog fades out it keeps what it held; an empty box would shrink on screen instead.
  const [leaving, setLeaving] = useState(false);
  const held = useRef<{ title: string; children?: ReactNode; actions?: ReactNode }>({ title });
  if (open) held.current = { title, children, actions };
  useEffect(() => { if (open) { setLeaving(true); return undefined; } const t = setTimeout(() => setLeaving(false), 200); return () => clearTimeout(t); }, [open]);
  const c = held.current;
  return (
    <dialog ref={ref} className={cx('tp-dialog', drawer && 'tp-drawer')} aria-labelledby={hid} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {open || leaving ? <>
        <div className="tp-dialog__body"><h2 id={hid} className="tp-dialog__title">{c.title}</h2>{c.children}</div>
        {c.actions ? <div className="tp-dialog__actions">{c.actions}</div> : null}
      </> : null}
    </dialog>
  );
}

/** A question that stops for an answer: confirm, or confirm with a reason. Replaces the browser's own boxes (C.10.6), which could
 *  not say what follows, and dropped a reason that was too short without a word.
 *    const [ask, question] = useAsk();  …  const reason = await ask({ … }); if (reason == null) return;  …  {question}
 *  Resolves to the reason ('' when none was asked for), or to null when the person decided against it. */
export type Question = { title: string; consequence?: ReactNode; confirmLabel: string; danger?: boolean; reason?: { label: string; hint?: string; min?: number; max?: number; initial?: string } };
export function useAsk(): [(q: Question) => Promise<string | null>, ReactNode] {
  const [q, setQ] = useState<(Question & { answer: (v: string | null) => void }) | null>(null);
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const form = useId();
  const ask = useCallback((question: Question) => new Promise<string | null>((answer) => { setText(question.reason?.initial ?? ''); setTried(false); setQ((open) => { open?.answer(null); return { ...question, answer }; }); }), []);
  const end = (v: string | null) => { q?.answer(v); setQ(null); };
  const min = q?.reason ? q.reason.min ?? 3 : 0, short = text.trim().length < min;
  return [ask, (
    <Dialog open={!!q} onClose={() => end(null)} title={q?.title ?? ''} actions={<><Button onClick={() => end(null)}>Cancel</Button><Button type="submit" form={form} variant={q?.danger ? 'danger' : 'primary'}>{q?.confirmLabel}</Button></>}>
      <form id={form} noValidate onSubmit={(e) => { e.preventDefault(); if (short) { setTried(true); return; } end(text.trim()); }} style={{ display: 'grid', gap: 14 }}>
        {q?.consequence ? <p style={{ margin: 0, color: 'var(--tp-color-text-secondary)' }}>{q.consequence}</p> : null}
        {q?.reason ? <Field label={q.reason.label} required hint={q.reason.hint} error={tried && short ? `Write at least ${min} characters.` : null}>{(f) => <TextArea id={f.id} aria-describedby={f.describedBy} aria-invalid={f.invalid || undefined} rows={3} autoFocus maxLength={q.reason!.max ?? 500} value={text} onChange={(e) => setText(e.target.value)} />}</Field> : null}
      </form>
    </Dialog>)];
}

/** Confirmation for destructive or irreversible actions. States the consequence; the confirm label names the action. */
export function ConfirmDialog({ open, title, consequence, confirmLabel, onConfirm, onCancel, busy, danger = true, children }: { /** Something that has to be said with the confirmation, below its consequence. */ children?: ReactNode; open: boolean; title: string; consequence: ReactNode; confirmLabel: string; onConfirm: () => void; onCancel: () => void; busy?: boolean; danger?: boolean }) {
  return (
    <Dialog open={open} onClose={onCancel} title={title} actions={<><Button onClick={onCancel} disabled={busy}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={busy}>{confirmLabel}</Button></>}>
      <p style={{ margin: 0, color: 'var(--tp-color-text-secondary)' }}>{consequence}</p>
      {children ? <div style={{ marginTop: 12 }}>{children}</div> : null}
    </Dialog>
  );
}

export type Toast = { id: number; text: string; tone?: 'ok' | 'warn' };
export function useToasts() {
  const [toasts, set] = useState<Toast[]>([]);
  const push = (text: string, tone?: 'ok' | 'warn') => { const id = Date.now() + Math.random(); set((t) => [...t, { id, text, tone }]); setTimeout(() => set((t) => t.filter((x) => x.id !== id)), 6000); };
  const view = <div className="tp-toasts" role="status" aria-live="polite">{toasts.map((t) => <div key={t.id} className={cx('tp-toast', t.tone === 'warn' && 'tp-toast--warn')}>{t.text}</div>)}</div>;
  return { push, view };
}

/** Upload progress: states are explicit; "pending scan" is not "accepted". */
export type UploadState = 'uploading' | 'pending_scan' | 'accepted' | 'rejected' | 'failed';
const UPLOAD: Record<UploadState, { tone: Tone; label: string }> = {
  uploading: { tone: 'info', label: 'Uploading' }, pending_scan: { tone: 'pending', label: 'Awaiting malware scan' },
  accepted: { tone: 'ok', label: 'Accepted' }, rejected: { tone: 'danger', label: 'Rejected by scan' }, failed: { tone: 'danger', label: 'Upload failed' },
};
export function UploadProgress({ name, state, percent, detail }: { name: string; state: UploadState; percent?: number; detail?: ReactNode }) {
  return (
    <div className="tp-stack" style={{ gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}><span style={{ overflowWrap: 'anywhere' }}>{name}</span><Badge tone={UPLOAD[state].tone}>{UPLOAD[state].label}</Badge></div>
      {state === 'uploading' ? <div className="tp-progress" role="progressbar" aria-label={`Uploading ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? undefined}><span style={{ width: `${percent ?? 10}%` }} /></div> : null}
      {detail ? <span className="tp-field__hint">{detail}</span> : null}
    </div>
  );
}
export const uploadStateOf = (doc: { state?: string | null; scanStatus?: string | null }): UploadState =>
  doc.scanStatus === 'infected' || doc.state === 'rejected' ? 'rejected' : doc.scanStatus === 'pending' || doc.state === 'pending_scan' || doc.state === 'quarantined' ? 'pending_scan' : 'accepted';

// ───────────────────────────── Charts ─────────────────────────────

export type LegendItem = { label: string; color: string; dashed?: boolean };
/** Frame every chart the same way: title, unit, period, legend, source and freshness, missing-data note and a
 *  table alternative. The chart itself is passed as children (SVG); the table is required, not optional. */
export function ChartFrame({ title, unit, period, legend, source, freshness, missing, table, controls, children }: {
  title: string; unit: string; period: string; legend?: LegendItem[]; source?: Provenance; freshness?: string | null; missing?: ReactNode;
  table: ReactNode; controls?: ReactNode; children: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <Card title={title} subtitle={`${period} · ${unit}`} actions={<>{controls}<Button size="sm" aria-pressed={showTable} onClick={() => setShowTable((v) => !v)}>{showTable ? 'Show chart' : 'Show table'}</Button></>}>
      {legend?.length ? <ul className="tp-legend">{legend.map((l) => <li key={l.label}><i style={{ background: l.dashed ? 'transparent' : l.color, border: l.dashed ? `2px dashed ${l.color}` : undefined }} aria-hidden />{l.label}</li>)}</ul> : null}
      {showTable ? table : <figure style={{ margin: 0 }} aria-label={`${title}, ${period}, in ${unit}. Use "Show table" for the values.`}>{children}</figure>}
      <div className="tp-chart__meta">
        {source ? <span>Source: <ProvenanceTag source={source} freshness={freshness} /></span> : null}
        {freshness ? <span title={fmtDate(freshness, { time: true })}>Updated {fmtAge(freshness)}</span> : null}
        {missing ? <span>{missing}</span> : null}
      </div>
    </Card>
  );
}

export { tokensVersion } from './version';

export { PrivacyPage, type NoticeState } from './privacy';
