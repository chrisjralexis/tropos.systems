// The complete copy of an organisation's Energy and Field records (C.11B, B61): what is in it, what is not and why, and how it is written.
//
// One file, read as of ONE moment. Everything is read inside a single read-only transaction with a fixed view of the database (db.snapshot), so
// what others write meanwhile is not in it, and nothing is there twice or half. It is written while it is read (services/zip.ts): the size
// of an organisation does not matter for the memory, and a copy that broke off cannot be opened.
//
//   • every list is read with the rights of the person who asks: row-level security, and the organisation again in each statement;
//   • the number of records written is compared with the number stored at the same moment. If they differ, there is no file;
//   • documents and reports are compared with the checksum that was stored with them. One that is missing or damaged is named in the
//     manifest (`problems`), and the copy is then not called complete;
//   • what is not in the file is named too, with the reason and the number of records (`notIncluded`).
//
// WHAT belongs in the copy is a DRAFT for REAP and counsel (docs/112, D11). Until it is approved the function is off, or for invented organisations only.
import { createHash } from 'node:crypto';
import { csvCell } from '@tropos/shared';
import type { Queryable } from '../db/db';
import type { ObjectStore } from '../storage/objects';
import { CHANNELS, inService } from './energy-basis';
import { ZipWriter, type Sink, type Written } from './zip';

type Row = Record<string, unknown>;
export const EXPORT_SCHEMA = 'tropos.organisation-export', EXPORT_SCHEMA_VERSION = 1;
/** Rows read at a time. */
const PAGE = 5000;

