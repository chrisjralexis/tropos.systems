// C.9.6.1 (package B): "Site at a glance" — the six questions an asset manager asks first, answered from the site
// summary the page already holds (no new request): Is it operating? Is it performing? Does it need attention? Is the
// data reliable? What should I do? What is the financial impact? Unknown stays unknown ("—" with the reason); a
// planned facility is "not applicable", never zero (ADR-0008). Each answer links to the tab where it can be acted on.
import { Badge, Card, fmtMoney, fmtNumber, type Tone } from '@tropos/ui-web';
import type { EnergySiteSummaryDto } from '@tropos/shared';

type Site = Pick<EnergySiteSummaryDto, 'id' | 'lifecycle' | 'generationKwh' | 'expectedKwh' | 'underperformance' | 'dataCompleteness' | 'openAlarms' | 'estimatedSavings' | 'provenance' | 'commissionedOn'>;
export type Answer = { q: string; a: string; tone: Tone; detail: string; tab?: string };

export function siteAnswers(s: Site): Answer[] {
  const planned = s.lifecycle === 'planned';
  const na = (q: string, tab?: string): Answer => ({ q, a: 'Not applicable', tone: 'neutral', detail: 'Planned facility, not in service', tab });
  const simulated = s.provenance?.generation === 'simulated';
  const up = !planned && s.generationKwh != null ? s.underperformance : null;
  // Irradiance-adjusted findings carry the performance ratio; otherwise generation against the expected-yield model.
  const ratio = up ? up.ratio : null;
  const label = (r: number) => (up?.basis === 'irradiance-adjusted' ? `PR ${Math.round(r * 100)} %` : `${Math.round(r * 100)} % of expected`);
  const flagged = up != null && up.severity !== 'none';
  const out: Answer[] = [];
  out.push(planned ? { q: 'Is it operating?', a: 'Planned', tone: 'neutral', detail: s.commissionedOn ? `Target commissioning ${s.commissionedOn}` : 'Not yet commissioned', tab: 'commissioning' }
    : s.generationKwh == null ? { q: 'Is it operating?', a: 'Unknown', tone: 'warn', detail: 'No generation data in this period — not zero', tab: 'data' }
    : { q: 'Is it operating?', a: 'Yes', tone: 'ok', detail: `${fmtNumber(s.generationKwh, 0)} kWh generated in the period`, tab: 'performance' });
  out.push(planned ? na('Is it performing?') : ratio == null ? { q: 'Is it performing?', a: '—', tone: 'neutral', detail: 'Not assessed: no generation data or expectation for this period', tab: 'performance' }
    : flagged ? { q: 'Is it performing?', a: label(ratio), tone: up!.severity === 'investigate' ? 'danger' : 'warn', detail: up!.basis === 'irradiance-adjusted' ? 'Below the performance-ratio threshold' : 'Below the expected-yield model (an estimate)', tab: 'performance' }
    : { q: 'Is it performing?', a: label(ratio), tone: 'ok', detail: up!.basis === 'irradiance-adjusted' ? 'Performance ratio within threshold' : 'Within the expected-yield model (an estimate)', tab: 'performance' });
  out.push(s.openAlarms > 0 ? { q: 'Does it need attention?', a: `${s.openAlarms} open alarm${s.openAlarms === 1 ? '' : 's'}`, tone: 'danger', detail: 'Review and raise a work order', tab: 'maintenance' }
    : planned ? na('Does it need attention?', 'commissioning') : { q: 'Does it need attention?', a: 'No open alarms', tone: 'ok', detail: 'Based on alarms Tropos received', tab: 'maintenance' });
  out.push(planned ? na('Is the data reliable?') : {
    q: 'Is the data reliable?', a: `${Math.round(s.dataCompleteness * 100)} % complete`, tab: 'data',
    tone: s.dataCompleteness >= 0.95 ? (simulated ? 'info' : 'ok') : s.dataCompleteness >= 0.8 ? 'warn' : 'danger',
    detail: `${simulated ? 'Simulated (synthetic) data · ' : ''}share of expected 15-minute intervals received`,
  });
  const action = planned ? { a: 'Complete commissioning', tab: 'commissioning', tone: 'info' as Tone }
    : s.openAlarms > 0 ? { a: 'Resolve open alarms', tab: 'maintenance', tone: 'danger' as Tone }
    : flagged ? { a: 'Investigate performance', tab: 'performance', tone: 'warn' as Tone }
    : s.generationKwh == null || s.dataCompleteness < 0.8 ? { a: 'Check the data connection', tab: 'data', tone: 'warn' as Tone }
    : { a: 'No action needed', tab: 'reports', tone: 'ok' as Tone };
  out.push({ q: 'What should I do?', a: action.a, tone: action.tone, detail: 'The first of the above that applies', tab: action.tab });
  out.push(planned ? na('What is the financial impact?') : s.estimatedSavings == null ? { q: 'What is the financial impact?', a: '—', tone: 'neutral', detail: 'Not shared with your role, or no tariff recorded' }
    : { q: 'What is the financial impact?', a: fmtMoney(s.estimatedSavings.amountMinor, s.estimatedSavings.currency), tone: 'info', detail: 'Estimated savings from recorded tariffs; not invoiced revenue', tab: 'reports' });
  return out;
}

export function SiteStatus({ site }: { site: Site }) {
  const rows = siteAnswers(site);
  return (
    <Card title="Site at a glance" subtitle="Answers from this period's data; open a row to act on it">
      <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
        {rows.map((r) => (
          <div key={r.q} style={{ border: '1px solid var(--tp-color-border-subtle, #EFEDE8)', borderRadius: 10, padding: '10px 12px', minWidth: 0 }}>
            <dt style={{ fontSize: 12, color: 'var(--tp-color-text-muted)' }}>{r.q}</dt>
            <dd style={{ margin: '4px 0 0' }}>
              <Badge tone={r.tone}>{r.a}</Badge>
              <div style={{ marginTop: 4, fontSize: 12.5, color: 'var(--tp-color-text-muted)' }}>
                {r.detail}{r.tab ? <> · <a href={`#/site/${site.id}/${r.tab}`} style={{ color: 'var(--tp-color-brand)' }}>Open</a></> : null}
              </div>
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
