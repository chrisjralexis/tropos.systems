// Tropos Field and Tropos Edge shared contracts (ADR-0009, ADR-0010; docs/98 §2). Enforced in the database (0069) and
// the Core API; these constants let apps and the agent use the same vocabulary.

/** Activities a customer can delegate to a service provider for named installations. */
import { localDate, localPeriod } from './domain/periods';
import { DEFAULT_TIMEZONE } from './units';

export const DELEGATION_ACTIVITIES = ['service_visit', 'preventive_maintenance', 'corrective_maintenance', 'inspection',
  'commissioning_support', 'measurement', 'uav_inspection', 'energy_audit', 'diagnostic_session'] as const;
export type DelegationActivity = (typeof DELEGATION_ACTIVITIES)[number];
/** C.10.1: the activities that suit a job of this kind, the usual one first. It orders the choices of a dispatcher, and limits
 *  which of a customer's open jobs a service provider is shown: only those its delegation has an activity for. */
export const WORK_ORDER_ACTIVITIES: Record<string, readonly DelegationActivity[]> = {
  corrective: ['corrective_maintenance', 'diagnostic_session', 'measurement', 'inspection', 'service_visit'],
  preventive: ['preventive_maintenance', 'inspection', 'measurement', 'service_visit'],
  inspection: ['inspection', 'measurement', 'energy_audit', 'service_visit'],
  thermal_drone: ['uav_inspection', 'inspection'],
  power_quality: ['measurement', 'diagnostic_session', 'inspection'],
  commissioning: ['commissioning_support', 'measurement', 'inspection'],
};

/** A delegation's stored status. "Expired" and "not yet effective" are derived from the period, never stored. */
export type DelegationStatus = 'proposed' | 'active' | 'declined' | 'revoked';
export type DelegationState = DelegationStatus | 'expired' | 'scheduled';

/** The longest delegation period a single approval may cover. */
export const MAX_DELEGATION_DAYS = 3 * 365;

/**
 * The days of a delegation, first and last included, as two instants. A day is a day in Grenada (DEFAULT_TIMEZONE), whatever clock the
 * computer of the person has: a request made at 21:00 in Grenada, when it is already tomorrow in UTC, starts today (C.11A). Null: not a date.
 */
export function delegationPeriod(firstDay: string, lastDay: string): { effectiveFrom: string; expiresAt: string } | null {
  const a = localPeriod(firstDay, DEFAULT_TIMEZONE), b = localPeriod(lastDay, DEFAULT_TIMEZONE);
  if (a?.kind !== 'day' || b?.kind !== 'day') return null;
  return { effectiveFrom: a.from, expiresAt: new Date(Date.parse(b.to) - 1000).toISOString() };
}
/** What a new request suggests: from today to 90 days later, in Grenada. */
export const suggestedDelegationDays = (now: Date) => ({ from: localDate(now, DEFAULT_TIMEZONE), to: localDate(new Date(now.getTime() + 90 * 86_400_000), DEFAULT_TIMEZONE) });

export function delegationState(d: { status: DelegationStatus; effectiveFrom: string; expiresAt: string }, now: Date): DelegationState {
  if (d.status !== 'active') return d.status;
  if (now.getTime() >= Date.parse(d.expiresAt)) return 'expired';
  if (now.getTime() < Date.parse(d.effectiveFrom)) return 'scheduled';
  return 'active';
}

/** Acquisition sources, and the parameters whose source order an organisation can set. */
export const ACQUISITION_SOURCES = ['revenue_meter', 'edge', 'manufacturer_cloud', 'csv', 'manual'] as const;
export type AcquisitionSource = (typeof ACQUISITION_SOURCES)[number];
export const PRECEDENCE_PARAMETERS = ['generation_energy', 'consumption_energy', 'export_energy', 'import_energy', 'ac_power', 'irradiance', 'module_temperature'] as const;
export type PrecedenceParameter = (typeof PRECEDENCE_PARAMETERS)[number];

/**
 * Default order (first wins) when no organisation or installation setting exists. A revenue meter outranks equipment
 * readings for energy; Edge readings outrank a manufacturer cloud; a manual observation is the last resort and is
 * never treated as continuous telemetry. The highest-ranked source PRESENT for an interval supplies the value; the
 * others stay as separate provenance rows, so generation is never counted twice.
 */