/** A list: a file of its own. `from` holds the condition on the organisation ($1); `key`: columns that order it, all of them never empty. `t`: alias of the table. */
interface List { title: string; cols: string; from: string; key: string[] }
// Whose hand it was is said as an organisation, not as a person: names of employees are not part of a customer's copy (NOT_INCLUDED).
const by = (col: string) => `CASE WHEN ${col} IS NULL THEN NULL WHEN ${col}=t.tenant_id THEN 'own organisation' ELSE coalesce((SELECT name FROM tenants x WHERE x.id=${col}), 'service provider') END`;
const own = (table: string) => `${table} t WHERE t.tenant_id=$1`;
export const LISTS = {
  facilities: { title: 'Facilities', cols: 't.id, t.name, (SELECT p.name FROM portfolios p WHERE p.id=t.portfolio_id) AS portfolio, t.segment, t.parish, t.territory, t.timezone, t.lat, t.lng, t.location_precision, t.dc_kwp, t.ac_kw, t.ref_yield_kwh_per_kwp_day, t.commissioned_on::text, t.commissioning_basis, t.target_commissioning_on::text, t.closed_on::text, t.import_tariff_minor_per_kwh, t.export_credit_minor_per_kwh, t.tariffs_confirmed, t.tariff_source, t.tariff_effective_from::text, t.tariff_effective_to::text, t.tariffs_confirmed_at, t.record_kind, t.created_at', from: own('energy_sites'), key: ['t.id'] },
  equipment: { title: 'Equipment', cols: 't.id, t.energy_site_id, t.asset_ref, t.kind, t.manufacturer, t.model, t.serial, t.rated_kw, t.capacity_kwh, t.dc_kwp, t.status, t.installed_on::text, t.warranty_until::text, t.decommissioned_on::text, t.replaced_by', from: own('energy_devices'), key: ['t.id'] },
  commissioning: { title: 'Commissioning records', cols: 't.id, t.energy_site_id, t.status, t.checklist, t.standard_reference, t.prepared_at, t.submitted_at, t.decided_at, t.decision_note, t.operational_acceptance_date::text', from: own('energy_commissioning_records'), key: ['t.id'] },
  commissioningCorrections: { title: 'Corrections of commissioning dates', cols: 't.id, t.energy_site_id, t.kind, t.from_commissioned_on::text, t.from_basis, t.reason, t.status, t.requested_at, t.decided_at, t.decision_note', from: own('energy_commissioning_corrections'), key: ['t.id'] },
  attestedServiceDates: { title: 'Dates of service attested for older facilities', cols: 't.id, t.energy_site_id, t.in_service_on::text, t.statement, t.evidence_document_id, t.attested_at, t.status, t.evidence_level, t.confirmed_at, t.decision_note', from: own('energy_legacy_commissioning'), key: ['t.id'] },
  replacedEquipmentAcceptance: { title: 'Acceptance of replaced equipment', cols: 't.id, t.energy_site_id, t.device_id, t.replaced_device_id, t.status, t.checklist, t.standard_reference, t.prepared_at, t.submitted_at, t.decided_at, t.decision_note, t.accepted_on::text', from: own('energy_recommissioning_records'), key: ['t.id'] },
  closures: { title: 'Closing and reopening of facilities', cols: 't.id, t.energy_site_id, t.kind, t.closed_on::text, t.reason, t.evidence_document_id, t.status, t.requested_at, t.decided_at, t.decision_note', from: own('energy_site_closures'), key: ['t.id'] },
  alarms: { title: 'Alarms', cols: 't.id, t.energy_site_id, t.device_id, t.vendor_code, t.severity, t.message, t.source, t.raised_at, t.acknowledged_at, t.cleared_at', from: `${own('alarms')} AND t.energy_site_id IS NOT NULL`, key: ['t.id'] },
  maintenancePlans: { title: 'Maintenance plans', cols: 't.id, t.energy_site_id, t.device_id, t.kind, t.title, t.every_days, t.next_due_on::text, t.active, t.created_at', from: `${own('maintenance_plans')} AND t.energy_site_id IS NOT NULL`, key: ['t.id'] },
  workOrders: { title: 'Work orders', cols: 't.id, t.energy_site_id, t.device_id, t.alarm_id, t.plan_id, t.kind, t.title, t.state, t.due_on::text, t.findings, t.created_at, t.updated_at, t.completed_at, t.customer_ack_status, t.customer_ack_at, t.customer_ack_note', from: `${own('work_orders')} AND t.energy_site_id IS NOT NULL`, key: ['t.id'] },
  workOrderEvidence: { title: 'What the readings showed when a job was ordered for low output', cols: `t.id, t.energy_site_id, t.work_order_id, t.kind, t.period_from, t.period_to, t.timezone, t.finding->>'status' AS status, t.finding->>'basis' AS basis, t.finding->>'ratio' AS ratio, t.finding->>'generationKwh' AS generation_kwh, t.finding->>'expectedKwh' AS expected_kwh, t.finding->>'coverage' AS coverage, t.finding->>'source' AS source, t.methodology, ${by('t.shared_with_tenant_id')} AS shown_to, t.shared_decided_at, t.first_read_at, t.created_at`, from: own('work_order_evidence'), key: ['t.id'] },
  inspections: { title: 'Inspections', cols: 't.id, t.energy_site_id, t.kind, t.title, t.standard, t.performed_on::text, t.irradiance_wm2, t.ambient_c, t.conditions, t.summary, t.validity_note, t.status, t.created_at, t.submitted_at, t.closed_at', from: own('inspections'), key: ['t.id'] },
  inspectionFindings: { title: 'Findings of inspections', cols: 't.id, t.inspection_id, t.energy_site_id, t.device_id, t.equipment_ref, t.location, t.defect_class, t.severity, t.observation, t.delta_t_c, t.recommendation, t.status, t.work_order_id, t.evidence_document_id, t.resolution_note, t.created_at, t.resolved_at', from: own('inspection_findings'), key: ['t.id'] },
  warrantyClaims: { title: 'Warranty claims', cols: `t.id, t.energy_site_id, t.device_id, t.finding_id, t.fault_description, t.manufacturer_ref, t.status, t.replacement_device_id, t.created_at, t.updated_at`, from: own('warranty_claims'), key: ['t.id'] },
  serviceApprovals: { title: 'Approvals given to service companies', cols: `t.id, coalesce((SELECT name FROM tenants x WHERE x.id=t.provider_tenant_id), 'service provider') AS service_company, t.energy_site_ids, t.activities, t.reference, t.effective_from, t.expires_at, t.status, t.requested_at, t.decided_at, t.decision_note, t.revoked_at, t.revoke_reason`, from: 'service_delegations t WHERE t.customer_tenant_id=$1', key: ['t.id'] },
  visits: { title: 'Visits', cols: `t.id, t.energy_site_id, t.work_order_id, ${by('coalesce(t.provider_tenant_id, t.tenant_id)')} AS carried_out_by, t.delegation_id, t.activity, t.title, t.instructions, t.form_key, t.form_version, t.state, t.scheduled_start, t.scheduled_end, t.created_at, t.submitted_at, t.verified_at, t.review_note, t.cancel_reason`, from: own('service_visits'), key: ['t.id'] },
  visitSteps: { title: 'Steps of each visit', cols: `t.id, t.visit_id, t.from_state, t.to_state, t.action, ${by('t.actor_tenant_id')} AS by, t.note, t.at`, from: own('service_visit_events'), key: ['t.id'] },
  observations: { title: 'Notes and findings recorded on site', cols: `t.id, t.visit_id, t.energy_site_id, t.device_id, t.kind, t.severity, t.text, t.document_id, ${by('t.author_tenant_id')} AS by, t.recorded_at, t.received_at`, from: own('field_observations'), key: ['t.id'] },
  measurements: { title: 'Measurements taken on site', cols: `t.id, t.visit_id, t.energy_site_id, t.device_id, t.parameter, t.value, t.unit, t.provenance, t.method, t.instrument_label, t.supersedes_id, t.correction_reason, ${by('t.observer_tenant_id')} AS by, t.observed_at, t.received_at`, from: own('field_measurements'), key: ['t.id'] },
  checklists: { title: 'Checklists filled in on site', cols: 't.id, t.visit_id, t.energy_site_id, t.form_key, t.form_version, t.answers, t.version, t.updated_at', from: own('field_form_responses'), key: ['t.id'] },
  reports: { title: 'Reports', cols: 't.id, t.energy_site_id, t.kind, t.reference, t.period_from::text, t.period_to::text, t.created_at', from: `${own('energy_reports')} AND EXISTS (SELECT 1 FROM energy_report_revisions v WHERE v.report_id=t.id AND v.issued_at IS NOT NULL)`, key: ['t.id'] },
  reportRevisions: { title: 'Issued revisions of reports, also replaced and withdrawn ones', cols: 't.id, t.report_id, t.revision, t.state, t.contains_financial, t.renderer_version, t.reason, t.approved_at, t.issued_at, t.superseded_at, t.withdrawn_at, t.withdrawn_reason, t.content_sha256', from: `${own('energy_report_revisions')} AND t.issued_at IS NOT NULL`, key: ['t.id'] },
  reportNotices: { title: 'Notices about reports', cols: 't.id, t.revision_id, t.kind, t.body, t.created_at', from: `${own('energy_report_notices')} AND EXISTS (SELECT 1 FROM energy_report_revisions v WHERE v.id=t.revision_id AND v.issued_at IS NOT NULL)`, key: ['t.id'] },
  reportAnswers: { title: 'Acceptance and dispute of reports', cols: 't.id, t.energy_site_id, t.revision_id, t.kind, t.period_from::text, t.period_to::text, t.status, t.note, t.artifact_format, coalesce(t.artifact_sha256, t.report_sha256) AS document_sha256, t.acknowledged_at', from: own('report_acknowledgements'), key: ['t.id'] },
  // Without a join: PostgreSQL then walks along the primary key. With one it sorted the rest of the table for every page (900,000 readings: 116 seconds).
  energy: { title: 'Energy, every interval', cols: `t.energy_site_id, t.interval_start, ${CHANNELS.map(([, c]) => `t.${c}`).join(', ')}, t.battery_soc_pct, t.source, t.quality, t.provider, t.channel_provenance, (SELECT ${inService('t', 'e')} FROM energy_sites e WHERE e.id=t.energy_site_id) AS in_service, t.received_at`, from: own('energy_intervals'), key: ['t.energy_site_id', 't.interval_start'] },
} satisfies Record<string, List>;
export type ListName = keyof typeof LISTS;
const NAMES = Object.keys(LISTS) as ListName[];

