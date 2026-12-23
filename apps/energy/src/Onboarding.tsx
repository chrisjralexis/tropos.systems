// Phase 6 WS4: the owner's onboarding checklist for a site. Every status comes from the API, which derives it from
// records Tropos holds; this card never marks anything done by itself.
import { useEffect, useState } from 'react';
import { Button } from '@tropos/ui-web';
import { responseText } from './load';
import { card } from './EnergyExtras';

type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
type Item = { key: string; step: number; label: string; status: 'done' | 'todo' | 'not_applicable'; detail: string; action: string | null };
type Checklist = { recordKind: 'client' | 'project' | 'synthetic'; lifecycle: string; progress: { done: number; applicable: number }; items: Item[]; note: string | null };

const MARK: Record<Item['status'], { text: string; fg: string; bg: string }> = {
  done: { text: 'Done', fg: '#14532D', bg: '#DCFCE7' },
  todo: { text: 'To do', fg: '#7C2D12', bg: '#FFEDD5' },
  not_applicable: { text: 'Later', fg: '#5F6270', bg: '#F1F0EC' },
};
const KIND: Record<Checklist['recordKind'], string> = { client: 'Client asset', project: 'REAP project record', synthetic: 'Synthetic demonstration asset' };

export function OnboardingCard({ siteId, fetcher }: { siteId: string; fetcher: Fetcher }) {
  const [c, setC] = useState<Checklist | null>(null);
  const [err, setErr] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setC(null); setErr('');
    fetcher(`/v1/energy/sites/${siteId}/onboarding`).then(async (r) => { if (!live) return; if (r.ok) setC(await r.json() as Checklist); else { const why = await responseText(r); if (live) setErr(why); } })
      .catch(() => { if (live) setErr('Tropos Core could not be reached. Check the connection, then try again.'); });
    return () => { live = false; };
  }, [siteId, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <section style={card} aria-label="Onboarding"><div className="tp-root" role="alert" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}><span>The setup status could not be loaded. {err}</span> <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button></div></section>;
  if (!c) return null;
  return (
    <section style={card} aria-labelledby="onb-h">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <h3 id="onb-h" style={{ margin: 0, fontSize: 15 }}>Onboarding · {c.progress.done} of {c.progress.applicable} steps complete{c.items.length > c.progress.applicable ? `, ${c.items.length - c.progress.applicable} not needed yet` : ''}</h3>
        <span style={{ fontSize: 12, color: '#5F6270' }}>{KIND[c.recordKind]} · {c.lifecycle}</span>
      </div>
      {c.note ? <p style={{ margin: '8px 0 0', fontSize: 12, color: '#7C2D12' }}>{c.note}</p> : null}
      <ol style={{ listStyle: 'none', padding: 0, margin: '12px 0 0', display: 'grid', gap: 8 }}>
        {c.items.map((i) => (
          <li key={i.key} style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 10, alignItems: 'start' }}>
            <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999, color: MARK[i.status].fg, background: MARK[i.status].bg, minWidth: 52, textAlign: 'center' }}>{MARK[i.status].text}</span>
            <div style={{ fontSize: 13 }}>
              <div><span aria-hidden="true">{i.step}. </span>{i.label}</div>
              <div style={{ color: '#5F6270', fontSize: 12 }}>{i.detail}{i.action ? ` · Next: ${i.action}` : ''}</div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
