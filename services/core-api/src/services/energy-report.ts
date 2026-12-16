// Client reports (HTML for print/PDF, and CSV). REAP-branded, one renderer for the report family:
//   performance (monthly / custom period), annual (adds month-by-month trend), maintenance, inspection.
// Every figure carries its provenance and method; the data basis (synthetic / mixed / received) is stated
// on the cover, never assumed. Recommendations are advisory and say why, what data, assumptions and limits.
import { formatMoney, KPI_METHODS, type EnergySiteSummaryDto, type KpiValue, DEFAULT_TIMEZONE, csvCell, localDate } from '@tropos/shared';

export type ReportKind = 'performance' | 'annual' | 'maintenance' | 'inspection';
export type DataBasis = 'none' | 'synthetic' | 'mixed' | 'measured';

export interface ReportFinding { defectClass: string; severity: string; equipmentRef: string | null; location: string | null; observation: string; deltaTC: number | null; recommendation: string | null; status: string; workOrderId: string | null; evidence: boolean }
export interface ReportInspection { id: string; kind: string; title: string; performedOn: string; standard: string | null; status: string; validityNote: string | null; irradianceWm2: number | null; findings: ReportFinding[] }
export interface Recommendation { title: string; why: string; data: string; assumptions: string; limitations: string; implications: string; priority: 'high' | 'medium' | 'low'; control: false }

/** C.9.6.2: the controlled-document block of a report revision (reference, revision, status, people, digest). */
export interface ReportControl {
  reference: string; revision: number; state: 'draft' | 'in_review' | 'changes_requested' | 'approved' | 'issued' | 'superseded' | 'withdrawn';
  preparedBy: string; preparedAt: string; approvedBy: string | null; approvedAt: string | null; issuedBy: string | null; issuedAt: string | null;
  contentSha256: string; synthetic: boolean;
}
export const RENDERER_VERSION = 'tropos.energy.report/2.1';

/** C.9.6.3 (C963-10): a period is [from, to) in the site's time zone; it is shown as its first and last LOCAL day,
 *  inclusive, so the printed dates are exactly the days whose intervals are included. */
export function periodDays(period: { from: string; to: string }, timeZone: string): { first: string; last: string } {
  return { first: localDate(new Date(period.from), timeZone), last: localDate(new Date(new Date(period.to).getTime() - 1), timeZone) };
}

export interface ReportInput {
  kind?: ReportKind;
  /** C.9.6.2: present for a controlled report revision; absent for an ad-hoc preview. */
  control?: ReportControl;
  /** C.9.6.2: tariff assumptions behind estimated savings (financial; removed from restricted variants). */
  financial?: { importTariffMinorPerKwh: number | null; exportCreditMinorPerKwh: number | null; currency: string | null } | null;
  /** C.9.6.2: methodology and renderer identifiers captured in the snapshot. */
  methodology?: string;
  clientName?: string | null;
  timezone?: string;
  dataBasis?: DataBasis;
  site: EnergySiteSummaryDto & { commissionedOn: string | null };
  kpis?: KpiValue[];
  daily: { day: string; generationKwh: number | null; consumptionKwh: number | null; complete: boolean }[];
  monthly?: { month: string; generationKwh: number; completeness: number }[];
  alarms: { severity: string; message: string; raisedAt: string; clearedAt: string | null }[];
  workOrders: { kind: string; title: string; state: string; dueOn: string | null; findings: string | null }[];
  inspections?: ReportInspection[];
  warranty?: { deviceId: string; status: string; manufacturerRef: string | null; faultDescription: string }[];
  recommendation: string | null;
  recommendations?: Recommendation[];
  generatedAt: string;
  showMoney: boolean;
}

