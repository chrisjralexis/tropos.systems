// "Waiting for you" on the first page: what only the person who is signed in can answer (C.11B; Core: energy-waiting.ts). Nothing is shown when nothing waits.
import { Badge, Card, fmtDate } from '@tropos/ui-web';
import { useLoad } from './load';
import type { Fetcher } from './unanswered';

interface Item { kind: 'approval' | 'report' | 'work' | 'review' | 'service_date' | 'access_ending'; id: string; siteId: string; siteName: string; title: string | null; since: string }
const SAYS: Record<Item['kind'], (x: Item) => { label: string; text: string; href: string; when?: string }> = {
  approval: (x) => ({ label: 'Approve or decline', text: `${x.title ?? 'A service company'} asks to work at ${x.siteName}`, href: '#/field/delegations' }),
  report: (x) => ({ label: 'Accept or dispute', text: `Report ${x.title} for ${x.siteName}`, href: `#/site/${x.siteId}/reports` }),
  work: (x) => ({ label: 'Confirm or dispute', text: `Finished work at ${x.siteName}: ${x.title}`, href: `#/site/${x.siteId}/maintenance` }),
  review: (x) => ({ label: 'Review', text: `Report ${x.title} for ${x.siteName}, prepared by somebody else`, href: `#/site/${x.siteId}/reports` }),
  service_date: (x) => ({ label: 'Confirm or reject', text: `${x.siteName}: in service since ${fmtDate(x.title)}, stated by somebody else`, href: `#/site/${x.siteId}/commissioning` }),
  access_ending: (x) => ({ label: 'See the access', text: `The access of ${x.title ?? 'the service company'} to ${x.siteName} ends on ${fmtDate(x.since)}. After that visits are refused, unless a new request was approved`, href: '#/field/delegations', when: '' }),
};

export function WaitingForYou({ fetcher, accountKey }: { fetcher: Fetcher; accountKey: string }) {
  const list = useLoad<{ truncated: boolean; data: Item[] }>(async () => { const r = await fetcher('/v1/energy/waiting'); if (!r.ok) throw new Error(String(r.status)); return r.json(); }, [accountKey]);
  // A failure is said in one line: an empty place would mean that nothing waits.
  if (list.error) return <div className="tp-root" style={{ marginTop: 20 }}><Card title="Waiting for you"><p>This list could not be loaded. Look at Field work and at the reports of each facility.</p></Card></div>;
  if (!list.data?.data.length) return null;
  return (
    <div className="tp-root" style={{ marginTop: 20 }}>
      <Card title="Waiting for you" subtitle="For you, or somebody with your role">
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{list.data.data.filter((x) => SAYS[x.kind]).map((x) => { const s = SAYS[x.kind](x); return (
          <li key={`${x.kind}${x.id}`} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', alignItems: 'center', padding: '8px 0', borderTop: '1px solid var(--tp-color-line)' }}>
            <span style={{ flex: '1 1 260px', minWidth: 0 }}>{s.text} <span style={{ color: 'var(--tp-color-text-muted)', fontSize: 12.5 }}>{s.when ?? `since ${fmtDate(x.since)}`}</span></span>
            <a className="tp-link" href={s.href} aria-label={`${s.label}: ${s.text}`}>{s.label}</a>
          </li>); })}</ul>
        {list.data.truncated ? <p><Badge tone="neutral">More</Badge> The oldest are shown first.</p> : null}
      </Card>
    </div>
  );
}
