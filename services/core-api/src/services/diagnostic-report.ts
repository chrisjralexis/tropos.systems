// C.9EF: Edge diagnostic summary for a Field visit, rendered from a snapshot taken when the draft was prepared.
// It records what Tropos holds: the visit (verified by a supervisor as recorded activity), the diagnostic sessions with
// the gateway's read-only telemetry summarised per device and parameter, and the descriptive comparison either side of
// the marked intervention. It is NOT a diagnosis, a test certificate, an acceptance result or proof of improvement, and
// it states no limits: the readings are what the equipment reported through the gateway, with their quality.
import { csvCell } from '@tropos/shared';
import { REPORT_CSS, STATE_TEXT, type ReportControl } from './energy-report';
import type { SessionDto } from '../modules/field-diagnostics';

export interface DiagnosticReportInput {
  kind: 'diagnostic';
  control?: ReportControl;
  clientName: string | null;
  generatedAt: string;
  site: { id: string; name: string; portfolio: string; parish: string; recordKind: string };
  visit: { id: string; title: string; activity: string; workOrder: { id: string; title: string | null }; performedBy: string | null; provider: string | null;
    submittedAt: string | null; verifiedBy: string | null; verifiedAt: string | null; reviewNote: string | null; state: string };
  sessions: SessionDto[];
  basis: string;
}

const esc = (s: unknown) => String(s ?? '—').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const t16 = (s: string | null) => (s ? `${s.slice(0, 16).replace('T', ' ')} UTC` : '—');
const num = (x: number | null | undefined, unit = '') => (x == null ? '—' : `${x}${unit ? ` ${unit}` : ''}`);
const signed = (x: number | null, unit: string) => (x == null ? '—' : `${x > 0 ? '+' : ''}${x} ${unit}`);

