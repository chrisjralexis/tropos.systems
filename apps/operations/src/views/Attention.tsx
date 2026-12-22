// "Needs attention": what a person must act on, most urgent first, with a way to act (C.9.6.1; shared since C.10.1).
// The heading gives the full number. A long list is shortened, and says how many more there are and where they are.
import { useState } from 'react';
import { Badge, Button, Card, EmptyState, type Tone } from '@tropos/ui-web';
import type { V } from '../types';

export type Alert = { title: string; body: string; dot: string; tag: string };
const TAG: Record<string, { tone: Tone; view: string; action: string }> = {
  FAULT: { tone: 'danger', view: 'chargers', action: 'Open chargers' }, OFFLINE: { tone: 'danger', view: 'chargers', action: 'Open chargers' },
  DISPUTE: { tone: 'warn', view: 'disputes', action: 'Open disputes' }, UNKNOWN: { tone: 'warn', view: 'disputes', action: 'Retry in disputes' },
  WATCH: { tone: 'warn', view: 'chargers', action: 'Open chargers' }, BILLING: { tone: 'warn', view: 'sessions', action: 'Open sessions' },
  ACTION: { tone: 'danger', view: 'readiness', action: 'Open readiness' }, STALE: { tone: 'warn', view: 'readiness', action: 'Open readiness' },
};
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export function Attention({ v, items, empty, limit = 6 }: { v: V; items: Alert[]; empty: string; limit?: number }) {
  const go = (id: string) => (v.nav as { id: string; go: () => void }[] | undefined)?.find((n) => n.id === id)?.go;
  const [all, setAll] = useState(false);
  return (
    <Card title="Needs attention" subtitle={items.length ? `${items.length} item${items.length === 1 ? '' : 's'} · most urgent first` : undefined}>
      {items.length ? (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
          {(all ? items : items.slice(0, limit)).map((a) => {
            const t = TAG[a.tag] ?? { tone: 'neutral' as Tone, view: 'chargers', action: 'Open' };
            const act = go(t.view);
            return (
              <li key={`${a.tag}-${a.title}`} className="ops-attn" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', padding: '10px 12px', border: '1px solid var(--tp-color-line)', borderRadius: 10 }}>
                <Badge tone={t.tone} dot>{label(a.tag)}</Badge>
                <div className="ops-attn__text" style={{ flex: '1 1 220px', minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{a.title}</div>
                  <div style={{ color: 'var(--tp-color-text-muted)', fontSize: 13 }}>{a.body}</div>
                </div>
                {act ? <Button size="sm" variant="secondary" onClick={act} aria-label={`${t.action}: ${a.title}`}>{t.action}</Button> : null}
              </li>
            );
          })}
        </ul>
      ) : <EmptyState title="Nothing needs attention">{empty}</EmptyState>}
      {items.length > limit ? <div style={{ marginTop: 10 }}><Button size="sm" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${items.length}`}</Button></div> : null}
    </Card>
  );
}