/** Documents of facilities, equipment, work, inspections and visits. Those of chargers belong to the charging business. */
const DOCUMENTS = `documents t WHERE t.tenant_id=$1 AND t.owner_type IN ('energy_site','device','work_order','inspection','finding','service_visit') AND t.deleted_at IS NULL`;
/** The report as the customer sees it in Tropos, in both forms. */
const ARTIFACTS = `energy_report_artifacts t JOIN energy_report_revisions v ON v.id=t.revision_id JOIN energy_reports r ON r.id=v.report_id WHERE t.tenant_id=$1 AND v.issued_at IS NOT NULL AND t.variant='full'`;

/** What Tropos also holds, and why it is not in the file. `count`: how many records that is, where it can be said. DRAFT. */
export const NOT_INCLUDED: { what: string; why: string; count?: string }[] = [
  { what: 'Names, e-mail addresses and accounts of people', why: 'Personal data. A record says which organisation did something, not who. Each person can download their own data.' },
  { what: 'Working times of technicians, their position, and what their telephones sent', why: 'Personal data of employees of the service company.' },
  { what: 'Drafts of reports and the discussion about them', why: 'Work in progress of the service company. Issued reports are complete, also those that were replaced or withdrawn.', count: `SELECT count(*) FROM energy_report_revisions t WHERE t.tenant_id=$1 AND t.issued_at IS NULL` },
  { what: 'Documents that were deleted', why: 'They were taken out of use. Tropos keeps the note that they existed.', count: `SELECT count(*) FROM documents t WHERE t.tenant_id=$1 AND t.owner_type IN ('energy_site','device','work_order','inspection','finding','service_visit') AND t.deleted_at IS NOT NULL` },
  { what: 'Instruments of the service company and their certificates', why: 'They belong to the service company. Each measurement names its instrument.' },
  { what: 'Raw readings of gateways on site and what manufacturers\' portals sent', why: 'The energy data made from them is included. Whether raw readings belong to the copy is not decided.', count: 'SELECT count(*) FROM edge_observations t WHERE t.tenant_id=$1' },
  { what: 'Keys and settings of connections and gateways', why: 'Secrets are never given out.' },
  { what: 'The audit log and security records', why: 'They hold what other people did and protect all organisations. An excerpt can be asked for.' },
  { what: 'Charging, vehicles, payments and subscriptions', why: 'Not part of Tropos Energy and Tropos Field.' },
];

