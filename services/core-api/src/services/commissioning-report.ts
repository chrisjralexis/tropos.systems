// C.9.6.2 (B32): commissioning acceptance summary, rendered from a snapshot of the commissioning record (or of a
// legacy attestation) and its facility. It is a record of what Tropos holds: who prepared and who accepted, the
// checklist results with notes and evidence references, exceptions and history. It is NOT a regulatory certificate,
// a utility interconnection approval, a statutory inspection certificate or a professional certification, and it
// does not assert compliance with any IEC edition: the checklist is only structured on IEC 62446-1 categories.
import { csvCell } from '@tropos/shared';
import { REPORT_CSS, STATE_TEXT, type ReportControl } from './energy-report';
import { dateBasis, day, stamp as t16, words } from './report-words';

export type CommissioningBasis = 'record' | 'legacy_attested' | 'legacy_single_person' | 'planned';
export interface CommissioningReportInput {
  kind: 'commissioning';
  control?: ReportControl;
  clientName: string | null;
  generatedAt: string;
  site: { id: string; name: string; portfolio: string; parish: string; dcKwp: number; acKw: number | null; recordKind: string; lifecycle: string;
    commissionedOn: string | null; commissioningBasis: string | null; targetCommissioningOn: string | null;
    devices: { kind: string; manufacturer: string; model: string; serial: string | null }[] };
  basis: CommissioningBasis;
  record: null | { id: string; status: string; standardReference: string; preparedBy: string; preparedAt: string; submittedAt: string | null;
    decidedBy: string | null; decidedAt: string | null; decisionNote: string | null; operationalAcceptanceDate: string | null;
    items: { key: string; label: string; result: string; note: string | null; evidence: null | { id: string; filename: string | null; sha256: string | null } }[] };
  legacy: null | { id: string; status: string; inServiceOn: string; statement: string; attestedBy: string; attestedAt: string; confirmedBy: string | null; confirmedAt: string | null;
    singlePersonPre0060: boolean; evidenceLevel: string; evidence: null | { id: string; filename: string | null; sha256: string | null } };
  corrections: { id: string; status: string; reason: string; requestedBy: string; requestedAt: string; decidedBy: string | null; decidedAt: string | null; previousDate: string | null }[];
  history: { at: string; what: string }[];
}

const esc = (s: unknown) => String(s ?? '—').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const RESULT: Record<string, string> = { pass: 'Pass', fail: 'Fail', not_applicable: 'Not applicable', not_tested: 'Not tested' };

const BASIS_TEXT: Record<CommissioningBasis, string> = {
  record: 'Commissioned through a Tropos commissioning record: checklist prepared by one person and accepted by a different person.',
  legacy_attested: 'Historical facility: the in-service date rests on a retrospective attestation confirmed by a second person. A retrospective attestation is not the same as a completed commissioning inspection; no checklist was performed in Tropos.',
  legacy_single_person: 'Historical facility: the in-service date rests on a single-person attestation recorded before two-person confirmation existed. It has no confirmer and its evidence is incomplete. It is not a commissioning inspection.',
  planned: 'Planned facility: not commissioned. No operational acceptance is recorded.',
};

