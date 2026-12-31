// Client reports (HTML for print/PDF, and CSV). REAP-branded, one renderer for the report family:
//   performance (monthly / custom period), annual (adds month-by-month trend), maintenance, inspection.
// Every figure carries its provenance and method; the data basis (synthetic / mixed / received) is stated
// on the cover, never assumed. Recommendations are advisory and say why, what data, assumptions and limits.
import { ENERGY_METHODOLOGY, formatMoney, hideMoney, KPI_METHODS, MONEY_KPIS, NIGHTS_MISSING, shareText, withoutMoney, type EnergySiteSummaryDto, type KpiValue, DEFAULT_TIMEZONE, csvCell, localDate } from '@tropos/shared';
import { alarmTimes, day as sayDay, integration, methodText, month as sayMonth, NO_IRRADIANCE, stampAt, words } from './report-words';
import { escapeHtml as esc } from './html';

export type ReportKind = 'performance' | 'annual' | 'maintenance' | 'inspection';
/** Where the readings of a period come from. `measured` only when a meter or device delivered every one of them; a file or the portal of a
 *  manufacturer is `reported`, also when it is only a part (C.10.9: until then both were called "measured"). */
export type DataBasis = 'none' | 'synthetic' | 'mixed' | 'reported' | 'measured';

export interface ReportFinding { defectClass: string; severity: string; equipmentRef: string | null; location: string | null; observation: string; deltaTC: number | null; recommendation: string | null; status: string; workOrderId: string | null; evidence: boolean }
export interface ReportInspection { id: string; kind: string; title: string; performedOn: string; standard: string | null; status: string; validityNote: string | null; irradianceWm2: number | null; findings: ReportFinding[] }
export interface Recommendation { title: string; why: string; data: string; assumptions: string; limitations: string; implications: string; priority: 'high' | 'medium' | 'low'; control: false }

/** C.9.6.2: the controlled-document block of a report revision (reference, revision, status, people, digest). */
export interface ReportControl {
  reference: string; revision: number; state: 'draft' | 'in_review' | 'changes_requested' | 'approved' | 'issued' | 'superseded' | 'withdrawn';
  preparedBy: string; preparedAt: string; approvedBy: string | null; approvedAt: string | null; issuedBy: string | null; issuedAt: string | null;
  contentSha256: string; synthetic: boolean;
  /** 3.2: the issued revision that this one takes the place of, and what the customer was told about it. */
  replaces?: { revision: number; issuedAt: string } | null; notice?: string | null;
}
/** 3.2 (Stage 5.1): whether the emission factor and the tariffs are confirmed, for which time and from where. 3.3 (Stage 6A): begins with a summary: what the readings show, what is estimated, what needs review. Says whether the tariff was confirmed; the days on
 *  which work was ordered and completed; which revision this one replaces, and why; times on the clock of the facility. No battery rows without a battery.
 *  Tariffs, data quality and document control stand in the order in which they are read. Readable on a phone.
 *  3.1 (Stage 5): the emission factor with its value, source and years, and no sentence about a factor where the territory has none; losses, deviation and
 *  specific yield say when they cover a part of the period only; a day of which only the night was read has no yield and no avoided emissions.
 *  3.0 (Stage 1, methodology tropos.energy.v2): self-consumption and savings only where the meters prove them, with the reason where they do not;
 *  the bill of solar and battery together beside the savings from the sun; what each figure rests on, with its denominator; "received" is no longer
 *  called "complete"; no "0 alarms" where nothing reports them; a small amount of energy is not printed as 0.
 *  2.9 (C.11I): where nothing reports faults to Tropos, inverter availability and the number of faults are not known (100 % and 0 before);
 *  alarms of one inverter that overlap count once.
 *  2.8 (C.11A): doubtful readings are in no day and no month, as in no total; a day of 23 or 25 hours can be complete; each indicator names the
 *  origin of its own channel; a month without data is "not known" and not 0.
 *  2.7 (C.10.9): readings from a file or a portal are called that, no longer "received telemetry".
 *  2.6 (C.10.9): a source without readings at night is named.
 *  2.5 (C.10.8A): days with data are counted in daylight, so the expected generation of a partly recorded day is another one. A report that was
 *  approved with the figure before and not yet issued goes back for review.
 *  2.4 (C.10.7): figures are judged over the days in service.
 *  2.3 (C.10.3B): an alarm shows the days it was raised and cleared at the facility; codes, dates and methods in words.
 *  2.2 (C.10.3A): days of the period without any data are listed and counted; 2.1 left them out and could call a period
 *  with silent days complete. */
export const RENDERER_VERSION = 'tropos.energy.report/3.3';

/** What the avoided emissions were calculated with, so that a reader can work them out again (docs/53 §6). */
export interface ReportFactor { id: string; kgPerKwh: number; method: string; source: string; vintage: string; status: 'verify' | 'approved'; /** What to know about a factor that does not stand (factorNote). Absent in a snapshot from before 3.2. */ note?: string | null }

/** C.9.6.3 (C963-10): a period is [from, to) in the site's time zone; it is shown as its first and last LOCAL day,
 *  inclusive, so the printed dates are exactly the days whose intervals are included. */
export function periodDays(period: { from: string; to: string }, timeZone: string): { first: string; last: string } {
  return { first: localDate(new Date(period.from), timeZone), last: localDate(new Date(new Date(period.to).getTime() - 1), timeZone) };
}

export interface ReportInput {
  /** Of a period that was not over: the end of its last whole day, and a mark for each figure up to it (modules/energy-reports.ts). Never printed. */
  settled?: { until: string; marks: Record<string, string> };
  kind?: ReportKind;
  /** C.9.6.2: present for a controlled report revision; absent for an ad-hoc preview. */
  control?: ReportControl;
  /** C.9.6.2: tariff assumptions behind estimated savings (financial; removed from restricted variants). */
  financial?: { importTariffMinorPerKwh: number | null; exportCreditMinorPerKwh: number | null; currency: string | null; source?: string; effectiveFrom?: string; effectiveTo?: string; confirmedAt?: string } | null;
  /** C.9.6.2: methodology and renderer identifiers captured in the snapshot. */
  methodology?: string;
  /** Stage 5: the factor of the territory. null: it has none, and no other is used. */
  emissionFactor?: ReportFactor | null;
  clientName?: string | null;
  timezone?: string;
  dataBasis?: DataBasis;
  site: EnergySiteSummaryDto & { commissionedOn: string | null };
  kpis?: KpiValue[];
  daily: { day: string; generationKwh: number | null; consumptionKwh: number | null; complete: boolean }[];
  monthly?: { month: string; generationKwh: number | null; completeness: number }[];
  alarms: { severity: string; message: string; raisedAt: string; clearedAt: string | null }[];
  /** C.11I: false when nothing reports faults to Tropos for this facility. Absent in reports from before. */
  faultsWatched?: boolean;
  workOrders: { kind: string; title: string; state: string; dueOn: string | null; findings: string | null; /** Days at the facility. Absent in reports from before 3.2. */ orderedOn?: string; completedOn?: string | null }[];
  inspections?: ReportInspection[];
  warranty?: { deviceId: string; status: string; manufacturerRef: string | null; faultDescription: string }[];
  recommendation: string | null;
  recommendations?: Recommendation[];
  generatedAt: string;
  showMoney: boolean;
}