export interface Problem { kind: 'missing' | 'damaged' | 'locked' | 'no_file'; record: string; name: string | null; what: string }
export interface Manifest {
  schema: typeof EXPORT_SCHEMA; schemaVersion: number; exportId: string; organisation: { id: string; name: string };
  asOf: string; consistency: string; status: string; source: { version: string; build: string; database: string | null };
  complete: boolean; problems: Problem[]; notIncluded: { what: string; why: string; records?: number }[];
  lists: { name: ListName; title: string; file: string; records: number; columns: string[]; bytes: number; sha256: string }[];
  documents: { id: string; file: string; kind: string; of: string; name: string | null; bytes: number; sha256: string }[];
  reports: { revisionId: string; reference: string; revision: number; state: string; format: string; file: string; bytes: number; sha256: string }[];
}

const text = (v: unknown): unknown => (v instanceof Date ? v.toISOString() : v != null && typeof v === 'object' ? JSON.stringify(v) : v);
const enc = new TextEncoder();
const line = (cells: unknown[]) => cells.map(csvCell).join(',') + '\r\n';
/** A name for the file: what a person called it, without what a computer could misread. The id makes it unique. */
const safe = (s: string) => s.normalize('NFC').replace(/[^\p{L}\p{N}._ -]+/gu, '_').replace(/^[. ]+|[. ]+$/g, '').slice(-80) || 'file';
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');