export function commissioningReportHtml(r: CommissioningReportInput): string {
  const s = r.site; const c = r.control;
  const exceptions: string[] = [];
  if (r.basis !== 'record') exceptions.push(BASIS_TEXT[r.basis]);
  if (r.record) {
    for (const i of r.record.items) if (i.result === 'not_applicable' && !i.note) exceptions.push(`${i.label}: marked not applicable without a note.`);
    if (!r.record.items.some((i) => i.evidence)) exceptions.push('No evidence document is attached to any checklist item.');
  }
  if (r.legacy?.evidenceLevel === 'incomplete') exceptions.push('The attestation has no supporting document on file (evidence level: incomplete).');
  if (s.recordKind === 'synthetic') exceptions.push('Synthetic demonstration facility: every name, date and result is fictional.');
  const section = (h: string, body: string) => `<section><h2>${esc(h)}</h2>${body}</section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Commissioning acceptance summary — ${esc(s.name)}</title><style>
${REPORT_CSS}</style></head><body>
<header><div class="brand"><i></i>REAP · TROPOS ENERGY</div><span class="chip">${esc(c ? `${c.reference} · REV ${c.revision}` : 'PREVIEW')}</span></header>
<main>
<p class="sub" style="margin:0">Commissioning acceptance summary${r.clientName ? ` · prepared for ${esc(r.clientName)}` : ''}${c ? ` · ${esc(STATE_TEXT[c.state])}` : ' · preview'}</p>
<h1>${esc(s.name)}</h1>
<p class="sub">${esc(s.portfolio)} · ${esc(s.parish)} · ${s.dcKwp.toFixed(1)} kWp DC${s.acKw != null ? ` · ${s.acKw} kW AC` : ''} · ${esc(words(s.lifecycle))}${s.commissionedOn ? ` · in service from ${esc(day(s.commissionedOn))} (${esc(dateBasis(s.commissioningBasis, r.basis === 'legacy_single_person'))})` : s.targetCommissioningOn ? ` · target ${esc(day(s.targetCommissioningOn))}` : ''}</p>
<div class="note"><strong>What this document is.</strong> A summary of the commissioning information recorded in Tropos. It is not a regulatory certificate, a utility interconnection approval, a statutory inspection certificate or a professional certification issued by Tropos, and it does not state compliance with any edition of IEC 62446-1.</div>
${section('Basis', `<p>${esc(BASIS_TEXT[r.basis])}</p>`)}
${section('Equipment schedule', s.devices.length ? `<table><thead><tr><th>Device</th><th>Make / model</th><th>Serial</th></tr></thead><tbody>${s.devices.map((d) => `<tr><td>${esc(words(d.kind))}</td><td>${esc(d.manufacturer)} — ${esc(d.model)}</td><td>${esc(d.serial)}</td></tr>`).join('')}</tbody></table>` : '<p>No equipment recorded.</p>')}
${r.record ? section('Commissioning record', `<table><tbody>
<tr><th>Record</th><td>${esc(r.record.id)} · ${esc(words(r.record.status))}</td></tr>
<tr><th>Checklist structure</th><td>${esc(r.record.standardReference)}</td></tr>
<tr><th>Prepared</th><td>${esc(r.record.preparedBy)} · ${t16(r.record.preparedAt)}${r.record.submittedAt ? ` · submitted ${t16(r.record.submittedAt)}` : ''}</td></tr>
<tr><th>Decision</th><td>${r.record.decidedBy ? `${esc(words(r.record.status))} by ${esc(r.record.decidedBy)} · ${t16(r.record.decidedAt)}` : 'Not decided'}${r.record.decisionNote ? `<br>${esc(r.record.decisionNote)}` : ''}</td></tr>
<tr><th>Operational acceptance</th><td>${esc(day(r.record.operationalAcceptanceDate))}</td></tr></tbody></table>
<h3>Inspection and test results</h3>
<table><thead><tr><th>Item</th><th>Result</th><th>Note</th><th>Evidence</th></tr></thead><tbody>${r.record.items.map((i) => `<tr><td>${esc(i.label)}</td><td>${esc(RESULT[i.result] ?? i.result)}</td><td>${esc(i.note)}</td><td>${i.evidence ? `${esc(i.evidence.filename ?? i.evidence.id)}<br><span class="sub">${esc(i.evidence.id)}${i.evidence.sha256 ? ` · SHA-256 ${esc(i.evidence.sha256.slice(0, 16))}…` : ''}</span>` : '—'}</td></tr>`).join('')}</tbody></table>`) : ''}
${r.legacy ? section('Historical attestation', `<table><tbody>
<tr><th>Attestation</th><td>${esc(r.legacy.id)} · ${esc(words(r.legacy.status))}${r.legacy.singlePersonPre0060 ? ' · single person (before two-person confirmation existed)' : ''}</td></tr>
<tr><th>In service from</th><td>${esc(day(r.legacy.inServiceOn))}</td></tr>
<tr><th>Statement</th><td>${esc(r.legacy.statement)}</td></tr>
<tr><th>Attested</th><td>${esc(r.legacy.attestedBy)} · ${t16(r.legacy.attestedAt)}</td></tr>
<tr><th>Confirmed</th><td>${r.legacy.confirmedBy ? `${esc(r.legacy.confirmedBy)} · ${t16(r.legacy.confirmedAt)}` : 'No confirmer recorded'}</td></tr>
<tr><th>Evidence</th><td>${r.legacy.evidence ? esc(r.legacy.evidence.filename ?? r.legacy.evidence.id) : 'None on file'} (${esc(r.legacy.evidenceLevel)})</td></tr></tbody></table>`) : ''}
${r.corrections.length ? section('Corrections', `<table><thead><tr><th>Correction</th><th>Reason</th><th>Requested</th><th>Decision</th></tr></thead><tbody>${r.corrections.map((x) => `<tr><td>${esc(x.id)}${x.previousDate ? `<br><span class="sub">cleared ${esc(day(x.previousDate))}</span>` : ''}</td><td>${esc(x.reason)}</td><td>${esc(x.requestedBy)} · ${t16(x.requestedAt)}</td><td>${esc(words(x.status))}${x.decidedBy ? ` by ${esc(x.decidedBy)} · ${t16(x.decidedAt)}` : ''}</td></tr>`).join('')}</tbody></table><p class="sub">A corrected date is cleared, never moved; earlier records and decisions are kept.</p>`) : ''}
${section('Exceptions and limitations', exceptions.length ? `<ul>${exceptions.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : '<p>None recorded.</p>')}
${r.history.length ? section('History', `<table><tbody>${r.history.map((h) => `<tr><td>${t16(h.at)}</td><td>${esc(h.what)}</td></tr>`).join('')}</tbody></table>`) : ''}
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
<footer>Renewable Energy Asset Performance Ltd. (REAP) · Tropos Energy · commissioning summary · captured ${t16(r.generatedAt)}</footer>
</body></html>`;
}

export function commissioningReportCsv(r: CommissioningReportInput): string {
  const lines: unknown[][] = [
    ['# Tropos Energy commissioning acceptance summary (not a certificate)'],
    ...(r.control ? [['reference', r.control.reference], ['revision', r.control.revision], ['status', r.control.state], ['content_sha256', r.control.contentSha256]] : [['status', 'preview']]),
    ['site_id', r.site.id], ['site', r.site.name], ['basis', r.basis], ['commissioned_on', r.site.commissionedOn ?? ''], ['dc_kwp', r.site.dcKwp], ['ac_kw', r.site.acKw ?? ''],
  ];
  if (r.record) {
    lines.push(['record_id', r.record.id], ['record_status', r.record.status], ['prepared_by', r.record.preparedBy], ['decided_by', r.record.decidedBy ?? ''], ['operational_acceptance_date', r.record.operationalAcceptanceDate ?? '']);
    lines.push([], ['item', 'result', 'note', 'evidence_document_id']);
    for (const i of r.record.items) lines.push([i.key, i.result, i.note ?? '', i.evidence?.id ?? '']);
  }
  if (r.legacy) lines.push([], ['attestation_id', r.legacy.id], ['in_service_on', r.legacy.inServiceOn], ['attested_by', r.legacy.attestedBy], ['confirmed_by', r.legacy.confirmedBy ?? ''], ['evidence_level', r.legacy.evidenceLevel]);
  return '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
