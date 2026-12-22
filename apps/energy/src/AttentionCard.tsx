// B54 (C.10.3B): the one list of facilities that need somebody, on the portfolio and on Maintenance (see attention.ts).
import { useState } from 'react';
import { Badge, Button, Card, EmptyState, Notice } from '@tropos/ui-web';
import type { Row } from './attention';

/** What the list could not take into account. A list that is not complete says so; it never says "nothing". */
export type Missing = 'work' | 'work-not-shared' | 'performance' | null;
const SAYS: Record<Exclude<Missing, null>, string> = {
  work: 'Work orders and inspection findings could not be loaded, so this list may be incomplete.',
  'work-not-shared': 'Work orders are not shown to your role, so overdue work is not included.',
  performance: 'Output and data gaps could not be loaded, so this list may be incomplete.',
};

const FIRST = 8;

export function AttentionCard({ rows, missing, loading, period }: { rows: Row[]; missing: Missing; loading?: boolean; period: string }) {
  const [all, setAll] = useState(false);
  return (
    <Card title="Needs attention" subtitle={`Facilities with overdue or soon due work, open alarms or serious findings, low output or data gaps (${period}). Each reason names its evidence; no fault is inferred.`}>
      {missing ? <div style={{ marginBottom: 8 }}><Notice tone="info">{SAYS[missing]}</Notice></div> : null}
      {rows.length ? (
        <>
          {/* A list, not a table: on a phone a table pushed the reason, which matters most, off the screen. */}
          <ul aria-label="Facilities needing attention" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {(all ? rows : rows.slice(0, FIRST)).map((r) => (
              <li key={r.id} style={{ display: 'flex', gap: '4px 12px', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', borderBottom: '1px solid var(--tp-color-line)', paddingBottom: 8 }}>
                <div style={{ minWidth: 0, flex: '1 1 240px' }}>
                  <a href={`#/site/${r.id}/${r.tab}`} style={{ fontWeight: 600, color: 'var(--tp-color-brand)', display: 'inline-block', minHeight: 24, paddingBlock: 2 }}>{r.name}</a>
                  <div style={{ fontSize: 14 }}>{r.attention.reasons.join(' · ')}</div>
                  <div style={{ fontSize: 12, color: 'var(--tp-color-text-secondary)' }}>{r.owner}</div>
                </div>
                <Badge tone={r.attention.level === 'investigate' ? 'danger' : 'warn'} dot>{r.attention.level === 'investigate' ? 'Investigate' : 'Watch'}</Badge>
              </li>))}
          </ul>
          {rows.length > FIRST ? <div style={{ marginTop: 8 }}><Button variant="secondary" aria-expanded={all} onClick={() => setAll(!all)}>{all ? `Show the first ${FIRST}` : `Show all ${rows.length}`}</Button></div> : null}
        </>
      ) : loading ? <p style={{ margin: 0, color: 'var(--tp-color-text-secondary)' }}>Checking work orders…</p>
        : missing ? <EmptyState title="Nothing else needs attention">From the information that is shown to you.</EmptyState>
        : <EmptyState title="Nothing needs attention">No overdue or soon due work, no open alarms or serious findings, no low output and no data gaps over 10 %.</EmptyState>}
    </Card>
  );
}