/** The variant for a person without financial visibility: no savings, no tariffs, no money indicators, and no remark about them. */
export const restricted = <T extends Pick<ReportInput, 'site' | 'kpis'>>(r: T) => ({ showMoney: false as const, financial: null, site: hideMoney(r.site), kpis: r.kpis?.map(withoutMoney) });

const TITLES: Record<ReportKind, string> = { performance: 'Performance report', annual: 'Annual performance review', maintenance: 'Maintenance and reliability report', inspection: 'Inspection report' };
/** A review by months of less than eleven months is not called annual. */
const titleOf = (r: Pick<ReportInput, 'kind' | 'site'>) => (r.kind === 'annual' && Date.parse(r.site.period.to) - Date.parse(r.site.period.from) < 330 * 86_400_000 ? 'Performance review by month' : TITLES[r.kind ?? 'performance']);
const BASIS_CHIP: Record<DataBasis, string> = { none: 'NO TELEMETRY IN PERIOD', synthetic: 'SYNTHETIC DATA · SANDBOX REPORT', mixed: 'PARTLY SYNTHETIC DATA', reported: 'READINGS FROM A FILE OR PORTAL', measured: 'RECEIVED TELEMETRY' };
const PROV: Record<string, string> = { measured: 'Measured', simulated: 'Simulated', reported: 'Reported', calculated: 'Calculated', estimated: 'Estimated', unavailable: 'Not available' };

/** Empty cell for missing data (never 0). */
const f3 = (v: number | null) => (v == null ? '' : v.toFixed(3));
/** Whole kWh, except below 10: 0.24 kWh is not 0 kWh. */
const kwh = (v: number | null) => (v == null ? '—' : v >= 10_000 ? `${(v / 1000).toFixed(1)} MWh` : `${(v > 0 && v < 10 ? Number(v.toFixed(2)) : Math.round(v)).toLocaleString('en-GB')} kWh`);
/** The share of the readings as the table of indicators has it: rounded twice, 96.146 % stood as 96.1 % in the box and 96.2 % in the table. */
const received = (r: Pick<ReportInput, 'kpis' | 'site'>) => { const k = r.kpis?.find((x) => x.id === 'data_completeness')?.value; return k != null ? `${k.toFixed(1)}%` : pct(r.site.dataCompleteness); };
const pct = (v: number | null) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);