export const DEFAULT_SOURCE_PRECEDENCE: Readonly<Record<PrecedenceParameter, readonly AcquisitionSource[]>> = {
  generation_energy: ['revenue_meter', 'edge', 'manufacturer_cloud', 'csv', 'manual'],
  consumption_energy: ['revenue_meter', 'edge', 'manufacturer_cloud', 'csv', 'manual'],
  export_energy: ['revenue_meter', 'edge', 'manufacturer_cloud', 'csv', 'manual'],
  import_energy: ['revenue_meter', 'edge', 'manufacturer_cloud', 'csv', 'manual'],
  ac_power: ['edge', 'manufacturer_cloud', 'revenue_meter', 'csv', 'manual'],
  irradiance: ['edge', 'manufacturer_cloud', 'csv', 'manual'],
  module_temperature: ['edge', 'manufacturer_cloud', 'csv', 'manual'],
};

/** Non-secret equipment reference printed on QR labels. Resolving one never grants access by itself. */
export const ASSET_REF_PATTERN = /^TA-[0-9A-F]{16}$/;

// ── Tropos Field C.9F.1 (ADR-0009 §2, §7, §9; docs/98 §5) ──

/** Visit states (stored). "Verified" is supervisor verification of recorded activity, not commissioning acceptance. */
export const VISIT_STATES = ['planned', 'assigned', 'accepted', 'in_progress', 'paused', 'submitted', 'changes_requested', 'verified', 'closed', 'cancelled'] as const;
export type VisitState = (typeof VISIT_STATES)[number];

/** Visit actions, who may take them, and the states they move between (the database guard enforces the same graph). */
export const VISIT_ACTIONS = {
  assign: { from: ['planned', 'assigned', 'accepted'], to: 'assigned', by: 'dispatch' },
  unassign: { from: ['assigned', 'accepted'], to: 'planned', by: 'dispatch' },
  accept: { from: ['assigned'], to: 'accepted', by: 'assignee' },
  decline: { from: ['assigned'], to: 'planned', by: 'assignee' },
  start: { from: ['accepted', 'changes_requested'], to: 'in_progress', by: 'assignee' },
  pause: { from: ['in_progress'], to: 'paused', by: 'assignee' },
  resume: { from: ['paused'], to: 'in_progress', by: 'assignee' },
  submit: { from: ['in_progress'], to: 'submitted', by: 'assignee' },
  verify: { from: ['submitted'], to: 'verified', by: 'review' },
  request_changes: { from: ['submitted'], to: 'changes_requested', by: 'review' },
  close: { from: ['verified'], to: 'closed', by: 'review' },
  cancel: { from: ['planned', 'assigned', 'accepted', 'in_progress', 'paused', 'changes_requested'], to: 'cancelled', by: 'dispatch' },
} as const satisfies Record<string, { from: readonly VisitState[]; to: VisitState; by: 'dispatch' | 'assignee' | 'review' }>;
export type VisitAction = keyof typeof VISIT_ACTIONS;
/** Actions a technician may queue offline. Nothing that approves, accepts, authorises or changes permissions. */
export const OFFLINE_VISIT_ACTIONS = ['start', 'pause', 'resume', 'submit'] as const satisfies readonly VisitAction[];

export const MEASUREMENT_PROVENANCE = ['manual', 'instrument', 'imported', 'calculated', 'edge', 'synthetic'] as const;
export type MeasurementProvenance = (typeof MEASUREMENT_PROVENANCE)[number];
export const OBSERVATION_KINDS = ['note', 'defect', 'check', 'safety'] as const;
export const LOCATION_SOURCES = ['surveyed', 'device', 'manual'] as const;

/** Field sync protocol 1 (docs/98 §5). */
export const FIELD_SYNC_PROTOCOL = 1;
export const FIELD_OFFLINE_SCHEMA = 1;
export const FIELD_SYNC_KINDS = ['observation.create', 'measurement.create', 'form.save', 'visit.transition', 'time.record'] as const;
export type FieldSyncKind = (typeof FIELD_SYNC_KINDS)[number];
export const FIELD_SYNC_RESULTS = ['applied', 'duplicate', 'conflict', 'rejected', 'quarantined'] as const;
export type FieldSyncResult = (typeof FIELD_SYNC_RESULTS)[number];
/** Operations in one sync request, in bytes: below the 64 KB limit of JSON requests at the API and the web servers. */
export const FIELD_SYNC_MAX_BYTES = 60 * 1024;
/** How long a downloaded work package may be used offline before it must be refreshed (never beyond the delegation). */
export const WORK_PACKAGE_OFFLINE_HOURS = 72;