const TITLES: Record<ReportKind, string> = { performance: 'Performance report', annual: 'Annual performance review', maintenance: 'Maintenance and reliability report', inspection: 'Inspection report' };
const BASIS_CHIP: Record<DataBasis, string> = { none: 'NO TELEMETRY IN PERIOD', synthetic: 'SYNTHETIC DATA · SANDBOX REPORT', mixed: 'PARTLY SYNTHETIC DATA', measured: 'RECEIVED TELEMETRY' };
const PROV: Record<string, string> = { measured: 'Measured', simulated: 'Simulated', reported: 'Reported', calculated: 'Calculated', estimated: 'Estimated', unavailable: 'Not available' };

const esc = (s: unknown) => String(s ?? '—').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Empty cell for missing data (never 0). */
const f3 = (v: number | null) => (v == null ? '' : v.toFixed(3));
const kwh = (v: number | null) => (v == null ? '—' : v >= 10_000 ? `${(v / 1000).toFixed(1)} MWh` : `${Math.round(v).toLocaleString('en-GB')} kWh`);
const pct = (v: number | null) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);

function chart(daily: { label: string; a: number | null; b: number | null; complete: boolean }[], aria: string): string {
  if (!daily.length) return '<p class="sub">No data in this period.</p>';
  const W = 680, H = 180, P = 28;
  const max = Math.max(1, ...daily.flatMap((d) => [d.a ?? 0, d.b ?? 0]));
  const per = (W - P) / daily.length;
  const bw = Math.max(2, daily[0]!.b == null ? per - 2 : per / 2 - 1);
  const bars = daily.map((d, i) => {
    const x = P + i * per;
    const g = ((d.a ?? 0) / max) * (H - 20), c = ((d.b ?? 0) / max) * (H - 20); // no bar for a missing day; the ◌ marker flags it
    return `<rect x="${x}" y="${H - g}" width="${bw}" height="${g}" fill="#00918A"/>${d.b == null ? '' : `<rect x="${x + bw + 1}" y="${H - c}" width="${bw}" height="${c}" fill="#B5650A"/>`}${d.complete ? '' : `<text x="${x + bw / 2}" y="${H + 12}" font-size="9" text-anchor="middle" fill="#7A4E06">◌</text>`}`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H + 16}" width="100%" role="img" aria-label="${esc(aria)}"><line x1="${P}" x2="${W}" y1="${H}" y2="${H}" stroke="#D8D5CF"/>${bars}<text x="0" y="12" font-size="9" fill="#5F6270">${Math.round(max).toLocaleString('en-GB')} kWh</text></svg>`;
}

function kpiValue(k: KpiValue, r: ReportInput): string {
  if (k.value == null) return '—';
  if (k.id === 'estimated_savings') return r.showMoney && r.site.estimatedSavings ? formatMoney({ amountMinor: k.value, currency: r.site.estimatedSavings.currency }) : '—';
  if (k.unit === 'kWh') return kwh(k.value);
  if (k.unit === 'kg CO₂') return `${(k.value / 1000).toFixed(2)} t CO₂`;
  if (k.unit === '%') return `${k.value.toFixed(1)}%`;
  return `${k.value.toLocaleString('en-GB')} ${k.unit}`;
}

// C.9.6.1 (C961-10): zero, not assessed and not applicable are different statements. A planned facility has no
// generation, expectation or fault monitoring to report; a period without data has no basis for an expectation.
const NOT_APPLICABLE = 'Not applicable — planned facility, not in service';
const planned = (r: ReportInput) => r.site.lifecycle === 'planned';
const daysWithData = (r: ReportInput) => r.daily.filter((d) => d.generationKwh != null).length;

function kpiRows(r: ReportInput): [string, string, string, string][] {
  const s = r.site;
  if (planned(r)) {
    const rows = r.kpis?.length ? r.kpis.map((k) => KPI_METHODS.find((x) => x.id === k.id)!.name)
      : ['Generation', 'Expected generation', 'Performance ratio', 'Self-consumption', 'Estimated savings', 'Data completeness'];
    return rows.map((name) => [name, '—', 'Not applicable', NOT_APPLICABLE]);
  }
  const noExpectation = daysWithData(r) === 0;
  if (r.kpis?.length) {
    return r.kpis.map((k) => {
      const m = KPI_METHODS.find((x) => x.id === k.id)!;
      const money = k.id === 'estimated_savings' && !r.showMoney;
      const note = k.id === 'performance_ratio' && k.value == null ? 'No plane-of-array irradiance measured on site — not estimated' : k.note ? `${m.formula}. ${k.note}` : m.formula;
      if (noExpectation && /expected|deviation/.test(k.id)) return [m.name, '—', 'Not assessed', 'Not assessed — no days with generation data in the period, so there is no basis for an expectation'];
      return [m.name, money ? '—' : kpiValue(k, r), money ? 'Not shared with your role' : PROV[k.provenance]!, `${note}${m.standard ? ` (${m.standard})` : ''}`];
    });
  }
  return [
    ['Generation', kwh(s.generationKwh), PROV[s.provenance.generation]!, 'Sum of 15-min interval energy; missing intervals are not counted as zero'],
    noExpectation ? ['Expected generation', '—', 'Not assessed', 'Not assessed — no days with generation data in the period'] : ['Expected generation', kwh(s.expectedKwh), 'Estimated', 'kWp × reference yield × days with data'],
    ['Performance ratio', pct(s.performanceRatio), s.performanceRatio == null ? 'Not available' : 'Calculated', s.performanceRatio == null ? 'No plane-of-array irradiance measured on site — not estimated' : 'IEC 61724-1 simplified'],
    ['Self-consumption', pct(s.selfConsumption), 'Calculated', '(generation − export) ÷ generation'],
    ['Estimated savings', r.showMoney && s.estimatedSavings ? formatMoney(s.estimatedSavings) : '—', r.showMoney ? 'Estimated' : 'Not shared with your role', 'Self-used kWh × import tariff + export kWh × export credit'],
    ['Data completeness', pct(s.dataCompleteness), 'Calculated', 'Received ÷ expected 15-min intervals'],
  ];
}

/** Advisory recommendations derived from the report's own data. Never control actions. */
export function deriveRecommendations(r: Pick<ReportInput, 'kpis' | 'inspections' | 'site' | 'recommendation'>): Recommendation[] {
  const out: Recommendation[] = [];
  const k = (id: string) => r.kpis?.find((x) => x.id === id);
  const dev = k('performance_deviation');
  if (dev?.value != null && dev.value < -10) out.push({ priority: 'high', title: 'Investigate generation shortfall',
    why: `Generation was ${Math.abs(dev.value).toFixed(1)}% below the expected-yield model.`, data: 'Interval generation versus DC capacity × reference yield for days with data.',
    assumptions: 'The reference yield represents typical irradiance for the period.', limitations: 'Expected generation is a model estimate; a cloudy month can explain part of the gap. Confirm with irradiance data or an on-site check.',
    implications: 'If confirmed, lost energy is billed by the utility instead of supplied by the plant; a site visit or thermal inspection is the next step.', control: false });
  const comp = k('data_completeness');
  if (comp?.value != null && comp.value < 95) out.push({ priority: 'medium', title: 'Restore data completeness',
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
      out.push({ priority: f.severity === 'critical' ? 'high' : 'medium', title: `${f.defectClass.replace(/_/g, ' ')} at ${f.equipmentRef ?? f.location ?? 'site'}`,
        why: f.observation, data: `${i.title} (${i.performedOn})${f.deltaTC != null ? `, ΔT ${f.deltaTC} °C` : ''}.`, assumptions: 'Finding as recorded by the inspector.', limitations: i.validityNote ?? 'Single inspection; re-check after remediation.',
        implications: f.severity === 'critical' ? 'Safety or asset risk: resolve before routine work.' : 'Unresolved defects tend to grow and reduce yield.', control: false });
    }
  }
  if (r.recommendation) out.push({ priority: 'low', title: 'Align EV charging with solar surplus', why: r.recommendation, data: 'Hourly generation and site load profile.',
    assumptions: 'Charging demand is flexible within the working day.', limitations: 'Advisory only; Tropos does not control chargers, inverters or batteries.',
    implications: 'More EV energy from on-site solar lowers grid import and charging cost; vehicles must still meet departure needs.', control: false });
  return out;
}

export const REPORT_CSS = `@page{size:A4;margin:16mm}body{font-family:Archivo,'Helvetica Neue',Arial,sans-serif;color:#14151A;margin:0;font-size:12px;line-height:1.45}
header{background:#0E2E30;color:#F6F5F2;padding:18px 22px;display:flex;justify-content:space-between;align-items:center}
.brand{font-weight:700;letter-spacing:.06em}.brand i{display:inline-block;width:9px;height:9px;border-radius:50%;background:#E3E52C;margin-right:8px}
.chip{font:500 10px 'JetBrains Mono',monospace;background:#2E2410;color:#D8C79C;border:1px solid #55400F;padding:3px 7px;border-radius:5px}
.chip.ok{background:#0F3A2E;color:#BFE8D4;border-color:#1F6B52}
main{padding:18px 22px}h1{font-size:20px;margin:0 0 2px}h2{font-size:13px;margin:18px 0 6px;text-transform:uppercase;letter-spacing:.06em;color:#174C4F}
h3{font-size:12px;margin:10px 0 4px}section{break-inside:avoid-page}
.sub{color:#54576A;margin:0 0 10px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:5px 6px;border-bottom:1px solid #EFEDE8;vertical-align:top}
th{font:500 9.5px 'JetBrains Mono',monospace;text-transform:uppercase;color:#6B6E7A}td.n{text-align:right;font-variant-numeric:tabular-nums}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0}.tile{border:1px solid #EFEDE8;border-radius:8px;padding:8px 10px}
.tile b{display:block;font-size:16px}.tile span{font:500 9px 'JetBrains Mono',monospace;text-transform:uppercase;color:#6B6E7A}
.legend span{margin-right:12px}.legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px;vertical-align:-1px}
.note{background:#FDF6E7;border:1px solid #EBD9B4;color:#7A4E06;padding:8px 10px;border-radius:8px;margin-top:8px}
.rec{border-left:3px solid #00918A;padding:4px 10px;margin:8px 0}.rec.high{border-color:#B3261E}.rec.medium{border-color:#B5650A}.rec dl{margin:4px 0;display:grid;grid-template-columns:90px 1fr;gap:2px 8px}.rec dt{color:#6B6E7A}.rec dd{margin:0}
footer{color:#6B6E7A;font-size:10px;padding:10px 22px;border-top:1px solid #EFEDE8}
`;

export const STATE_TEXT: Record<ReportControl['state'], string> = {
  draft: 'Draft — not reviewed, approved or issued', in_review: 'In review — not approved or issued', changes_requested: 'Returned for changes — not approved or issued',
  approved: 'Approved — not yet issued', issued: 'Issued', superseded: 'Superseded by a later revision', withdrawn: 'Withdrawn',
};
function controlRows(r: Pick<ReportInput, 'control' | 'generatedAt'>): string {
  const c = r.control;
  const rows: [string, string][] = c ? [
    ['Reference', `${c.reference} · revision ${c.revision}`],
    ['Status', STATE_TEXT[c.state] + (c.synthetic ? ' (synthetic demonstration record)' : '')],
    ['Prepared', `${c.preparedBy} · ${c.preparedAt.slice(0, 16).replace('T', ' ')} UTC`],
    ['Reviewed and approved', c.approvedBy ? `${c.approvedBy} · ${(c.approvedAt ?? '').slice(0, 16).replace('T', ' ')} UTC` : 'Not yet'],
    ['Issued', c.issuedBy ? `${c.issuedBy} · ${(c.issuedAt ?? '').slice(0, 16).replace('T', ' ')} UTC` : 'Not issued'],
    ['Content digest', `SHA-256 ${c.contentSha256} of the report's material content (an integrity check, not a digital signature)`],
    ['Approval boundary', 'Approval is recorded in Tropos by the named reviewer. Tropos adds no signature, stamp or professional certification; any professional sign-off required by contract or regulation happens outside Tropos. Issuing does not send the report anywhere.'],
    ['Data', `Material content captured ${r.generatedAt.slice(0, 16).replace('T', ' ')} UTC; later changes to the data appear only in a new revision.`],
  ] : [
    ['Status', '<strong>Preview — generated from current data; not a controlled report, not reviewed, approved or issued</strong>'],
    ['Revision', `Generated ${r.generatedAt.slice(0, 16).replace('T', ' ')} UTC from the data held at that time; regenerating may change figures as data arrives`],
    ['Review and approval', 'Controlled reports are prepared, reviewed by a second person, approved and issued in the Reports workspace. Tropos adds no signature, stamp or professional certification and does not send reports.'],
  ];
  return `<table><tbody>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${k === 'Status' && !c ? v : esc(v)}</td></tr>`).join('')}</tbody></table>`;
}

export function reportHtml(r: ReportInput): string {
  const kind = r.kind ?? 'performance';
  const basis = r.dataBasis ?? 'synthetic';
  const s = r.site;
  const tz = r.timezone ?? DEFAULT_TIMEZONE;
  const incomplete = r.daily.filter((d) => !d.complete).length;
  const recs = r.recommendations ?? deriveRecommendations(r);
  const showPerf = kind === 'performance' || kind === 'annual';
  const showMaint = kind !== 'inspection';
  const showInsp = kind === 'inspection' || kind === 'maintenance' || kind === 'annual';
  const avoided = r.kpis?.find((x) => x.id === 'avoided_emissions')?.value ?? (s.avoidedKgCo2 || null);
  const alarmsBy = ['critical', 'major', 'minor', 'info'].map((sev) => `${sev} ${r.alarms.filter((a) => a.severity === sev).length}`).join(' · ');
  const section = (title: string, html: string) => `<section><h2>${esc(title)}</h2>${html}</section>`;
  const isPlanned = planned(r);
  // Faults can only be absent where something was watching: a planned facility has no monitoring; a period without
  // telemetry may have faults nobody detected.
  const noFaultsText = isPlanned ? 'Not monitored — the facility is planned and not in service, so no fault monitoring applies.'
    : basis === 'none' ? 'No alarms were received, but no telemetry arrived in this period either: faults may not have been detected.'
    : 'No alarms or maintenance recorded in this period.';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(TITLES[kind])} — ${esc(s.name)}</title>
<style>
${REPORT_CSS}</style></head><body>
<header><div class="brand"><i></i>REAP · TROPOS ENERGY</div><span class="chip${basis === 'measured' ? ' ok' : ''}">${esc(BASIS_CHIP[basis])}</span></header>
<main>
<p class="sub" style="margin:0">${esc(TITLES[kind])}${r.clientName ? ` · prepared for ${esc(r.clientName)}` : ''}${r.control ? ` · <strong>${esc(r.control.reference)} rev. ${r.control.revision}</strong> · ${esc(STATE_TEXT[r.control.state])}` : ' · preview'}</p>
<h1>${esc(s.name)}</h1>
<p class="sub">${esc(s.portfolio)} · ${esc(s.segment)} · ${esc(s.parish)} · ${s.dcKwp.toFixed(1)} kWp DC${s.commissionedOn ? ` · commissioned ${esc(s.commissionedOn)}` : ''}<br>
Reporting period ${esc(periodDays(s.period, tz).first)} to ${esc(periodDays(s.period, tz).last)} inclusive (${esc(tz)}) · generated ${esc(r.generatedAt.slice(0, 16).replace('T', ' '))} UTC</p>
<div class="tiles">
<div class="tile"><span>Generation</span><b>${isPlanned ? '—' : kwh(s.generationKwh)}</b></div>
<div class="tile"><span>Data completeness</span><b>${isPlanned ? '—' : pct(s.dataCompleteness)}</b></div>
<div class="tile"><span>Alarms in period</span><b>${isPlanned || (basis === 'none' && !r.alarms.length) ? '—' : r.alarms.length}</b></div>
<div class="tile"><span>Avoided CO₂ (est.)</span><b>${isPlanned || avoided == null ? '—' : `${(avoided / 1000).toFixed(2)} t`}</b></div>
</div>
${isPlanned ? `<div class="note"><strong>Planned facility.</strong> ${esc(s.name)} is recorded as a planned installation and is not in service. This report attributes no generation, expected generation, savings, emissions or fault monitoring to it; “—” means not applicable, not zero.</div>` : ''}
${showPerf ? section('Performance indicators', `<table><thead><tr><th>Indicator</th><th style="text-align:right">Value</th><th>Source</th><th>Method</th></tr></thead><tbody>
${kpiRows(r).map(([a, b, c, d]) => `<tr><td>${esc(a)}</td><td class="n">${esc(b)}</td><td>${esc(c)}</td><td>${esc(d)}</td></tr>`).join('')}
</tbody></table>`) : ''}
${kind === 'annual' && r.monthly?.length ? section('Month-by-month trend', `${chart(r.monthly.map((m) => ({ label: m.month, a: m.generationKwh, b: null, complete: m.completeness >= 0.95 })), 'Monthly generation')}
<table><thead><tr><th>Month</th><th style="text-align:right">Generation</th><th style="text-align:right">Completeness</th></tr></thead><tbody>
${r.monthly.map((m) => `<tr><td>${esc(m.month)}</td><td class="n">${kwh(m.generationKwh)}</td><td class="n">${pct(m.completeness)}</td></tr>`).join('')}</tbody></table>`) : ''}
${showPerf && !isPlanned ? section('Daily generation and consumption', `<div class="legend"><span><i style="background:#00918A"></i>Generation</span><span><i style="background:#B5650A"></i>Consumption</span><span>◌ incomplete day</span></div>
${chart(r.daily.map((d) => ({ label: d.day, a: d.generationKwh, b: d.consumptionKwh, complete: d.complete })), 'Daily generation and consumption')}`) : ''}
${showPerf && !isPlanned ? section('Environmental benefits', `<p>Estimated avoided emissions: <strong>${avoided == null ? '—' : `${(avoided / 1000).toFixed(2)} t CO₂`}</strong>, calculated as generation × grid emission factor <code>${esc(s.emissionFactorId)}</code>.
The factor is versioned and <strong>under verification</strong>; this is an estimate, not a certified emission reduction, and must not be used for carbon-credit claims.</p>`) : ''}
${section('Plant and equipment', `<table><thead><tr><th>Device</th><th>Make / model</th><th>Integration</th></tr></thead><tbody>
${s.devices.map((d) => `<tr><td>${esc(d.kind.replace(/_/g, ' '))}</td><td>${esc(d.manufacturer)} — ${esc(d.model)}</td><td>${esc(d.integrationStatus)}</td></tr>`).join('')}
</tbody></table>`)}
${showMaint ? section(kind === 'maintenance' ? 'Reliability and maintenance' : 'Faults and maintenance', `<p class="sub">Alarms by severity: ${esc(alarmsBy)}</p>
<table><thead><tr><th>Item</th><th>Detail</th><th>Status</th></tr></thead><tbody>
${r.alarms.map((a) => `<tr><td>Alarm · ${esc(a.severity)}</td><td>${esc(a.message)}</td><td>${a.clearedAt ? 'cleared' : 'open'} (${esc(a.raisedAt.slice(0, 10))})</td></tr>`).join('')}
${r.workOrders.map((w) => `<tr><td>Work order · ${esc(w.kind.replace(/_/g, ' '))}</td><td>${esc(w.title)}${w.findings ? `<br><em>Findings:</em> ${esc(w.findings)}` : ''}</td><td>${esc(w.state)}${w.dueOn ? ` · due ${esc(w.dueOn)}` : ''}</td></tr>`).join('')}
${!r.alarms.length && !r.workOrders.length ? `<tr><td colspan="3">${esc(noFaultsText)}</td></tr>` : ''}
</tbody></table>`) : ''}
${showInsp ? section('Inspections and findings', (r.inspections ?? []).length ? (r.inspections ?? []).map((i) => `<h3>${esc(i.title)} · ${esc(i.kind.replace(/_/g, ' '))} · ${esc(i.performedOn)} · ${esc(i.status)}</h3>
${i.standard ? `<p class="sub">Standard: ${esc(i.standard)}${i.irradianceWm2 != null ? ` · irradiance ${i.irradianceWm2} W/m²` : ''}</p>` : ''}${i.validityNote ? `<div class="note">${esc(i.validityNote)}</div>` : ''}
<table><thead><tr><th>Severity</th><th>Defect / location</th><th>Observation and recommendation</th><th>Status</th></tr></thead><tbody>
${i.findings.map((f) => `<tr><td>${esc(f.severity)}</td><td>${esc(f.defectClass.replace(/_/g, ' '))}<br>${esc(f.equipmentRef ?? '')}${f.location ? ` · ${esc(f.location)}` : ''}</td><td>${esc(f.observation)}${f.deltaTC != null ? ` (ΔT ${f.deltaTC} °C)` : ''}${f.recommendation ? `<br><em>Recommended:</em> ${esc(f.recommendation)}` : ''}</td><td>${esc(f.status.replace(/_/g, ' '))}${f.evidence ? ' · closure evidence on file' : ''}</td></tr>`).join('') || '<tr><td colspan="4">No findings recorded.</td></tr>'}
</tbody></table>`).join('') : '<p>No inspections in this period.</p>') : ''}
${(r.warranty ?? []).length ? section('Warranty claims', `<table><thead><tr><th>Device</th><th>Fault</th><th>Manufacturer ref.</th><th>Status</th></tr></thead><tbody>
${(r.warranty ?? []).map((w) => `<tr><td>${esc(w.deviceId)}</td><td>${esc(w.faultDescription)}</td><td>${esc(w.manufacturerRef)}</td><td>${esc(w.status)}</td></tr>`).join('')}</tbody></table>`) : ''}
${recs.length ? section('Recommendations', `${recs.map((x) => `<div class="rec ${x.priority}"><strong>${esc(x.title)}</strong> <span class="sub">(${x.priority} priority)</span><dl>
<dt>Why</dt><dd>${esc(x.why)}</dd><dt>Data</dt><dd>${esc(x.data)}</dd><dt>Assumptions</dt><dd>${esc(x.assumptions)}</dd><dt>Limitations</dt><dd>${esc(x.limitations)}</dd><dt>Implications</dt><dd>${esc(x.implications)}</dd></dl></div>`).join('')}
<p class="sub">Decision support only. Tropos does not control inverters, batteries or chargers.</p>`) : ''}
${section('Document control', controlRows(r))}
${r.showMoney && r.financial ? section('Financial assumptions', `<p>Estimated savings use the tariffs recorded for this facility: import ${r.financial.importTariffMinorPerKwh == null ? '—' : esc((r.financial.importTariffMinorPerKwh / 100).toFixed(2))} and export credit ${r.financial.exportCreditMinorPerKwh == null ? '—' : esc((r.financial.exportCreditMinorPerKwh / 100).toFixed(2))} ${esc(r.financial.currency ?? '')} per kWh. They are estimates from recorded tariffs, not invoiced amounts.</p>`) : ''}
${section('Data quality and methodology', `<p>${isPlanned ? 'The facility is planned; no interval data is expected and none is reported. ' : ''}${incomplete ? `${incomplete} of ${r.daily.length} days were incomplete (gaps in 15-minute data or a partial period). Totals include only data received; gaps are not filled.` : r.daily.length ? 'All days in the period were complete.' : 'No interval data was received in this period.'}
Figures marked <strong>measured</strong> come from interval data; <strong>calculated</strong> figures are derived deterministically (methodology tropos.energy.v1); <strong>estimated</strong> figures rely on models or assumptions; <strong>not available</strong> means the inputs do not exist and nothing was substituted.
Performance ratio is only reported where plane-of-array irradiance is measured.</p>
${basis === 'measured' ? '<p class="sub">Telemetry was received from the site integration. Estimated values remain estimates.</p>' : `<div class="note">${basis === 'none' ? 'No telemetry was received for this period.' : 'This report uses synthetic (simulated) data in whole or in part. It is not a statement of actual plant performance and must not be relied on for financial or warranty decisions.'}</div>`}`)}
</main>
<footer>Renewable Energy Asset Performance Ltd. (REAP) · Tropos Energy · methodology tropos.energy.v1 · emission factor ${esc(s.emissionFactorId)} · delivery: download only (email delivery disabled)</footer>
</body></html>`;
}