function chart(daily: { label: string; a: number | null; b: number | null; complete: boolean }[], aria: string): string {
  if (!daily.length) return '<p class="sub">No data in this period.</p>';
  const W = 680, H = 180, P = 28;
  const max = Math.max(1, ...daily.flatMap((d) => [d.a ?? 0, d.b ?? 0]));
  const per = (W - P) / daily.length;
  const bw = Math.max(2, daily.every((d) => d.b == null) ? per - 2 : per / 2 - 1); // not from the first day: it may have no data
  const bars = daily.map((d, i) => {
    const x = P + i * per;
    const g = ((d.a ?? 0) / max) * (H - 20), c = ((d.b ?? 0) / max) * (H - 20); // no bar without a value; ◌ marks a day with gaps, a shaded band the days without any data
    return `<rect x="${x}" y="${H - g}" width="${bw}" height="${g}" fill="#00918A"/>${d.b == null ? '' : `<rect x="${x + bw + 1}" y="${H - c}" width="${bw}" height="${c}" fill="#B5650A"/>`}${d.complete || (d.a == null && d.b == null) ? '' : `<text x="${x + bw / 2}" y="${H + 12}" font-size="9" text-anchor="middle" fill="#7A4E06">◌</text>`}`;
  }).join('');
  let bands = '';
  for (let i = 0; i < daily.length; i++) {
    let n = 0; while (daily[i + n] && daily[i + n]!.a == null && daily[i + n]!.b == null) n++;
    if (!n) continue;
    const x = P + i * per, w = n * per;
    bands += `<rect x="${x.toFixed(1)}" y="20" width="${w.toFixed(1)}" height="${H - 20}" fill="#EFEDE8" class="none"/>${w > 44 ? `<text x="${(x + w / 2).toFixed(1)}" y="${H / 2 + 12}" font-size="9" text-anchor="middle" fill="#54576A">no data</text>` : ''}`;
    i += n - 1;
  }
  // About five dates below the bars: without them a gap cannot be placed.
  const step = Math.max(1, Math.ceil(daily.length / 5)), shown = daily.map((_, i) => i).filter((i) => i % step === 0 && i <= daily.length - 1 - step / 2).concat(daily.length - 1);
  const dates = shown.map((i, k) => `<text${k !== 0 && k !== 2 && i !== daily.length - 1 ? ' class="mid"' : ''} x="${(P + (i + 0.5) * per).toFixed(1)}" y="${H + 26}" font-size="9" text-anchor="${i === daily.length - 1 && i ? 'end' : i ? 'middle' : 'start'}" fill="#5F6270">${esc(daily[i]!.label)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H + 30}" width="100%" role="img" aria-label="${esc(aria)}"><line x1="${P}" x2="${W}" y1="${H}" y2="${H}" stroke="#D8D5CF"/>${bands}${bars}<text x="0" y="12" font-size="9" fill="#5F6270">${Math.round(max).toLocaleString('en-GB')} kWh</text>${dates}</svg>`;
}

function kpiValue(k: KpiValue, r: ReportInput): string {
  if (k.value == null) return '—';
  if (MONEY_KPIS.has(k.id)) { const currency = r.site.estimatedSavings?.currency ?? r.site.systemSavings?.currency; return r.showMoney && currency ? formatMoney({ amountMinor: k.value, currency }) : '—'; }
  if (k.unit === 'kWh') return kwh(k.value);
  if (k.unit === 'kg CO₂') return `${(k.value / 1000).toFixed(2)} t CO₂`;
  if (k.unit === '%') return `${k.value.toFixed(1)}%`;
  return `${k.value.toLocaleString('en-GB')}${k.unit === 'count' ? '' : ` ${k.unit}`}`;
}

// C.9.6.1 (C961-10): zero, not assessed and not applicable are different statements. A planned facility has no
// generation, expectation or fault monitoring to report; a period without data has no basis for an expectation.
const NOT_APPLICABLE = 'Not applicable — planned facility, not in service';
const planned = (r: ReportInput) => r.site.lifecycle === 'planned';
type Day = ReportInput['daily'][number];
type Dates = { period: { from: string; to: string }; commissionedOn?: string | null; closedOn?: string | null };
const inService = (s: Dates, day: string) => (!s.commissionedOn || day >= s.commissionedOn) && (!s.closedOn || day <= s.closedOn);
/** Every local day of the period, up to the day the report was made, on which the facility was in service or sent something. `daily`
 *  holds only days with at least one record; a day in service with none is a day without data, not a day that does not exist. Before
 *  the commissioning and after the closing nothing is expected, so nothing is missing (C.10.7). */
export function reportDays(r: Pick<ReportInput, 'daily' | 'generatedAt' | 'timezone'> & { site: Dates }): Day[] {
  const tz = r.timezone ?? DEFAULT_TIMEZONE, p = periodDays(r.site.period, tz), today = localDate(new Date(r.generatedAt), tz);
  const last = p.last < today ? p.last : today, have = new Map(r.daily.map((d) => [d.day, d])), out: Day[] = [];
  for (let t = Date.parse(p.first); t <= Date.parse(last); t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    const sent = have.get(day);
    if (sent || inService(r.site, day)) out.push(sent ?? { day, generationKwh: null, consumptionKwh: null, complete: false });
  }
  return out;
}
/** The same for the months of an annual review: a month with no record is a month without data. */
export function reportMonths(r: Parameters<typeof reportDays>[0] & Pick<ReportInput, 'monthly'>): { month: string; generationKwh: number | null; completeness: number }[] {
  const have = new Map((r.monthly ?? []).map((m) => [m.month.slice(0, 7), m]));
  return [...new Set(reportDays(r).map((d) => d.day.slice(0, 7)))].map((month) => ({ month, generationKwh: have.get(month)?.generationKwh ?? null, completeness: have.get(month)?.completeness ?? 0 }));
}
/** Said once, where the reader begins: a facility that was in service for only part of the period, and why. */
function serviceNote(s: Dates & { name: string }, tz: string): string {
  const p = periodDays(s.period, tz), began = s.commissionedOn && s.commissionedOn > p.first ? s.commissionedOn : null, ended = s.closedOn && s.closedOn < p.last ? s.closedOn : null;
  if (!began && !ended) return '';
  if (ended && ended < p.first) return `<div class="note"><strong>Closed facility.</strong> ${esc(s.name)} was closed after ${esc(sayDay(ended))}, before this period began. No readings are expected and none are missing.</div>`;
  const all = (Date.parse(p.last) - Date.parse(p.first)) / 86_400_000 + 1, days = (Date.parse(ended ?? p.last) - Date.parse(began ?? p.first)) / 86_400_000 + 1;
  return `<div class="note"><strong>In service on ${days} of the ${all} days of this period.</strong> ${esc(s.name)} ${[began ? `was commissioned on ${esc(sayDay(began))}` : '', ended ? `was closed after ${esc(sayDay(ended))}` : ''].filter(Boolean).join(' and ')}. Readings are expected only for the days in service; the shares below are of those days.</div>`;
}
const silent = (d: Day) => d.generationKwh == null && d.consumptionKwh == null;
/** What was received, in one sentence a customer can check against the completeness figure. */
function coverage(days: Day[]): string {
  const n = days.length, complete = days.filter((d) => d.complete).length, none = days.filter(silent).length, part = n - complete - none;
  if (complete === n) return n === 1 ? 'A reading was received for every quarter hour of the day.' : `A reading was received for every quarter hour of all ${n} days in the period.`;
  const rest = [part ? `${part} had gaps or ${part === 1 ? 'was' : 'were'} partial` : '', none ? `${none} had no data` : ''].filter(Boolean).join(' and ');
  return `${complete} of ${n} days were complete; ${rest}. Totals include only data received; gaps are not filled.`;
}
/** What the figures rest on. That a reading arrived does not mean that every meter was in it: the denominators are shown side by side. */
export function evidenceRows(r: ReportInput): { id: string; label: string; have: number; of: number; unit: string }[] {
  const e = r.site.solarEvidence; if (!e || !e.expectedQuarters) return [];
  const channel = (id: string, label: string, have: number | null) => (have == null ? [] : [{ id, label, have, of: e.expectedQuarters, unit: 'quarter hours' }]);
  return [
    ...channel('generation', 'Generation', e.readings.generation), { id: 'generation_daylight', label: 'Generation, 06:00 to 18:00', have: e.daylightGeneration, of: e.expectedDaylight, unit: 'quarter hours' },
    ...channel('consumption', 'Consumption', e.readings.consumption), ...channel('grid_import', 'Grid import', e.readings.gridImport), ...channel('grid_export', 'Grid export', e.readings.gridExport),
    ...channel('battery_charge', 'Battery charge', e.readings.batteryCharge), ...channel('battery_discharge', 'Battery discharge', e.readings.batteryDischarge),
    ...(e.generationKwh > 0 ? [{ id: 'supported_solar_energy', label: `Solar energy with a reading of ${e.battery ? 'the export and the battery' : 'the export'} beside it`, have: e.supportedKwh, of: e.generationKwh, unit: 'kWh' },
      ...(e.supportedKwh > 0 ? [{ id: 'compared_solar_energy', label: 'Of it, compared with consumption and grid import', have: Math.min(e.comparison.comparedKwh, e.supportedKwh), of: e.supportedKwh, unit: 'kWh' }] : [])] : []),
  ];
}
const daysWithData = (r: ReportInput) => r.daily.filter((d) => d.generationKwh != null).length;

function kpiRows(r: ReportInput): [string, string, string, string][] {
  const s = r.site;
  if (planned(r)) {
    const rows = r.kpis?.length ? r.kpis.map((k) => KPI_METHODS.find((x) => x.id === k.id)!.name)
      : ['Generation', 'Expected generation', 'Performance ratio', 'Self-consumption', 'Estimated savings', 'Readings received'];
    return rows.map((name) => [name, '—', 'Not applicable', NOT_APPLICABLE]);
  }
  const noExpectation = daysWithData(r) === 0;
  if (r.kpis?.length) {
    // A facility without a battery has no battery figures that could be missing.
    const battery = s.devices.some((d) => d.kind === 'battery') || r.kpis.some((k) => /^battery_/.test(k.id) && (k.value != null || (k.note && !/no battery data/.test(k.note) && k.id === 'battery_round_trip')));
    return r.kpis.filter((k) => battery || !/^battery_/.test(k.id)).map((k) => {
      const m = KPI_METHODS.find((x) => x.id === k.id)!;
      const money = MONEY_KPIS.has(k.id) && !r.showMoney;
      if (noExpectation && /expected|deviation/.test(k.id)) return [m.name, '—', 'Not assessed', 'Not assessed — no days with generation data in the period, so there is no basis for an expectation'];
      return [m.name, money ? '—' : kpiValue(k, r), money ? 'Not shared with your role' : PROV[k.provenance]!, methodText(k, r.kpis!)];
    });
  }
  return [
    ['Generation', kwh(s.generationKwh), PROV[s.provenance.generation]!, 'Sum of the complete 15-minute readings; missing readings are not counted as zero.'],
    noExpectation ? ['Expected generation', '—', 'Not assessed', 'Not assessed — no days with generation data in the period'] : ['Expected generation', kwh(s.expectedKwh), 'Estimated', 'kWp × reference yield × days with data'],
    ['Performance ratio', pct(s.performanceRatio), s.performanceRatio == null ? 'Not available' : 'Calculated', s.performanceRatio == null ? NO_IRRADIANCE : 'IEC 61724-1 simplified'],
    ['Self-consumption', pct(s.selfConsumption), s.selfConsumption == null ? 'Not available' : 'Calculated', methodText({ id: 'self_consumption', value: s.selfConsumption, note: s.figureNotes?.selfConsumption ?? undefined }, [])],
    ['Estimated savings from solar energy', r.showMoney && s.estimatedSavings ? formatMoney(s.estimatedSavings) : '—', !r.showMoney ? 'Not shared with your role' : s.estimatedSavings ? 'Estimated' : 'Not available', methodText({ id: 'estimated_savings', value: s.estimatedSavings?.amountMinor ?? null, note: s.figureNotes?.estimatedSavings ?? undefined }, [])],
    ['Readings received', pct(s.dataCompleteness), 'Calculated', methodText({ id: 'data_completeness', value: s.dataCompleteness }, [])],
  ];
}

/** Advisory recommendations derived from the report's own data. Never control actions. */
export function deriveRecommendations(r: Pick<ReportInput, 'kpis' | 'inspections' | 'site' | 'recommendation'> & Partial<Pick<ReportInput, 'workOrders'>>): Recommendation[] {
  const out: Recommendation[] = [];
  const k = (id: string) => r.kpis?.find((x) => x.id === id);
  const dev = k('performance_deviation');
  // Work that was finished in the period may have removed the reason, and may not have: only the readings after it can say.
  const repaired = (r.workOrders ?? []).filter((w) => w.kind === 'corrective' && w.state === 'done');
  if (dev?.value != null && dev.value < -10 && repaired.length) out.push({ priority: 'medium', title: 'Confirm that the output has recovered',
    why: `Generation was ${Math.abs(dev.value).toFixed(1)}% below the expected-yield model over the whole period. Corrective work was completed: ${repaired.map((w) => `${w.title}${w.completedOn ? ` (${sayDay(w.completedOn)})` : ''}`).join('; ')}.`, data: 'Interval generation versus DC capacity × reference yield for days with data, and the work orders of this report.',
    assumptions: 'The reference yield represents typical irradiance for the period.', limitations: 'The figure covers the days before and after the work together. A completed order does not show that the output has recovered.',
    implications: 'Compare whole days after the work with the expected output. If they are still low, the cause has not been found.', control: false });
  else if (dev?.value != null && dev.value < -10) out.push({ priority: 'high', title: 'Investigate generation shortfall',
    why: `Generation was ${Math.abs(dev.value).toFixed(1)}% below the expected-yield model.`, data: 'Interval generation versus DC capacity × reference yield for days with data.',
    assumptions: 'The reference yield represents typical irradiance for the period.', limitations: 'Expected generation is a model estimate; a cloudy month can explain part of the gap. Confirm with irradiance data or an on-site check.',
    implications: 'If confirmed, lost energy is billed by the utility instead of supplied by the plant; a site visit or thermal inspection is the next step.', control: false });
  const comp = k('data_completeness');
  if (comp?.note === NIGHTS_MISSING) out.push({ priority: 'low', title: 'Readings at night, if consumption matters', // C.10.9: nothing is broken, and nothing has to be restored
    why: 'All readings between 06:00 and 18:00 were received; the source has none at night.', data: 'Count of received versus expected intervals, by hour of the day.',
    assumptions: 'The plant generates nothing at night.', limitations: 'Consumption and grid energy at night are not in the totals of this report; they are not filled or estimated.',
    implications: 'Generation, performance and the savings from own use are not affected. For the energy bought at night, export the whole day from the portal.', control: false });
  else if (comp?.value != null && comp.value < 95) out.push({ priority: 'medium', title: 'Restore data completeness',
    why: `Only ${comp.value.toFixed(1)}% of expected 15-minute intervals were received.`, data: 'Count of received versus expected intervals (96 per day).',
    assumptions: 'Missing intervals are communication gaps, not plant downtime.', limitations: 'Totals in this report exclude gaps; they are not filled or estimated.',
    implications: 'Performance, savings and emissions figures understate the period until the data path is fixed.', control: false });
  const inv = k('inverter_availability');
  if (inv?.value != null && inv.value < 98) out.push({ priority: 'high', title: 'Review inverter faults',
    why: `Inverter availability was ${inv.value.toFixed(1)}%, from major or critical inverter alarms during daylight.`, data: 'Inverter alarm raise and clear times.',
    assumptions: 'An inverter with an open major/critical alarm is treated as unavailable.', limitations: 'Alarm-based; partial derating is not captured.',
    implications: 'Unavailable inverter capacity is lost generation; check warranty cover before replacing parts.', control: false });
  for (const i of r.inspections ?? []) for (const f of i.findings) {
    if ((f.status === 'open' || f.status === 'work_ordered') && f.recommendation && (f.severity === 'critical' || f.severity === 'major')) {
      out.push({ priority: f.severity === 'critical' ? 'high' : 'medium', title: `${words(f.defectClass)} at ${f.equipmentRef ?? f.location ?? 'site'}`,
        why: f.observation, data: `${i.title} (${sayDay(i.performedOn)})${f.deltaTC != null ? `, ΔT ${f.deltaTC} °C` : ''}.`, assumptions: 'Finding as recorded by the inspector.', limitations: i.validityNote ?? 'Single inspection; re-check after remediation.',
        implications: f.severity === 'critical' ? 'Safety or asset risk: resolve before routine work.' : 'Unresolved defects tend to grow and reduce yield.', control: false });
    }
  }
  if (r.recommendation) out.push({ priority: 'low', title: 'Align EV charging with solar surplus', why: r.recommendation, data: 'Hourly generation and site load profile.',
    assumptions: 'Charging demand is flexible within the working day.', limitations: 'Advisory only; Tropos does not control chargers, inverters or batteries.',
    implications: 'More EV energy from on-site solar lowers grid import and charging cost; vehicles must still meet departure needs.', control: false });
  return out;
}

/** Printing (C.10.3A): colours that carry meaning are printed (the chart's key, REAP's header), and a long table may
 *  continue on the next page, between rows, instead of leaving the rest of a page empty. */
export const REPORT_CSS = `@page{size:A4;margin:16mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:Archivo,'Helvetica Neue',Arial,sans-serif;color:#14151A;margin:0;font-size:12px;line-height:1.45}
td{overflow-wrap:break-word}.ctl{break-inside:avoid-page}.ctl td{overflow-wrap:anywhere}
header{background:#0E2E30;color:#F6F5F2;padding:18px 22px;display:flex;justify-content:space-between;align-items:center}
.brand{font-weight:700;letter-spacing:.06em}.brand i{display:inline-block;width:9px;height:9px;border-radius:50%;background:#E3E52C;margin-right:8px}
.chip{font:500 10px 'JetBrains Mono',monospace;background:#2E2410;color:#D8C79C;border:1px solid #55400F;padding:3px 7px;border-radius:5px}
.chip.ok{background:#0F3A2E;color:#BFE8D4;border-color:#1F6B52}
main{padding:18px 22px}h1{font-size:20px;margin:0 0 2px}h2{font-size:13px;margin:18px 0 6px;text-transform:uppercase;letter-spacing:.06em;color:#174C4F}
h3{font-size:12px;margin:10px 0 4px}h2,h3,.legend{break-after:avoid-page}tr,svg,.rec,.note,.tiles{break-inside:avoid-page}thead{display:table-header-group}
.sub{color:#54576A;margin:0 0 10px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:5px 6px;border-bottom:1px solid #EFEDE8;vertical-align:top}
th{font:500 9.5px 'JetBrains Mono',monospace;text-transform:uppercase;color:#6B6E7A}td.n{text-align:right;font-variant-numeric:tabular-nums}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0}.tile{border:1px solid #EFEDE8;border-radius:8px;padding:8px 10px}
.tile b{display:block;font-size:16px}.tile span{font:500 9px 'JetBrains Mono',monospace;text-transform:uppercase;color:#6B6E7A}
.legend span{margin-right:12px}.legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px;vertical-align:-1px}
.note{background:#FDF6E7;border:1px solid #EBD9B4;color:#7A4E06;padding:8px 10px;border-radius:8px;margin-top:8px}
.rec{border-left:3px solid #00918A;padding:4px 10px;margin:8px 0}.rec.high{border-color:#B3261E}.rec.medium{border-color:#B5650A}.rec dl{margin:4px 0;display:grid;grid-template-columns:90px 1fr;gap:2px 8px}.rec dt{color:#6B6E7A}.rec dd{margin:0}
footer{color:#6B6E7A;font-size:10px;padding:10px 22px;border-top:1px solid #EFEDE8}
table.sum th{width:150px;font:600 12px Archivo,'Helvetica Neue',Arial,sans-serif;text-transform:none;color:#174C4F}
@media screen and (max-width:600px){header,main,footer{padding-left:14px;padding-right:14px}header{gap:10px}body{font-size:14px}h2{font-size:14px}th,td{padding:6px 4px}.sub{font-size:13px}
.tiles{grid-template-columns:repeat(2,1fr)}.tile span,th{font-size:10.5px}svg text{font-size:18px}svg .mid{display:none}
table.sum tr,table.ind tr{display:block;border-bottom:1px solid #EFEDE8;padding:6px 0}table.sum th,table.sum td{display:block;width:auto;border:0;padding:2px 0}
table.ind thead{display:none}table.ind tr{display:grid;grid-template-columns:1fr auto;column-gap:12px}table.ind td{border:0;padding:1px 0}table.ind td:first-child{font-weight:600}table.ind td:nth-child(3){grid-column:1/-1;color:#54576A}table.ind td:nth-child(4){grid-column:1/-1;font-size:13px;color:#54576A}
.rec dl{display:block}.rec dt{margin-top:4px}footer{font-size:12px}}
`;

export const STATE_TEXT: Record<ReportControl['state'], string> = {
  draft: 'Draft — not reviewed, approved or issued', in_review: 'In review — not approved or issued', changes_requested: 'Returned for changes — not approved or issued',
  approved: 'Approved — not yet issued', issued: 'Issued', superseded: 'Superseded by a later revision', withdrawn: 'Withdrawn',
};
function controlRows(r: Pick<ReportInput, 'control' | 'generatedAt' | 'timezone'>): string {
  const c = r.control, stamp = (at: string | null) => stampAt(at, r.timezone ?? DEFAULT_TIMEZONE);
  const rows: [string, string][] = c ? [
    ['Reference', `${c.reference} · revision ${c.revision}`],
    ...(c.replaces ? [['Replaces', `Revision ${c.replaces.revision}, issued ${stamp(c.replaces.issuedAt)}, which is kept unchanged as a record.${c.notice ? ` ${c.notice}` : ''}`] as [string, string]] : []),
    ['Status', STATE_TEXT[c.state] + (c.synthetic ? ' (synthetic demonstration record)' : '')],
    ['Prepared', `${c.preparedBy} · ${stamp(c.preparedAt)}`],
    ['Reviewed and approved', c.approvedBy ? `${c.approvedBy} · ${stamp(c.approvedAt)}` : 'Not yet'],
    ['Issued', c.issuedBy ? `${c.issuedBy} · ${stamp(c.issuedAt)}` : 'Not issued'],
    ['Content digest', `SHA-256 ${c.contentSha256} of the report's material content (an integrity check, not a digital signature)`],
    ['Approval boundary', 'Approval is recorded in Tropos by the named reviewer. Tropos adds no signature, stamp or professional certification; any professional sign-off required by contract or regulation happens outside Tropos. Issuing does not send the report anywhere.'],
    ['Data', `Material content captured ${stamp(r.generatedAt)}; later changes to the data appear only in a new revision.`],
  ] : [
    ['Status', '<strong>Preview — generated from current data; not a controlled report, not reviewed, approved or issued</strong>'],
    ['Revision', `Generated ${stamp(r.generatedAt)} from the data held at that time; regenerating may change figures as data arrives`],
    ['Review and approval', 'Controlled reports are prepared, reviewed by a second person, approved and issued in the Reports workspace. Tropos adds no signature, stamp or professional certification and does not send reports.'],
  ];
  return `<table class="ctl"><tbody>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${k === 'Status' && !c ? v : esc(v)}</td></tr>`).join('')}</tbody></table>`;
}

/** What a reader wants to know first, in three parts that are not to be confused: what was read, what is worked out from an assumption, and what only a person can
 *  settle. Every figure is one of the tables below, and nothing is concluded that they do not say. */
function summary(r: ReportInput, days: Day[]): string {
  const s = r.site, k = (id: string) => r.kpis?.find((x) => x.id === id), gen = k('generation')?.value ?? s.generationKwh, dev = k('performance_deviation')?.value, exp = k('expected_generation')?.value;
  const performance = !r.kind || r.kind === 'performance' || r.kind === 'annual', open = r.workOrders.filter((w) => !['done', 'cancelled'].includes(w.state)).length, done = r.workOrders.filter((w) => w.state === 'done').length;
  const findings = (r.inspections ?? []).flatMap((i) => i.findings), left = findings.filter((f) => f.status === 'open' || f.status === 'work_ordered').length, n = (x: number, one: string, more: string) => `${x} ${x === 1 ? one : more}`;
  const still = k('plant_availability')?.value, hours = still == null || !s.solarEvidence ? 0 : ((1 - still / 100) * s.solarEvidence.daylightGeneration) / 4;
  const known = [gen == null ? 'No generation was read in this period.' : `The facility generated ${kwh(gen)}${r.dataBasis === 'reported' ? ', according to the file or portal that supplied the readings' : ''}.`,
    gen != null && hours >= 0.25 ? `In about ${n(Number(hours.toFixed(1)), 'hour', 'hours')} of daylight the readings show no generation.` : '',
    r.daily.length ? coverage(days).replace(/ Totals include.*$/, '') : '',
    performance ? '' : `${n(done, 'work order was', 'work orders were')} completed${open ? `; ${open} ${open === 1 ? 'is' : 'are'} still open` : ''}.${findings.length ? ` Inspections recorded ${n(findings.length, 'finding', 'findings')}, ${left ? `${left} of them not settled` : findings.length === 1 ? 'which is settled' : 'all of them settled'}.` : ''}`];
  const saving = k('estimated_savings'), money = r.showMoney && performance ? (saving?.value != null ? `Savings from solar energy: ${kpiValue(saving, r)}${saving.partial ? ', for a part of the period only' : ''}, ${s.tariffsConfirmed ? 'at the confirmed tariff' : 'at a tariff that nobody has confirmed yet'}.` : saving ? 'Savings from solar energy are not stated, because the readings do not prove them; the table below says what is missing.' : '') : '';
  const compared = performance && dev != null && exp != null && daysWithData(r) ? `Generation was ${Math.abs(dev) < 0.05 ? 'equal to' : `${Math.abs(dev).toFixed(1)}% ${dev < 0 ? 'below' : 'above'}`} the ${kwh(exp)} expected for the days with readings. The expectation comes from the reference yield of the facility and does not know the weather.` : '';
  const ask = [dev != null && dev < -10 && daysWithData(r) ? (done ? 'Whether the output has recovered since the work was completed.' : 'Why the output was low. The readings do not show the cause.') : '',
    r.showMoney && performance && !s.tariffsConfirmed && saving?.value != null ? 'Whether the tariff is the one on the bill.' : '',
    open ? `${n(open, 'work order is', 'work orders are')} open.` : '', left ? `${n(left, 'inspection finding needs', 'inspection findings need')} a decision or a repair.` : ''].filter(Boolean);
  const rows = [['What the readings show', known], ['What is estimated', [compared, money]], ['What needs review', ask.length ? ask : ['Nothing in this report is waiting for a decision. This says nothing about the condition of the installation.']]] as [string, string[]][];
  return `<section><h2>Summary</h2><table class="sum"><tbody>${rows.map(([a, b]) => [a, b.filter(Boolean).join(' ')]).filter(([, b]) => b).map(([a, b]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(b)}</td></tr>`).join('')}</tbody></table></section>`;
}

/** A report of a month that is not over: its figures end on the day it was prepared, whatever the title of the period says (stage 1). */
const runningNote = (r: ReportInput) => (new Date(r.generatedAt) < new Date(r.site.period.to) ? `<div class="note"><strong>This period is not over.</strong> Every figure of this report ends on ${esc(sayDay(localDate(new Date(r.generatedAt), r.timezone ?? DEFAULT_TIMEZONE)))}, the day it was prepared, and none of them is a figure of the whole period.</div>` : '');
export function reportHtml(r: ReportInput): string {
  const kind = r.kind ?? 'performance';
  const basis = r.dataBasis ?? 'synthetic';
  const s = r.site;
  const tz = r.timezone ?? DEFAULT_TIMEZONE;
  const days = reportDays(r);
  const evidence = evidenceRows(r);
  const recs = r.recommendations ?? deriveRecommendations(r);
  const showPerf = kind === 'performance' || kind === 'annual';
  const showMaint = kind !== 'inspection';
  const showInsp = kind === 'inspection' || kind === 'maintenance' || kind === 'annual';
  const avoided = r.kpis?.find((x) => x.id === 'avoided_emissions')?.value ?? (s.avoidedKgCo2 || null);
  // Nothing recorded where nothing reports is not "0": the sentence in the table says so (C.11I).
  const alarmsBy = (basis === 'none' || r.faultsWatched === false) && !r.alarms.length ? 'not known' : ['critical', 'major', 'minor', 'info'].map((sev) => `${words(sev)} ${r.alarms.filter((a) => a.severity === sev).length}`).join(' · ');
  const section = (title: string, html: string) => `<section><h2>${esc(title)}</h2>${html}</section>`;
  // The equipment as a person knows it. A device that is no longer in the list keeps its reference, so that the claim can be found.
  const equipment = (id: string) => { const d = s.devices.find((x) => x.id === id); return d ? `${words(d.kind)} · ${d.manufacturer} ${d.model}` : `Equipment not in the list above (${id})`; };
  const isPlanned = planned(r);
  // Faults can only be absent where something was watching: a planned facility has no monitoring; a period without
  // telemetry may have faults nobody detected.
  const noFaultsText = isPlanned ? 'Not monitored — the facility is planned and not in service, so no fault monitoring applies.'
    : basis === 'none' ? 'No alarms were received, but no telemetry arrived in this period either: faults may not have been detected.'
    : basis === 'reported' || r.faultsWatched === false ? 'No alarms or maintenance recorded in this period. ' + (basis === 'reported' ? 'A file or a portal brings no faults of the equipment into Tropos' : 'Nothing reports the faults of the equipment to Tropos') + ': only those that somebody recorded are known.'
    : 'No alarms or maintenance recorded in this period.';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titleOf(r))} — ${esc(s.name)}</title>