/** Form templates. No acceptance limits are encoded: a template records what was observed, not whether it passes. */
export type FormField =
  | { id: string; label: string; type: 'check'; required?: boolean }
  | { id: string; label: string; type: 'text'; required?: boolean; maxLength?: number }
  | { id: string; label: string; type: 'number'; unit: string; required?: boolean }
  | { id: string; label: string; type: 'choice'; options: readonly string[]; required?: boolean };
export interface FormTemplate {
  key: string; version: number; title: string; activities: readonly DelegationActivity[];
  /** Templates are drafts until REAP engineering approves them; the status is shown wherever the form is used. */
  approvalStatus: 'draft_not_approved';
  fields: readonly FormField[];
}
const CHECK = ['done', 'not_done', 'not_applicable'] as const;
export const FORM_TEMPLATES: readonly FormTemplate[] = [
  { key: 'site_safety_briefing', version: 1, title: 'Pre-start safety briefing', approvalStatus: 'draft_not_approved',
    activities: ['service_visit', 'preventive_maintenance', 'corrective_maintenance', 'inspection', 'commissioning_support', 'measurement', 'uav_inspection', 'energy_audit', 'diagnostic_session'],
    fields: [
      { id: 'site_contact_informed', label: 'Site contact informed of arrival', type: 'choice', options: CHECK, required: true },
      { id: 'hazards_reviewed', label: 'Site hazards and access route reviewed', type: 'choice', options: CHECK, required: true },
      { id: 'ppe_in_use', label: 'Required personal protective equipment in use', type: 'choice', options: CHECK, required: true },
      { id: 'isolation_plan', label: 'Isolation plan (if any work on live equipment is planned)', type: 'text', maxLength: 1000 },
    ] },
  { key: 'pv_preventive_maintenance', version: 1, title: 'PV system preventive maintenance record', approvalStatus: 'draft_not_approved',
    activities: ['preventive_maintenance', 'service_visit'],
    fields: [
      { id: 'array_visual', label: 'Array visual inspection (soiling, damage, shading)', type: 'choice', options: CHECK, required: true },
      { id: 'mounting', label: 'Mounting and fixings inspected', type: 'choice', options: CHECK, required: true },
      { id: 'cabling', label: 'Visible DC and AC cabling inspected', type: 'choice', options: CHECK, required: true },
      { id: 'inverter_display', label: 'Inverter status and event log reviewed', type: 'choice', options: CHECK, required: true },
      { id: 'cleaning', label: 'Module cleaning carried out', type: 'choice', options: CHECK },
      { id: 'summary', label: 'Summary of findings', type: 'text', maxLength: 2000, required: true },
    ] },
  { key: 'inverter_inspection', version: 1, title: 'Inverter inspection', approvalStatus: 'draft_not_approved',
    activities: ['inspection', 'preventive_maintenance', 'corrective_maintenance', 'diagnostic_session'],
    fields: [
      { id: 'enclosure', label: 'Enclosure, ventilation and labels', type: 'choice', options: CHECK, required: true },
      { id: 'event_log', label: 'Event and fault log reviewed', type: 'choice', options: CHECK, required: true },
      { id: 'ac_power_reading', label: 'AC active power shown on the display at the time of the visit', type: 'number', unit: 'kW' },
      { id: 'firmware_noted', label: 'Firmware version as displayed', type: 'text', maxLength: 80 },
      { id: 'notes', label: 'Notes', type: 'text', maxLength: 2000 },
    ] },
  { key: 'corrective_fault_report', version: 1, title: 'Corrective maintenance fault report', approvalStatus: 'draft_not_approved',
    activities: ['corrective_maintenance', 'service_visit', 'diagnostic_session'],
    fields: [
      { id: 'reported_symptom', label: 'Reported symptom', type: 'text', maxLength: 1000, required: true },
      { id: 'observed_condition', label: 'Condition found on site', type: 'text', maxLength: 2000, required: true },
      { id: 'action_taken', label: 'Action taken', type: 'text', maxLength: 2000, required: true },
      { id: 'follow_up_needed', label: 'Follow-up needed', type: 'choice', options: ['yes', 'no', 'unknown'], required: true },
    ] },
];
export const formTemplate = (key: string, version?: number) => FORM_TEMPLATES.find((f) => f.key === key && (version == null || f.version === version)) ?? null;