export async function countOf(q: Queryable, tenantId: string): Promise<Record<ListName, number>> {
  const r = (await q.query<Row>(`SELECT ${NAMES.map((n) => `(SELECT count(*) FROM ${LISTS[n].from}) AS "${n}"`).join(', ')}`, [tenantId])).rows[0]!;
  return Object.fromEntries(NAMES.map((n) => [n, Number(r[n])])) as Record<ListName, number>;
}

/** The rows of a list, a page at a time, in the order of its key. */
async function* rowsOf(q: Queryable, tenantId: string, l: List): AsyncGenerator<Row> {
  let after: unknown[] | null = null;
  const types = l.key.map((k) => (k.endsWith('interval_start') ? 'timestamptz' : 'text'));
  for (;;) {
    const beyond: string = after ? ` AND (${l.key.join(', ')}) > (${l.key.map((_, i) => `$${i + 2}::${types[i]}`).join(', ')})` : '';
    const rows: Row[] = (await q.query<Row>(`SELECT ${l.cols}, ${l.key.map((k, i) => `(${k})::text AS _k${i}`).join(', ')} FROM ${l.from}${beyond} ORDER BY ${l.key.join(', ')} LIMIT ${PAGE}`, [tenantId, ...(after ?? [])])).rows;
    for (const r of rows) yield r;
    if (rows.length < PAGE) return;
    after = l.key.map((_, i) => rows.at(-1)![`_k${i}`]);
  }
}

const README = (m: Manifest) => `Copy of the records of ${m.organisation.name}
${'='.repeat(20)}

As of ${m.asOf} (UTC). Made by Tropos ${m.source.version}.
${m.status}

${m.complete ? 'This copy is complete: every record listed in manifest.json is in it, and every document is the one that was stored.'
  : `NOT COMPLETE. ${m.problems.length} document(s) could not be given. manifest.json names each one under "problems".`}

data/        tables, one for each kind of record (CSV, UTF-8; an empty cell means: not known). Times are in UTC.
             energy.csv has one row for each interval of 15 minutes, with the source and the quality of the values.
documents/   the files of your facilities, equipment, work, inspections and visits
reports/     the reports that were issued to you, also those that were replaced or withdrawn later
manifest.json   for a computer: number of records, size and SHA-256 of every file, and what is NOT in this copy, with the reason

Not in this copy:
${m.notIncluded.map((n) => `- ${n.what}${n.records == null ? '' : ` (${n.records})`}. ${n.why}`).join('\n')}
`;