<style>
${REPORT_CSS}</style></head><body>
<header><div class="brand"><i></i>REAP · TROPOS ENERGY</div><span class="chip${basis === 'measured' ? ' ok' : ''}">${esc(s.recordKind === 'synthetic' && (basis === 'reported' || basis === 'measured') ? 'SYNTHETIC DATA · SANDBOX REPORT' : BASIS_CHIP[basis])}</span></header>
<main>
<p class="sub" style="margin:0">${esc(titleOf(r))}${r.clientName ? ` · prepared for ${esc(r.clientName)}` : ''}${r.control ? ` · <strong>${esc(r.control.reference)} rev. ${r.control.revision}</strong> · ${esc(STATE_TEXT[r.control.state])}` : ' · preview'}</p>
<h1>${esc(s.name)}</h1>
<p class="sub">${esc(s.portfolio)} · ${esc(words(s.segment))} · ${esc(s.parish)} · ${s.dcKwp.toFixed(1)} kWp DC${s.commissionedOn ? ` · commissioned ${esc(sayDay(s.commissionedOn))}` : ''}${s.closedOn && s.closedOn <= periodDays(s.period, tz).last ? ` · closed after ${esc(sayDay(s.closedOn))}` : ''}<br>
Reporting period ${esc(sayDay(periodDays(s.period, tz).first))} to ${esc(sayDay(periodDays(s.period, tz).last))} inclusive (${esc(tz)}) · generated ${esc(stampAt(r.generatedAt, tz))}</p>
<div class="tiles">
<div class="tile"><span>Generation</span><b>${isPlanned ? '—' : kwh(s.generationKwh)}</b></div>
<div class="tile"><span>Readings received</span><b>${isPlanned ? '—' : received(r)}</b></div>
<div class="tile"><span>Alarms in period</span><b>${isPlanned || ((basis === 'none' || r.faultsWatched === false) && !r.alarms.length) ? '—' : r.alarms.length}</b></div>
<div class="tile"><span>Avoided CO₂ (est.)</span><b>${isPlanned || avoided == null ? '—' : `${(avoided / 1000).toFixed(2)} t`}</b></div>
</div>
${basis === 'synthetic' || basis === 'mixed' || s.recordKind === 'synthetic' ? '<div class="note"><strong>Synthetic.</strong> This report uses synthetic (simulated) data in whole or in part. It is not a statement of actual plant performance and must not be relied on for financial or warranty decisions.</div>' : ''}
${isPlanned ? `<div class="note"><strong>Planned facility.</strong> ${esc(s.name)} is recorded as a planned installation and is not in service. This report attributes no generation, expected generation, savings, emissions or fault monitoring to it; “—” means not applicable, not zero.</div>` : `${runningNote(r)}${serviceNote(s, tz)}`}
${isPlanned ? '' : summary(r, days)}
${showPerf ? section('Performance indicators', `<table class="ind" role="table"><thead><tr><th>Indicator</th><th style="text-align:right">Value</th><th>Source</th><th>Method</th></tr></thead><tbody>
${kpiRows(r).map(([a, b, c, d]) => `<tr><td>${esc(a)}</td><td class="n">${esc(b)}</td><td>${esc(c)}</td><td>${esc(d)}</td></tr>`).join('')}
</tbody></table>`) : ''}
${kind === 'annual' && r.monthly?.length ? section('Month-by-month trend', `${chart(reportMonths(r).map((m) => ({ label: sayMonth(m.month), a: m.generationKwh, b: null, complete: m.completeness >= 0.95 })), 'Monthly generation')}
<table><thead><tr><th>Month</th><th style="text-align:right">Generation</th><th style="text-align:right">Completeness</th></tr></thead><tbody>
${reportMonths(r).map((m) => `<tr><td>${esc(sayMonth(m.month))}</td><td class="n">${kwh(m.generationKwh)}</td><td class="n">${pct(m.completeness)}</td></tr>`).join('')}</tbody></table>`) : ''}
${showPerf && !isPlanned ? section('Daily generation and consumption', `<div class="legend"><span><i style="background:#00918A"></i>Generation</span><span><i style="background:#B5650A"></i>Consumption</span><span>◌ incomplete day</span><span><i style="background:#EFEDE8;border:1px solid #D8D5CF"></i>no data</span></div>
${chart(!daysWithData(r) ? [] : days.map((d) => ({ label: sayDay(d.day), a: d.generationKwh, b: d.consumptionKwh, complete: d.complete })), 'Daily generation and consumption')}`) : ''}
${r.showMoney && r.financial ? section('Financial assumptions', `<p>Estimated savings use the tariffs recorded for this facility: import ${r.financial.importTariffMinorPerKwh == null ? '—' : esc((r.financial.importTariffMinorPerKwh / 100).toFixed(2))} and export credit ${r.financial.exportCreditMinorPerKwh == null ? '—' : esc((r.financial.exportCreditMinorPerKwh / 100).toFixed(2))} ${esc(r.financial.currency ?? '')} per kWh. ${tariffText(r)} The savings are estimates from recorded tariffs, not invoiced amounts.${s.solarEvidence?.battery ? ' The savings from solar energy count only what the sun supplied. The change of the bill counts the whole installation: also what the battery took from the grid and what it exported. The two are different figures and are not added.' : ''}</p>`) : ''}
${showMaint ? section(kind === 'maintenance' ? 'Reliability and maintenance' : 'Faults and maintenance', `<p class="sub">Alarms by severity: ${esc(alarmsBy)}</p>
<table><thead><tr><th>Item</th><th>Detail</th><th>Status</th></tr></thead><tbody>
${r.alarms.map((a) => `<tr><td>Alarm · ${esc(words(a.severity))}</td><td>${esc(a.message)}</td><td>${esc(alarmTimes(a, tz))}</td></tr>`).join('')}
${r.workOrders.map((w) => `<tr><td>Work order · ${esc(words(w.kind))}${w.orderedOn ? `<br><span class="sub">ordered ${esc(sayDay(w.orderedOn))}</span>` : ''}</td><td>${esc(w.title)}${w.findings ? `<br><em>Findings:</em> ${esc(w.findings)}` : ''}</td><td>${esc(words(w.state))}${w.completedOn ? ` · ${esc(sayDay(w.completedOn))}` : ''}${w.dueOn && !['done', 'cancelled'].includes(w.state) ? ` · due ${esc(sayDay(w.dueOn))}` : ''}</td></tr>`).join('')}
${!r.alarms.length && !r.workOrders.length ? `<tr><td colspan="3">${esc(noFaultsText)}</td></tr>` : ''}
</tbody></table>`) : ''}
${showInsp ? section('Inspections and findings', (r.inspections ?? []).length ? (r.inspections ?? []).map((i) => `<h3>${esc(i.title)} · ${esc(words(i.kind))} · ${esc(sayDay(i.performedOn))} · ${esc(words(i.status))}</h3>
${i.standard ? `<p class="sub">Standard: ${esc(i.standard)}${i.irradianceWm2 != null ? ` · irradiance ${i.irradianceWm2} W/m²` : ''}</p>` : ''}${i.validityNote ? `<div class="note">${esc(i.validityNote)}</div>` : ''}
<table><thead><tr><th>Severity</th><th>Defect / location</th><th>Observation and recommendation</th><th>Status</th></tr></thead><tbody>
${i.findings.map((f) => `<tr><td>${esc(words(f.severity))}</td><td>${esc(words(f.defectClass))}<br>${esc(f.equipmentRef ?? '')}${f.location ? ` · ${esc(f.location)}` : ''}</td><td>${esc(f.observation)}${f.deltaTC != null ? ` (ΔT ${f.deltaTC} °C)` : ''}${f.recommendation ? `<br><em>Recommended:</em> ${esc(f.recommendation)}` : ''}</td><td>${esc(words(f.status))}${f.evidence ? ' · closure evidence on file' : ''}</td></tr>`).join('') || '<tr><td colspan="4">No findings recorded.</td></tr>'}
</tbody></table>`).join('') : '<p>No inspections in this period.</p>') : ''}
${(r.warranty ?? []).length ? section('Warranty claims', `<table><thead><tr><th>Device</th><th>Fault</th><th>Manufacturer ref.</th><th>Status</th></tr></thead><tbody>
${(r.warranty ?? []).map((w) => `<tr><td>${esc(equipment(w.deviceId))}</td><td>${esc(w.faultDescription)}</td><td>${esc(w.manufacturerRef)}</td><td>${esc(words(w.status))}</td></tr>`).join('')}</tbody></table>`) : ''}
${recs.length ? section('Recommendations', `${recs.map((x) => `<div class="rec ${x.priority}"><strong>${esc(x.title)}</strong> <span class="sub">(${x.priority} priority)</span><dl>
<dt>Why</dt><dd>${esc(x.why)}</dd><dt>Data</dt><dd>${esc(x.data)}</dd><dt>Assumptions</dt><dd>${esc(x.assumptions)}</dd><dt>Limitations</dt><dd>${esc(x.limitations)}</dd><dt>Implications</dt><dd>${esc(x.implications)}</dd></dl></div>`).join('')}
<p class="sub">Decision support only. Tropos does not control inverters, batteries or chargers.</p>`) : ''}
${showPerf && !isPlanned ? section('Environmental benefits', `<p>Estimated avoided emissions: <strong>${avoided == null ? '—' : `${(avoided / 1000).toFixed(2)} t CO₂`}</strong>${factorText(r)}</p>`) : ''}
${section('Plant and equipment', `<table><thead><tr><th>Device</th><th>Make / model</th><th>Data connection</th></tr></thead><tbody>
${s.devices.map((d) => `<tr><td>${esc(words(d.kind))}</td><td>${esc(d.manufacturer)} — ${esc(d.model)}</td><td>${esc(integration(d.integrationStatus))}</td></tr>`).join('')}
</tbody></table>`)}
${section('Data quality and methodology', `<p>${isPlanned ? 'The facility is planned; no interval data is expected and none is reported. ' : ''}${r.daily.length ? coverage(days) : 'No interval data was received in this period.'}
Figures marked <strong>measured</strong> were read from a meter or device; <strong>reported</strong> figures were supplied by a file, a manufacturer's portal or a person; <strong>calculated</strong> figures are derived deterministically (methodology ${esc(r.methodology ?? ENERGY_METHODOLOGY)}); <strong>estimated</strong> figures rely on models or assumptions; <strong>not available</strong> means there was not enough data, and nothing was substituted.
Performance ratio is only reported where plane-of-array irradiance is measured.</p>
${!isPlanned && evidence.length ? `<h3>What the figures rest on</h3><table><thead><tr><th>Usable readings</th><th style="text-align:right">Received</th><th style="text-align:right">Expected</th><th style="text-align:right">Share</th></tr></thead><tbody>
${evidence.map((x) => `<tr><td>${esc(x.label)}</td><td class="n">${x.unit === 'kWh' ? kwh(x.have) : x.have.toLocaleString('en-GB')}</td><td class="n">${x.unit === 'kWh' ? kwh(x.of) : x.of.toLocaleString('en-GB')}</td><td class="n">${shareText(x.have, x.of).replace(' %', '%')}</td></tr>`).join('')}</tbody></table>
<p class="sub">In quarter hours, where no other unit stands. Self-consumption and savings are shown when at least 95% of the solar energy has the readings that they need; otherwise the table of indicators says what is missing.</p>` : ''}
${basis === 'measured' ? '<p class="sub">Telemetry was received from the site integration. Estimated values remain estimates.</p>'
  : basis === 'reported' ? '<p class="sub">The readings, or a part of them, were supplied by a file or by a manufacturer\'s portal. Tropos did not read them from the meter itself. Estimated values remain estimates.</p>' : basis === 'none' ? '<div class="note">No telemetry was received for this period.</div>' : ''}`)}
