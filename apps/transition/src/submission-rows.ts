// C.10.9: what a dataset contains, for the people who decide on it. A reviewer saw the number of the rows and never a row; the note that a contributor
// writes beside a value was stored and shown nowhere. The API has always sent both to the members of the jurisdiction (docs/72).
import { technologyLabel } from '@tropos/shared';

type Raw = Record<string, unknown>;
export type Column = { header: string; numeric?: boolean; cell: (r: Raw) => string };
const text = (v: unknown) => (v == null || v === '' ? '—' : String(v));
const words = (v: unknown) => text(v).replace(/_/g, ' ');
/** PostgreSQL sends exact numbers as text. An empty value is unknown and never 0. */
const number = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('en-GB', { maximumFractionDigits: 6 }));
const amount = (v: unknown, unit: unknown) => (number(v) === '—' ? '—' : `${number(v)}${unit ? ` ${unit}` : ''}`);
const technology = (r: Raw) => (r.technology ? technologyLabel(String(r.technology)) : '—');
const joined = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join('; ') || '—';

const OBSERVATIONS: Column[] = [
  { header: 'System', cell: (r) => text(r.system_id) }, { header: 'Period', cell: (r) => text(r.period_label) }, { header: 'Metric', cell: (r) => words(r.metric) }, { header: 'Technology', cell: technology },
  { header: 'Value', numeric: true, cell: (r) => number(r.value) }, { header: 'Status', cell: (r) => words(r.data_status) },
  { header: 'Coverage', cell: (r) => (r.coverage_pct == null ? words(r.coverage) : `${words(r.coverage)}, ${number(r.coverage_pct)} %`) },
  { header: 'Note', cell: (r) => joined(r.note as string, r.missing_reason ? `missing: ${words(r.missing_reason)}` : null, r.estimation_method ? `estimated: ${words(r.estimation_method)}` : null, r.uncertainty_pct == null ? null : `± ${number(r.uncertainty_pct)} %`) },
];
const COLUMNS: Record<string, Column[]> = {
  projects: [
    { header: 'Project', cell: (r) => text(r.name) }, { header: 'System', cell: (r) => text(r.system_id) }, { header: 'Technology', cell: technology }, { header: 'Stage', cell: (r) => words(r.status) },
    { header: 'AC', numeric: true, cell: (r) => amount(r.ac_mw, 'MW') }, { header: 'DC', numeric: true, cell: (r) => amount(r.dc_mwp, 'MWp') }, { header: 'Storage', numeric: true, cell: (r) => joined(r.storage_mw != null && amount(r.storage_mw, 'MW'), r.storage_mwh != null && amount(r.storage_mwh, 'MWh')) },
    { header: 'Commissioning', cell: (r) => text(r.commissioned_year ?? r.planned_commissioning) }, { header: 'Responsible', cell: (r) => text(r.responsible_org) },
  ],
  ndc: [
    { header: 'Target', cell: (r) => text(r.code) }, { header: 'Description', cell: (r) => text(r.description) }, { header: 'Scope', cell: (r) => words(r.scope) }, { header: 'Year', cell: (r) => text(r.target_year) },
    { header: 'Value', numeric: true, cell: (r) => amount(r.target_value, r.unit) }, { header: 'Baseline', numeric: true, cell: (r) => (r.baseline_value == null ? text(r.baseline_year) : `${amount(r.baseline_value, r.unit)}${r.baseline_year ? ` (${r.baseline_year})` : ''}`) },
    { header: 'Conditionality', cell: (r) => words(r.conditionality) }, { header: 'Status', cell: (r) => words(r.implementation_status) }, { header: 'Responsible', cell: (r) => text(r.responsible_agency) }, { header: 'Evidence', cell: (r) => text(r.evidence_ref) },
  ],
  policy: [
    { header: 'Record', cell: (r) => words(r.record_type) }, { header: 'Reference', cell: (r) => text(r.ref) }, { header: 'Title', cell: (r) => text(r.title) }, { header: 'Date or period', cell: (r) => text(r.item_date == null ? r.period_label : String(r.item_date).slice(0, 10)) },
    { header: 'Value', numeric: true, cell: (r) => amount(r.value, r.unit) }, { header: 'Status', cell: (r) => words(r.status) }, { header: 'Responsible', cell: (r) => text(r.responsible) }, { header: 'Evidence', cell: (r) => text(r.evidence_ref) }, { header: 'Note', cell: (r) => text(r.note) },
  ],
};
/** The columns of one kind of dataset; every other kind holds observations. */
export const submissionColumns = (kind: string): Column[] => COLUMNS[kind] ?? OBSERVATIONS;
export const ROWS_AT_ONCE = 100;