export function diagnosticReportHtml(r: DiagnosticReportInput): string {
  const c = r.control, v = r.visit;
  const limits: string[] = [r.basis];
  for (const s of r.sessions) {
    if (!s.intervention) limits.push(`Session ${s.id}: no intervention time was marked, so there is no before/after comparison.`);
    if (s.dataLoss.length) limits.push(`Session ${s.id}: the gateway reported ${s.dataLoss.reduce((n, l) => n + l.observations, 0)} readings lost from its local queue during the window.`);
    if (s.truncated) limits.push(`Session ${s.id}: more readings than the summary limit; later readings are not included.`);
  }
  if (r.site.recordKind === 'synthetic') limits.push('Synthetic demonstration facility: every name, reading and time is fictional.');
  const section = (h: string, body: string) => `<section><h2>${esc(h)}</h2>${body}</section>`;
  const sessionHtml = (s: SessionDto) => {
    const label = (id: string) => s.devices.find((d) => d.id === id)?.label ?? id;
    const rows = s.parameters.map((p) => {
      const w = p.whole, pp = p.prePost;
      const value = p.kind === 'cumulative' ? num(w.energyKwh, 'kWh') : p.kind === 'state' ? (w.states.length ? w.states.join(', ') : '—') : `${num(w.mean, p.unit)} (${num(w.min)}–${num(w.max)})`;
      const cmp = !pp ? '—' : p.kind === 'cumulative' ? `${num(pp.before.energyKwh, 'kWh')} → ${num(pp.after.energyKwh, 'kWh')}`
        : p.kind === 'state' ? `${pp.before.states.join(', ') || '—'} → ${pp.after.states.join(', ') || '—'}`
        : `${num(pp.before.mean, p.unit)} → ${num(pp.after.mean, p.unit)}${pp.meanChange != null ? ` (${signed(pp.meanChange, p.unit)})` : ''}`;
      return `<tr><td>${esc(label(p.deviceId))}</td><td>${esc(p.parameter.replace(/_/g, ' '))}</td><td>${esc(value)}</td><td>${w.good} good / ${w.readings}${w.commError ? ` · ${w.commError} comm. errors` : ''}${w.invalid ? ` · ${w.invalid} invalid` : ''}</td><td>${esc(cmp)}${pp?.note ? `<br><span class="sub">${esc(pp.note)}</span>` : ''}</td></tr>`;
    }).join('');
    return `<h3>Session ${esc(s.id)}</h3><table><tbody>
<tr><th>Gateway</th><td>${esc(s.gateway.name ?? s.gateway.id)} · ${esc(s.gateway.id)} (read-only telemetry)</td></tr>
<tr><th>Window</th><td>${t16(s.window.from)} → ${t16(s.window.to)}${s.endNote ? ` · ${esc(s.endNote)}` : ''}</td></tr>
<tr><th>Intervention</th><td>${s.intervention ? `${t16(s.intervention.at)} · ${esc(s.intervention.note)}` : 'Not marked'}</td></tr></tbody></table>
<table><thead><tr><th>Equipment</th><th>Parameter</th><th>Whole window</th><th>Readings</th><th>Before → after intervention</th></tr></thead><tbody>${rows || '<tr><td colspan="5">No parameters.</td></tr>'}</tbody></table>`;
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Edge diagnostic summary — ${esc(r.site.name)}</title><style>
${REPORT_CSS}</style></head><body>
<header><div class="brand"><i></i>REAP · TROPOS ENERGY</div><span class="chip">${esc(c ? `${c.reference} · REV ${c.revision}` : 'PREVIEW')}</span></header>
<main>
<p class="sub" style="margin:0">Edge diagnostic summary${r.clientName ? ` · prepared for ${esc(r.clientName)}` : ''}${c ? ` · ${esc(STATE_TEXT[c.state])}` : ' · preview'}</p>
<h1>${esc(r.site.name)}</h1>
<p class="sub">${esc(r.site.portfolio)} · ${esc(r.site.parish)} · visit ${esc(v.id)}</p>
<div class="note"><strong>What this document is.</strong> A record of telemetry the installation's Edge gateway reported (read-only) during the diagnostic sessions of one field visit, with a descriptive comparison before and after the intervention the technician marked. It is not a diagnosis, a test certificate, an acceptance result or proof of improvement, and it applies no limits.</div>
${section('Visit', `<table><tbody>
<tr><th>Visit</th><td>${esc(v.title)} · ${esc(v.activity.replace(/_/g, ' '))} · ${esc(v.state)}</td></tr>
<tr><th>Work order</th><td>${esc(v.workOrder.title)} · ${esc(v.workOrder.id)}</td></tr>
<tr><th>Performed by</th><td>${esc(v.performedBy)}${v.provider ? ` · ${esc(v.provider)} (service provider)` : ''} · submitted ${t16(v.submittedAt)}</td></tr>
<tr><th>Supervisor verification</th><td>${v.verifiedBy ? `${esc(v.verifiedBy)} · ${t16(v.verifiedAt)}` : 'Not verified'}${v.reviewNote ? `<br>${esc(v.reviewNote)}` : ''}<br><span class="sub">Verification of the recorded activity, not commissioning acceptance or professional approval.</span></td></tr></tbody></table>`)}
${section('Diagnostic sessions', r.sessions.map(sessionHtml).join('') || '<p>No sessions.</p>')}
${section('Limitations', `<ul>${limits.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`)}
${section('Document control', `<table><tbody>${c ? `
<tr><th>Reference</th><td>${esc(c.reference)} · revision ${c.revision}</td></tr>
<tr><th>Status</th><td>${esc(STATE_TEXT[c.state])}${c.synthetic ? ' (synthetic demonstration record)' : ''}</td></tr>
<tr><th>Prepared</th><td>${esc(c.preparedBy)} · ${t16(c.preparedAt)}</td></tr>
<tr><th>Reviewed and approved</th><td>${c.approvedBy ? `${esc(c.approvedBy)} · ${t16(c.approvedAt)}` : 'Not yet'}</td></tr>
<tr><th>Issued</th><td>${c.issuedBy ? `${esc(c.issuedBy)} · ${t16(c.issuedAt)}` : 'Not issued'}</td></tr>
<tr><th>Content digest</th><td>SHA-256 ${esc(c.contentSha256)} (an integrity check, not a digital signature)</td></tr>` : `<tr><th>Status</th><td><strong>Preview — not a controlled report</strong></td></tr>`}
<tr><th>Boundary</th><td>Tropos records the people and decisions above; it adds no signature, stamp or professional certification. Issuing does not send the document anywhere.</td></tr>
</tbody></table>`)}
</main>
<footer>Renewable Energy Asset Performance Ltd. (REAP) · Tropos Energy · Edge diagnostic summary · captured ${t16(r.generatedAt)}</footer>
</body></html>`;
}

export function diagnosticReportCsv(r: DiagnosticReportInput): string {
  const lines: unknown[][] = [
    ['# Tropos Energy Edge diagnostic summary (descriptive; not a diagnosis or acceptance result)'],
    ...(r.control ? [['reference', r.control.reference], ['revision', r.control.revision], ['status', r.control.state], ['content_sha256', r.control.contentSha256]] : [['status', 'preview']]),
    ['site_id', r.site.id], ['site', r.site.name], ['visit_id', r.visit.id], ['work_order_id', r.visit.workOrder.id], ['verified_by', r.visit.verifiedBy ?? ''], ['verified_at', r.visit.verifiedAt ?? ''],
    [], ['session_id', 'gateway_id', 'window_from', 'window_to', 'intervention_at', 'device_id', 'parameter', 'unit', 'kind', 'readings', 'good', 'mean', 'min', 'max', 'energy_kwh',
      'before_good', 'before_mean', 'before_energy_kwh', 'after_good', 'after_mean', 'after_energy_kwh', 'mean_change', 'note', 'source'],
  ];
  for (const s of r.sessions) for (const p of s.parameters) {
    const b = p.prePost?.before, a = p.prePost?.after;
    lines.push([s.id, s.gateway.id, s.window.from, s.window.to, s.intervention?.at ?? '', p.deviceId, p.parameter, p.unit, p.kind, p.whole.readings, p.whole.good,
      p.whole.mean ?? '', p.whole.min ?? '', p.whole.max ?? '', p.whole.energyKwh ?? '', b?.good ?? '', b?.mean ?? '', b?.energyKwh ?? '', a?.good ?? '', a?.mean ?? '', a?.energyKwh ?? '',
      p.prePost?.meanChange ?? '', p.prePost?.note ?? '', s.source]);
  }
  lines.push([], ['basis', r.basis]);
  return '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