export function reportCsv(r: ReportInput): string {
  const s = r.site;
  // C961-10: a planned facility's measures are not applicable (empty), never 0.
  const v3 = (x: number | null) => (s.lifecycle === 'planned' ? '' : f3(x));
  const q = csvCell; // shared formula-safe encoder (Phase 6.6)
  const lines: unknown[][] = [
    [`# Tropos Energy ${TITLES[r.kind ?? 'performance'].toLowerCase()} (data basis: ${r.dataBasis ?? 'synthetic'})`],
    ...(r.control ? [['reference', r.control.reference], ['revision', r.control.revision], ['status', r.control.state], ['content_sha256', r.control.contentSha256]] : [['status', 'preview (not a controlled report)']]),
    ['site_id', s.id], ['site', s.name], ['lifecycle', s.lifecycle], ['period_from', s.period.from], ['period_to', s.period.to], ['period_first_day', periodDays(s.period, r.timezone ?? DEFAULT_TIMEZONE).first], ['period_last_day', periodDays(s.period, r.timezone ?? DEFAULT_TIMEZONE).last], ['timezone', r.timezone ?? DEFAULT_TIMEZONE], ['dc_kwp', s.dcKwp],
    ['generation_kwh', v3(s.generationKwh)], ['generation_provenance', s.provenance.generation], ['consumption_kwh', v3(s.consumptionKwh)], ['grid_import_kwh', v3(s.gridImportKwh)], ['grid_export_kwh', v3(s.gridExportKwh)], ['grid_export_provenance', s.provenance.gridExport],
    ['performance_ratio', s.performanceRatio == null ? '' : s.performanceRatio.toFixed(4)], ['self_consumption', s.selfConsumption?.toFixed(4) ?? ''], ['self_sufficiency', s.selfSufficiency?.toFixed(4) ?? ''],
    ['data_completeness', s.lifecycle === 'planned' ? '' : s.dataCompleteness.toFixed(4)], ['emission_factor_id', s.emissionFactorId], ['methodology', 'tropos.energy.v1'],
  ];
  if (r.kpis?.length) {
    lines.push([], ['kpi', 'value', 'unit', 'provenance', 'note']);
    for (const k of r.kpis) if (k.id !== 'estimated_savings' || r.showMoney) lines.push([k.id, k.value ?? '', k.unit, k.provenance, k.note ?? '']);
  }
  lines.push([], ['day_local', 'generation_kwh', 'consumption_kwh', 'complete'], ...r.daily.map((d) => [d.day, f3(d.generationKwh), f3(d.consumptionKwh), d.complete ? 'yes' : 'no']));
  return '﻿' + lines.map((l) => l.map(q).join(',')).join('\r\n') + '\r\n';
}
