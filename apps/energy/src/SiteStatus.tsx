// C.9.6.1 (package B), C.9.6.3: "Site at a glance" — the questions an asset manager asks first, answered from the site
// summary the page already holds (no new request): Is it operating? Is it performing? Does it need attention? Is the
// data reliable? What should I do? What is the financial impact? Unknown stays unknown ("—" with the reason); a
// planned facility is "not applicable", never zero (ADR-0008). Each answer links to the tab where it can be acted on.
import { Badge, Card, fmtMoney, fmtNumber, type Tone } from '@tropos/ui-web';
import type { EnergySiteSummaryDto } from '@tropos/shared';
import { days7, nightsOnly, received, share7 } from './attention';
import { onDay } from './dates';
import { worth } from './savings';

type Site = Pick<EnergySiteSummaryDto, 'id' | 'lifecycle' | 'generationKwh' | 'expectedKwh' | 'underperformance' | 'dataCompleteness' | 'openAlarms' | 'estimatedSavings' | 'provenance' | 'commissionedOn'
  | 'latestIntervalAt' | 'telemetryFreshness' | 'latestGenerationKwh' | 'latestProvenance' | 'dataByFile' | 'daylightCompleteness'> & Partial<Pick<EnergySiteSummaryDto, 'period' | 'systemSavings' | 'figureNotes' | 'solarEvidence' | 'recentLow'>> & { timezone?: string };
/** Work on the site that somebody still has to act on (C.10.3A). `mine`: this person does the work; otherwise a customer. */
export type Work = { overdue: number; open: number; awaiting: number; mine: boolean };
export function workToDo(orders: { state: string; dueOn: string | null; customerAck?: unknown }[], today: string, mine: boolean): Work {
  const open = orders.filter((w) => !['done', 'cancelled'].includes(w.state));
  return { open: open.length, overdue: open.filter((w) => w.dueOn && w.dueOn.slice(0, 10) < today).length, awaiting: orders.filter((w) => w.state === 'done' && !w.customerAck).length, mine };
}
const jobs = (n: number, kind = '') => `${n} ${kind}job${n === 1 ? '' : 's'}`;
/** What stands beside a device. A customer's inverter is real: without a connection it is "NOT CONNECTED", and only that of an invented facility is "SIMULATED" (C.10.9). */
export const deviceState = (x: { status: string; adapter: string }, planned: boolean, invented: boolean) =>
  planned ? 'PLANNED' : x.status === 'faulted' ? 'FAULTED' : x.status === 'maintenance' ? 'MAINTENANCE' : x.adapter === 'none' ? 'NO TELEMETRY' : invented ? 'SIMULATED' : 'NOT CONNECTED';

/** Readings from outside the time of operation are kept, and no figure has them (C.11A). */
export const outsideNote = (n: number | undefined, planned: boolean) => !n ? null : planned
  ? `${n.toLocaleString('en-GB')} ${n === 1 ? 'reading is' : 'readings are'} kept from before this facility is in service. They are in the export and in no figure.`
  : `${n.toLocaleString('en-GB')} ${n === 1 ? 'reading' : 'readings'} of this period ${n === 1 ? 'is' : 'are'} from before or after the time of operation. They are kept, are in the export, and are in no figure.`;

export type Answer = { q: string; a: string; tone: Tone; detail: string; tab?: string };