${section('Document control', controlRows(r))}
</main>
<footer>Renewable Energy Asset Performance Ltd. (REAP) · Tropos Energy · methodology ${esc(r.methodology ?? ENERGY_METHODOLOGY)} · ${s.emissionFactorId ? `emission factor ${esc(s.emissionFactorId)}` : 'no emission factor'}</footer>
</body></html>`;
}

/** Where the tariffs come from and whether somebody compared them with a bill, for this period. */
function tariffText(r: ReportInput): string {
  const f = r.financial!, days = [f.effectiveFrom && `from ${sayDay(f.effectiveFrom)}`, f.effectiveTo && `until ${sayDay(f.effectiveTo)}`].filter(Boolean).join(' ');
  return `${esc(f.source ? `Source: ${f.source}.` : 'Where they come from is not recorded.')} ${days ? `They hold ${esc(days)}.` : 'From when they hold is not recorded.'} ${r.site.tariffsConfirmed ? `Somebody compared them with a bill${f.confirmedAt ? ` (on ${esc(sayDay(localDate(new Date(f.confirmedAt), r.timezone ?? DEFAULT_TIMEZONE)))})` : ''}.` : `<strong>${r.site.tariffNote ? `${esc(r.site.tariffNote.charAt(0).toUpperCase() + r.site.tariffNote.slice(1))}.` : 'Nobody has confirmed these rates against a bill yet: they are placeholders, and the amount is provisional.'}</strong>`}`;
}

/** How the avoided emissions were worked out, or why there are none. A preview of a snapshot from before has the identifier only. */
function factorText(r: ReportInput): string {
  const f = r.emissionFactor, id = r.site.emissionFactorId;
  if (!id) return '. No emission factor is registered for this territory, and Tropos does not use the one of another.';
  return `, calculated as generation × grid emission factor <code>${esc(id)}</code>${f ? `: ${f.kgPerKwh} kg of CO₂ for each kWh. Method: ${esc(f.method)}. Source: ${esc(f.source)}. Data: ${esc(f.vintage)}` : ''}.
