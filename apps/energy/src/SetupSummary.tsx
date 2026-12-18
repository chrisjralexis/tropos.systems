// C.9.5: the Overview shows the facility's setup in two lines (onboarding progress and commissioning status) and links
// to the "Setup & commissioning" tab, instead of stacking the full checklists under the charts.
import { useEffect, useState } from 'react';
import { Badge, Card, Skeleton, type Tone } from '@tropos/ui-web';

type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
type Onb = { progress: { done: number; applicable: number } };
type Com = { commissionedOn: string | null; targetCommissioningOn: string | null; commissioningBasis: string | null; data: { status: string }[] };
const when = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function SetupSummary({ siteId, fetcher, href }: { siteId: string; fetcher: Fetcher; href: string }) {
  const [onb, setOnb] = useState<Onb | null | 'error'>(null);
  const [com, setCom] = useState<Com | null | 'error'>(null);
  useEffect(() => {
    setOnb(null); setCom(null);
    fetcher(`/v1/energy/sites/${siteId}/onboarding`).then(async (r) => setOnb(r.ok ? await r.json() : 'error')).catch(() => setOnb('error'));
    fetcher(`/v1/energy/sites/${siteId}/commissioning`).then(async (r) => setCom(r.ok ? await r.json() : 'error')).catch(() => setCom('error'));
  }, [siteId]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = com && com !== 'error' ? com.data.find((r) => r.status === 'draft' || r.status === 'submitted') : null;
  const [tone, text]: [Tone, string] = !com || com === 'error' ? ['neutral', 'Commissioning status unavailable']
    : com.commissionedOn ? ['ok', `Operating since ${when(com.commissionedOn)}${com.commissioningBasis === 'commissioning_record' ? ' · accepted record' : com.commissioningBasis === 'legacy_attested' ? ' · legacy attestation' : ' · date not verified'}`]
    : open ? [open.status === 'submitted' ? 'pending' : 'info', open.status === 'submitted' ? 'Commissioning record awaiting acceptance' : 'Commissioning record in preparation']
    : ['info', `Planned${com.targetCommissioningOn ? ` · target ${when(com.targetCommissioningOn)}` : ''} · no commissioning record yet`];
  return (
    <div className="tp-root">
      <Card title="Setup" actions={<a className="tp-btn tp-btn--sm" href={href}>Open setup & commissioning</a>}>
        {onb === null || com === null ? <Skeleton height={18} width="60%" /> : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 18px', alignItems: 'center', fontSize: 13 }}>
            <span><Badge tone={tone} dot>{tone === 'ok' ? 'Operating' : tone === 'pending' ? 'Awaiting acceptance' : 'Not commissioned'}</Badge> {text}</span>
            <span>{onb === 'error' ? 'Onboarding checklist unavailable' : <>Onboarding: <strong>{onb.progress.done} of {onb.progress.applicable}</strong> applicable steps complete</>}</span>
          </div>)}
      </Card>
    </div>
  );
}