const DAYLIGHT = [6, 18]; // local hours, as in the data-based availability KPI
const localHour = (iso: string, tz: string) => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: tz }).format(new Date(iso)));
const ago = (iso: string, now: number) => { const h = (now - Date.parse(iso)) / 3_600_000; return h < 1 ? `${Math.max(1, Math.round(h * 60))} min ago` : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`; };

/** What stands above a facility. "Telemetry live" was said of everything that is not a file, also of a simulator and of a manufacturer's portal (C.11E).
 *  Where nothing has arrived, it is telemetry that is "not available". */
export const readingsFrom = (provenance: string | null | undefined) => (provenance === 'simulated' ? 'simulated readings' : provenance == null || provenance === 'measured' ? 'telemetry' : 'reported readings');

/**
 * C.9.6.3 (C963-11): "in service" (the commissioning lifecycle), "generating now" (the latest received interval) and
 * "generated in the period" are different questions. Generation earlier in the period is never taken as evidence that
 * the facility is operating now; a measured zero in daylight, a night-time zero, stale data and no telemetry are each
 * shown for what they are.
 */
export function currentOperation(s: Site, now = Date.now()): Answer {
  const q = 'Is it generating now?';
  if (s.lifecycle === 'planned') return { q, a: 'Not applicable', tone: 'neutral', detail: 'Planned facility, not in service', tab: 'commissioning' };
  const fresh = s.telemetryFreshness ?? (s.latestIntervalAt ? 'stale' : 'unavailable');
  if (fresh === 'unavailable' || !s.latestIntervalAt) return { q, a: 'Unknown — no telemetry', tone: 'warn', detail: 'Commissioned, but Tropos has received no interval data; current operation cannot be confirmed', tab: 'data' };
  // C.10.8: readings that come by file say what was, never what is. That is not a fault of a connection.
  if (s.dataByFile) return { q, a: 'Not known from a file', tone: 'neutral', detail: `Readings come by file, up to ${onDay(s.latestIntervalAt, s.timezone)}`, tab: 'data' };
  const sim = s.latestProvenance === 'simulated' ? 'simulated data · ' : '';
  if (fresh === 'stale') return { q, a: 'Unknown — data stale', tone: 'warn', detail: `${sim}last interval ${ago(s.latestIntervalAt, now)}; current state cannot be confirmed`, tab: 'data' };
  const h = localHour(s.latestIntervalAt, s.timezone ?? 'America/Grenada');
  const day = h >= DAYLIGHT[0]! && h < DAYLIGHT[1]!;
  if (s.latestGenerationKwh == null) return { q, a: 'No generation channel', tone: 'warn', detail: `${sim}recent data arrives, but without generation values`, tab: 'data' };
  if (s.latestGenerationKwh > 0) return { q, a: 'Generating', tone: 'ok', detail: `${sim}${(s.latestGenerationKwh * 4).toFixed(1)} kW average in the latest 15 minutes (${ago(s.latestIntervalAt, now)})`, tab: 'performance' };
  return day
    ? { q, a: 'Zero output in daylight', tone: 'danger', detail: `${sim}latest interval reports 0 kWh during daylight; check inverters and alarms`, tab: 'maintenance' }
    : { q, a: 'Night — none expected', tone: 'neutral', detail: `${sim}latest interval is outside daylight hours (0 kWh is expected)`, tab: 'performance' };
}

export function siteAnswers(s: Site, now = Date.now(), work: Work = { overdue: 0, open: 0, awaiting: 0, mine: true }): Answer[] {
  const planned = s.lifecycle === 'planned';
  const na = (q: string, tab?: string): Answer => ({ q, a: 'Not applicable', tone: 'neutral', detail: 'Planned facility, not in service', tab });
  const simulated = s.provenance?.generation === 'simulated';
  const up = !planned && s.generationKwh != null ? s.underperformance : null;
  // Irradiance-adjusted findings carry the performance ratio; otherwise generation against the expected-yield model.
  const ratio = up ? up.ratio : null;
  const label = (r: number) => (up?.basis === 'irradiance-adjusted' ? `PR ${Math.round(r * 100)} %` : `${Math.round(r * 100)} % of expected`);
  const low = !planned ? s.recentLow ?? null : null, flagged = (up != null && up.severity !== 'none') || low != null;
  const now0 = currentOperation(s, now);
  const fresh = s.telemetryFreshness ?? 'unavailable', byFile = !!s.dataByFile, share = received(s) ?? 0, nights = nightsOnly(s);
  const out: Answer[] = [];
  out.push(planned ? { q: 'Is it in service?', a: 'Planned', tone: 'neutral', detail: s.commissionedOn ? `Target commissioning ${onDay(s.commissionedOn)} (a plan, not a date of operation)` : 'Not yet commissioned', tab: 'commissioning' }
    : { q: 'Is it in service?', a: 'Commissioned', tone: 'ok', detail: s.commissionedOn ? `In service since ${onDay(s.commissionedOn)}` : 'Commissioning date not recorded', tab: 'commissioning' });
  out.push(now0);
  out.push(planned ? na('Is it performing?') : s.generationKwh == null ? { q: 'Is it performing?', a: '—', tone: 'neutral', detail: 'No generation data in this period — not zero; not assessed', tab: 'data' }
    : ratio == null ? { q: 'Is it performing?', a: '—', tone: 'neutral', detail: `${fmtNumber(s.generationKwh, 0)} kWh generated in the period; no expectation to compare with`, tab: 'performance' }
    : low && up!.severity !== 'investigate' ? { q: 'Is it performing?', a: `Last 7 days: ${share7(low)}`, tone: low.severity === 'investigate' ? 'danger' : 'warn', detail: `Below the mark from ${days7(low)}. Over the whole period: ${label(ratio)}, ${fmtNumber(s.generationKwh, 0)} kWh (an estimate that does not know the weather)`, tab: 'performance' }
    : flagged ? { q: 'Is it performing?', a: label(ratio), tone: up!.severity === 'investigate' ? 'danger' : 'warn', detail: `${fmtNumber(s.generationKwh, 0)} kWh in the period · ${up!.basis === 'irradiance-adjusted' ? 'below the performance-ratio threshold' : 'below the expected-yield model (an estimate)'}`, tab: 'performance' }
    : { q: 'Is it performing?', a: label(ratio), tone: 'ok', detail: `${fmtNumber(s.generationKwh, 0)} kWh in the period · ${up!.basis === 'irradiance-adjusted' ? 'performance ratio within threshold' : 'within the expected-yield model (an estimate)'}`, tab: 'performance' });
  out.push(s.openAlarms > 0 ? { q: 'Does it need attention?', a: `${s.openAlarms} open alarm${s.openAlarms === 1 ? '' : 's'}`, tone: 'danger', detail: 'Review and raise a work order', tab: 'maintenance' }
    : planned ? na('Does it need attention?', 'commissioning')
    : byFile ? { q: 'Does it need attention?', a: 'No alarms recorded', tone: 'neutral', detail: 'A file brings no alarms; the manufacturer’s portal may show some', tab: 'maintenance' }
    : fresh !== 'live' ? { q: 'Does it need attention?', a: 'No alarms received', tone: 'warn', detail: 'Without recent data, faults may not have been detected', tab: 'maintenance' }
    : { q: 'Does it need attention?', a: 'No open alarms', tone: 'ok', detail: 'Based on alarms Tropos received', tab: 'maintenance' });
  // null: it was not in service in this period (C.10.7), so nothing was expected of it.
  out.push(planned ? na('Is the data reliable?') : s.dataCompleteness == null ? { q: 'Is the data reliable?', a: 'Not applicable', tone: 'neutral', detail: 'Not in service in this period', tab: 'data' } : {
    q: 'Is the data reliable?', a: `${Math.round(share * 100)} % complete${byFile ? '' : fresh === 'stale' ? ' · stale' : fresh === 'unavailable' ? ' · none received' : ''}`, tab: 'data',
    tone: nights && (byFile || fresh === 'live') ? 'info' : byFile ? (share >= 0.95 ? 'ok' : 'warn') : fresh !== 'live' ? 'warn' : s.dataCompleteness >= 0.95 ? (simulated ? 'info' : 'ok') : s.dataCompleteness >= 0.8 ? 'warn' : 'danger',
    detail: `${simulated ? 'Simulated (synthetic) data · ' : ''}${nights ? 'all readings of the day (06:00–18:00), none at night: consumption at night is not known · ' : ''}share of expected 15-minute intervals received ${byFile && s.latestIntervalAt ? `up to the last file, ${onDay(s.latestIntervalAt, s.timezone)}` : 'in the period'}${s.latestIntervalAt && !byFile ? ` · latest ${ago(s.latestIntervalAt, now)}` : ''}`,
  });
  // C.10.3A: work that waits for this person counts too. "No action needed" used to stand above an open repair, and above a
  // finished job that only the customer can confirm.
  const w = work, first = 'The first of the above that applies';
  const nextFile = { a: 'Import the next file', tab: 'data', tone: 'info' as Tone, detail: s.latestIntervalAt ? `Readings end on ${onDay(s.latestIntervalAt, s.timezone)}` : first };
  const action: { a: string; tab: string; tone: Tone; detail: string } = planned ? { a: 'Complete commissioning', tab: 'commissioning', tone: 'info', detail: first }
    : now0.a === 'Zero output in daylight' ? { a: 'Investigate zero output', tab: 'maintenance', tone: 'danger', detail: first }
    : s.openAlarms > 0 ? { a: 'Resolve open alarms', tab: 'maintenance', tone: 'danger', detail: first }
    : byFile && s.generationKwh == null ? nextFile
    : !byFile && (fresh !== 'live' || s.generationKwh == null || ((s.dataCompleteness ?? 0) < 0.8 && !nights)) ? { a: 'Check the data connection', tab: 'data', tone: 'warn', detail: first }
    : w.mine && w.overdue ? { a: 'See to overdue work', tab: 'maintenance', tone: 'danger', detail: `${jobs(w.overdue)} past the due date` }
    : flagged ? { a: w.mine ? 'Investigate performance' : 'See why the output is low', tab: 'performance', tone: 'warn', detail: low ? 'The output check says what is known, and what is not' : first }
    : !w.mine && w.awaiting ? { a: 'Confirm finished work', tab: 'maintenance', tone: 'warn', detail: `${jobs(w.awaiting, 'finished ')} ${w.awaiting === 1 ? 'waits' : 'wait'} for you to confirm or dispute` }
    : w.mine && w.open ? { a: `See to ${jobs(w.open, 'open ')}`, tab: 'maintenance', tone: 'info', detail: 'Work is recorded here and not finished' }
    : byFile && fresh !== 'live' && w.mine ? nextFile
    : { a: 'No action needed', tab: w.open ? 'maintenance' : 'reports', tone: 'ok',
      detail: w.open ? `Your service provider has ${jobs(w.open, 'open ')} here${w.overdue ? `, ${w.overdue} past the due date` : ''}` : `No alarms, data gaps, low output or open work${byFile ? ` up to ${onDay(s.latestIntervalAt, s.timezone)}` : ''}${w.mine && w.awaiting ? `. ${jobs(w.awaiting, 'finished ')} ${w.awaiting === 1 ? 'waits' : 'wait'} for the customer to confirm` : ''}` };
  out.push({ q: 'What should I do?', a: action.a, tone: action.tone, detail: action.detail, tab: action.tab });
  const { amount, detail } = worth(s);
  out.push(planned ? na('What is the financial impact?') : !amount ? { q: 'What is the financial impact?', a: '—', tone: 'neutral', detail }
    : { q: 'What is the financial impact?', a: fmtMoney(amount.amountMinor, amount.currency), tone: 'info', detail, tab: 'reports' });
  return out;
}

export function SiteStatus({ site, work, period }: { site: Site; work?: Work; period?: string }) {
  const rows = siteAnswers(site, Date.now(), work);
  return (
    <Card title="Site at a glance" subtitle={`Answers from the data of ${period ?? 'this period'}; open a row to act on it`}>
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