The factor is versioned and ${f?.status === 'approved' && !f.note ? 'approved' : '<strong>under verification</strong>'}.${f?.note ? ` ${esc(f.note)}` : ''} This is an estimate, not a certified emission reduction, and must not be used for carbon-credit claims.`;
}

export function reportCsv(r: ReportInput): string {
  const s = r.site;
  // C961-10: a planned facility's measures are not applicable (empty), never 0.
  const v3 = (x: number | null) => (s.lifecycle === 'planned' ? '' : f3(x));
  const q = csvCell; // shared formula-safe encoder (Phase 6.6)
  const lines: unknown[][] = [
    [`# Tropos Energy ${TITLES[r.kind ?? 'performance'].toLowerCase()} (data basis: ${r.dataBasis ?? 'synthetic'})`],
    ...(r.control ? [['reference', r.control.reference], ['revision', r.control.revision], ...(r.control.replaces ? [['replaces_revision', r.control.replaces.revision]] : []), ['status', r.control.state], ['content_sha256', r.control.contentSha256]] : [['status', 'preview (not a controlled report)']]),
    ...(s.lifecycle !== 'planned' && new Date(r.generatedAt) < new Date(s.period.to) ? [['period_not_over_figures_end_on', localDate(new Date(r.generatedAt), r.timezone ?? DEFAULT_TIMEZONE)]] : []), ['site_id', s.id], ['site', s.name], ['lifecycle', s.lifecycle], ['period_from', s.period.from], ['period_to', s.period.to], ['period_first_day', periodDays(s.period, r.timezone ?? DEFAULT_TIMEZONE).first], ['period_last_day', periodDays(s.period, r.timezone ?? DEFAULT_TIMEZONE).last], ['timezone', r.timezone ?? DEFAULT_TIMEZONE], ['dc_kwp', s.dcKwp],
    ['generation_kwh', v3(s.generationKwh)], ['generation_provenance', s.provenance.generation], ['consumption_kwh', v3(s.consumptionKwh)], ['grid_import_kwh', v3(s.gridImportKwh)], ['grid_export_kwh', v3(s.gridExportKwh)], ['grid_export_provenance', s.provenance.gridExport],
    ['performance_ratio', s.performanceRatio == null ? '' : s.performanceRatio.toFixed(4)], ['self_consumption', s.selfConsumption?.toFixed(4) ?? ''], ['self_sufficiency', s.selfSufficiency?.toFixed(4) ?? ''],
    ...(s.closedOn && s.closedOn <= periodDays(s.period, r.timezone ?? DEFAULT_TIMEZONE).last ? [['closed_after', s.closedOn]] : []), ['data_completeness', s.lifecycle === 'planned' || s.dataCompleteness == null ? '' : s.dataCompleteness.toFixed(4)], ['emission_factor_id', s.emissionFactorId], ...(r.emissionFactor ? [['emission_factor_kg_co2_per_kwh', r.emissionFactor.kgPerKwh], ['emission_factor_source', r.emissionFactor.source], ['emission_factor_years', r.emissionFactor.vintage]] : []), ['methodology', r.methodology ?? ENERGY_METHODOLOGY],
  ];
  if (r.kpis?.length) {
    lines.push([], ['kpi', 'value', 'unit', 'provenance', 'note', 'status']);
    for (const k of r.kpis) if (!MONEY_KPIS.has(k.id) || r.showMoney) lines.push([k.id, k.value ?? '', k.unit, k.provenance, k.note ?? '', k.reason ?? (k.partial ? 'partial' : '')]);
  }
  const evidence = s.lifecycle === 'planned' ? [] : evidenceRows(r);
  if (evidence.length) lines.push([], ['usable_readings', 'received', 'expected', 'unit'], ...evidence.map((x) => [x.id, x.unit === 'kWh' ? f3(x.have) : x.have, x.unit === 'kWh' ? f3(x.of) : x.of, x.unit]));
  lines.push([], ['day_local', 'generation_kwh', 'consumption_kwh', 'complete'], ...(s.lifecycle === 'planned' || !r.daily.length ? r.daily : reportDays(r)).map((d) => [d.day, f3(d.generationKwh), f3(d.consumptionKwh), d.complete ? 'yes' : 'no']));
  return '﻿' + lines.map((l) => l.map(q).join(',')).join('\r\n') + '\r\n';
}