/** Validate answers against a template. `complete` also requires every required field (used on submit). */
export function validateFormAnswers(t: FormTemplate, answers: Record<string, unknown>, complete: boolean): string | null {
  for (const k of Object.keys(answers)) if (!t.fields.some((f) => f.id === k)) return `unknown field ${k}`;
  for (const f of t.fields) {
    const v = answers[f.id];
    if (v === undefined || v === null || v === '') { if (complete && f.required) return `${f.label} is required`; continue; }
    if (f.type === 'check' && typeof v !== 'boolean') return `${f.label} must be true or false`;
    if (f.type === 'text' && (typeof v !== 'string' || v.length > (f.maxLength ?? 2000))) return `${f.label} must be text of at most ${f.maxLength ?? 2000} characters`;
    if (f.type === 'number' && (typeof v !== 'number' || !Number.isFinite(v))) return `${f.label} must be a number in ${f.unit}`;
    if (f.type === 'choice' && !f.options.includes(v as string)) return `${f.label} must be one of ${f.options.join(', ')}`;
  }
  return null;
}

/** An instrument is shown as calibrated only with a calibration document AND an in-date due date. */
export function calibrationState(i: { calibrationDocumentId: string | null; calibrationDueOn: string | null }, today: string): 'calibrated' | 'calibration_expired' | 'no_calibration_evidence' {
  if (!i.calibrationDocumentId || !i.calibrationDueOn) return 'no_calibration_evidence';
  return i.calibrationDueOn >= today ? 'calibrated' : 'calibration_expired';
}

/** C.9EF: an Edge diagnostic session in a Field visit, as the API returns it (GET /v1/field/visits/:id/diagnostics). */
export interface DiagnosticWindowSummary {
  from: string; to: string; readings: number; good: number; invalid: number; uncertain: number; commError: number;
  mean: number | null; min: number | null; max: number | null; first: { at: string; value: number } | null; last: { at: string; value: number } | null;
  energyKwh: number | null; resets: number; gaps: number; states: number[];
}
export interface DiagnosticParameter {
  deviceId: string; parameter: string; unit: string; kind: 'instantaneous' | 'cumulative' | 'state';
  whole: DiagnosticWindowSummary;
  prePost: { before: DiagnosticWindowSummary; after: DiagnosticWindowSummary; meanChange: number | null; note: string | null } | null;
}
export interface DiagnosticSession {
  id: string; gateway: { id: string; name: string | null }; devices: { id: string; kind: string | null; label: string }[];
  startedBy: string; startedAt: string; endedBy: string | null; endedAt: string | null; endNote: string | null; open: boolean;
  intervention: { at: string; note: string } | null; window: { from: string; to: string };
  parameters: DiagnosticParameter[]; dataLoss: { from: string; to: string; observations: number; reason: string }[]; truncated: boolean; source: 'edge';
}
export interface VisitDiagnostics { recordsVisible: boolean; canRun?: boolean; sessions: DiagnosticSession[]; basis: string }
/** One line per parameter for display: whole-window value and the before → after comparison (no judgement). */
export function diagnosticLine(p: DiagnosticParameter): { value: string; comparison: string | null } {
  const n = (x: number | null, unit = '') => (x == null ? '—' : `${x}${unit ? ` ${unit}` : ''}`);
  const value = p.kind === 'cumulative' ? n(p.whole.energyKwh, 'kWh') : p.kind === 'state' ? (p.whole.states.join(', ') || '—') : n(p.whole.mean, p.unit);
  if (!p.prePost) return { value, comparison: null };
  const { before: b, after: a, meanChange: d } = p.prePost;
  const comparison = p.kind === 'cumulative' ? `${n(b.energyKwh, 'kWh')} → ${n(a.energyKwh, 'kWh')}`
    : p.kind === 'state' ? `${b.states.join(', ') || '—'} → ${a.states.join(', ') || '—'}`
    : `${n(b.mean, p.unit)} → ${n(a.mean, p.unit)}${d != null ? ` (${d > 0 ? '+' : ''}${d} ${p.unit})` : ''}`;
  return { value, comparison };
}