export interface Source { version: string; build: string; database: string | null }
/** Writes the copy to `sink`. `q` must be a snapshot with the rights of the person who asks. Throws when a list is not whole. */
export async function writeOrganisationCopy(q: Queryable, objects: Pick<ObjectStore, 'get'>, o: { id: string; name: string }, meta: { exportId: string; now: Date; source: Source }, sink: Sink): Promise<Manifest> {
  const zip = new ZipWriter(sink, meta.now), stored = await countOf(q, o.id);
  const m: Manifest = {
    schema: EXPORT_SCHEMA, schemaVersion: EXPORT_SCHEMA_VERSION, exportId: meta.exportId, organisation: o, asOf: meta.now.toISOString(),
    consistency: 'All records were read as of one moment. What was written later is not in this copy.',
    status: 'DRAFT: what belongs in this copy has not been approved by REAP yet. For invented organisations only.',
    source: meta.source, complete: false, problems: [], notIncluded: [], lists: [], documents: [], reports: [],
  };
  for (const { what, why, count } of NOT_INCLUDED) m.notIncluded.push({ what, why, ...(count ? { records: Number((await q.query<{ count: string }>(count, [o.id])).rows[0]!.count) } : {}) });

  for (const name of NAMES) {
    const l: List = LISTS[name], columns = (await q.query<Row>(`SELECT ${l.cols} FROM ${l.from} LIMIT 0`, [o.id]) as unknown as { fields: { name: string }[] }).fields.map((f) => f.name);
    let n = 0;
    const w: Written = await zip.file(`data/${name}.csv`, (async function* () {
      yield enc.encode(line(columns));
      let part = '';
      for await (const r of rowsOf(q, o.id, l)) { part += line(columns.map((c) => text(r[c]))); n++; if (part.length > 65_536) { yield enc.encode(part); part = ''; } }
      if (part) yield enc.encode(part);
    })());
    if (n !== stored[name]) throw new Error(`${name}: ${n} records written, ${stored[name]} stored`);
    m.lists.push({ name, title: l.title, file: w.path, records: n, columns, bytes: w.bytes, sha256: w.sha256 });
  }

  const pages = async function* (cols: string, from: string, key: string) {
    for (let after = ''; ;) {
      const rows = (await q.query<Row>(`SELECT ${cols}, ${key} AS _k FROM ${from} AND ${key} > $2 ORDER BY ${key} LIMIT 200`, [o.id, after])).rows;
      yield* rows; if (rows.length < 200) return; after = String(rows.at(-1)!._k);
    }
  };
  for await (const d of pages('t.id, t.owner_type, t.owner_id, t.kind, t.filename, t.state, t.sha256, t.storage_ref', DOCUMENTS, 't.id')) {
    const id = String(d.id), not = (kind: Problem['kind'], what: string) => { m.problems.push({ kind, record: id, name: (d.filename as string) ?? null, what }); };
    if (d.state === 'quarantined') { not('locked', 'Waits for the check for malware, or was refused by it'); continue; }
    if (d.state !== 'stored') { not('no_file', 'Only the description of the document is in Tropos, not its file'); continue; }
    const file = await objects.get(String(d.storage_ref).replace(/^(local|s3):\/\//, ''));
    if (!file) { not('missing', 'The file is not in the storage'); continue; }
    if (sha(file.bytes) !== d.sha256) { not('damaged', 'The file is not the one that was stored: its checksum differs'); continue; }
    const w = await zip.file(`documents/${id}-${safe(String(d.filename ?? 'file'))}`, [file.bytes], false);
    m.documents.push({ id, file: w.path, kind: String(d.kind), of: `${d.owner_type}/${d.owner_id}`, name: (d.filename as string) ?? null, bytes: w.bytes, sha256: w.sha256 });
  }
  for await (const a of pages(`t.revision_id, t.format, t.content, t.sha256, v.revision, v.state, r.reference`, ARTIFACTS, `(t.revision_id || '/' || t.format)`)) {
    const label = `${a.reference} revision ${a.revision} (${a.format})`;
    if (sha(String(a.content)) !== a.sha256) { m.problems.push({ kind: 'damaged', record: String(a.revision_id), name: label, what: 'The report is not the one that was issued: its checksum differs' }); continue; }
    const w = await zip.file(`reports/${safe(String(a.reference))}-rev${a.revision}.${a.format}`, [enc.encode(String(a.content))]);
    m.reports.push({ revisionId: String(a.revision_id), reference: String(a.reference), revision: Number(a.revision), state: String(a.state), format: String(a.format), file: w.path, bytes: w.bytes, sha256: w.sha256 });
  }
  // An issued revision without its document would otherwise be missing without a word.
  for (const r of (await q.query<Row>(`SELECT v.id, r.reference, v.revision FROM energy_report_revisions v JOIN energy_reports r ON r.id=v.report_id WHERE v.tenant_id=$1 AND v.issued_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM energy_report_artifacts a WHERE a.revision_id=v.id AND a.variant='full')`, [o.id])).rows) m.problems.push({ kind: 'missing', record: String(r.id), name: `${r.reference} revision ${r.revision}`, what: 'No document of this issued report is stored' });

  m.complete = m.problems.length === 0;
  await zip.file('README.txt', [enc.encode(README(m).replace(/\n/g, '\r\n'))]);
  await zip.file('manifest.json', [enc.encode(JSON.stringify(m, null, 2))]);
  await zip.end();
  return m;
}
