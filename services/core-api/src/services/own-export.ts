// The copy of one's own data (POST /v1/me/export): what is in it, in which order, and how a large one is given in parts (C.11A).
//
// Before C.11A five lists had a limit (1,000 notifications, 5,000 vehicle readings, 200 sign-ins, 2,000 actions) and the file did not say so:
// somebody who asked for everything got the newest part and could not know. Now nothing is left out unsaid:
//   • every list is read from the oldest record to the newest, and the number of records stored is counted beside it;
//   • one answer holds at most ROWS_PER_ANSWER records. What is left is asked for with `next`; the apps do that by themselves and save one file;
//   • all parts show ONE state (C.11C). A checksum of every list is kept with the request, and each part is read together with a new one, as of one
//     moment. When anything was added, changed or removed since the first part, the rest is refused and the copy has to begin again: a file that
//     mixes two states would look complete and never have been true. Counting is not enough: one record gone and one more is the same number;
//   • what is not in the file on purpose is named in it (NOT_INCLUDED), with the reason.
// Every statement here has the person's own id as its only parameter besides the position. No other person's record can be reached.
import type { Queryable } from '../db/db';

type Row = Record<string, unknown>;
/** Records in one answer, all lists together: some megabytes, whatever the person has. */
export const ROWS_PER_ANSWER = 20_000;
/** For how long the rest of a copy can be asked for. Afterwards a new copy is made, which counts for the daily limit. */
export const PARTS_HOURS = 24;

/** A list: its columns, the table with the condition on the person ($1), the time and the unique part of the order. */
interface List { cols: string; from: string; at: string; id: string }
export const OWN_LISTS = {
  memberships: { cols: 'm.tenant_id, t.name AS tenant_name, m.role, m.site_ids', from: 'memberships m JOIN tenants t ON t.id=m.tenant_id WHERE m.user_id=$1', at: 'to_timestamp(0)', id: `m.tenant_id || '/' || m.role` },
  consents: { cols: 'id, vehicle_id, purpose, provider, scopes, notice_version, granted_at, revoked_at', from: 'consents WHERE subject_user_id=$1', at: 'granted_at', id: 'id' },
  noticesRead: { cols: 'notice, version, acknowledged_at', from: 'privacy_notice_acknowledgements WHERE user_id=$1', at: 'acknowledged_at', id: `notice || '/' || version` },
  privacyRequests: { cols: 'id, kind, state, requested_at, completed_at', from: 'data_requests WHERE user_id=$1', at: 'requested_at', id: 'id' },
  vehicles: { cols: 'id, make, model, plate, battery_kwh, inlet, telematics, created_at', from: 'vehicles WHERE owner_user_id=$1', at: 'created_at', id: 'id' },
  vehicleTelemetry: { cols: 't.vehicle_id, t.observed_at, t.soc_pct, t.range_km, t.charging, t.lat, t.lng, t.provider', from: 'vehicle_telemetry t JOIN vehicles v ON v.id=t.vehicle_id WHERE v.owner_user_id=$1', at: 't.observed_at', id: 't.vehicle_id' },
  vehicleAssignments: { cols: 'vehicle_id, tenant_id, valid_from, valid_to, departure_at, required_soc_pct, note', from: 'vehicle_assignments WHERE user_id=$1', at: 'valid_from', id: 'vehicle_id' },
  chargingSessions: { cols: 'id, site_id, connector_no, vehicle_id, state, requested_at, started_at, ended_at, meter_start_wh, meter_stop_wh, gross_minor, net_minor, tax_minor, currency, payment_method', from: 'charging_sessions WHERE user_id=$1', at: 'requested_at', id: 'id' },
  payments: { cols: 'id, session_id, amount_minor, currency, status, provider, receipt_number, created_at', from: 'payments WHERE user_id=$1', at: 'created_at', id: 'id' },
  homeCharging: { cols: 'id, vehicle_id, started_at, ended_at, energy_kwh, tariff_minor_per_kwh, cost_minor, currency, note, source, created_at, updated_at', from: 'home_charging_entries WHERE user_id=$1', at: 'started_at', id: 'id' },
  walletBalances: { cols: 'tenant_id, currency, balance_minor', from: 'wallets WHERE user_id=$1', at: 'to_timestamp(0)', id: `coalesce(tenant_id, '') || '/' || currency` },
  walletLedger: { cols: 'kind, amount_minor, currency, session_id, payment_id, created_at', from: 'ledger_entries WHERE user_id=$1', at: 'created_at', id: 'id' },
  favouriteSites: { cols: 'site_ids, updated_at', from: 'driver_favourites WHERE user_id=$1', at: 'updated_at', id: 'user_id' },
  supportCases: { cols: 'id, category, site_id, session_id, description, state, decision, decision_reason, created_at', from: 'support_cases WHERE reporter_user_id=$1', at: 'created_at', id: 'id' },
  supportMessages: { cols: 'case_id, kind, body, created_at', from: 'case_events WHERE actor_user_id=$1', at: 'created_at', id: 'id' },
  notifications: { cols: 'kind, title, body, created_at, read_at', from: 'notifications WHERE user_id=$1', at: 'created_at', id: 'id' },
  pushDevices: { cols: 'platform, created_at, revoked_at', from: 'push_tokens WHERE user_id=$1', at: 'created_at', id: 'token_hash' },
  sessions: { cols: 'id, method, mfa, user_agent, created_at, last_used_at, expires_at, revoked_at', from: 'auth_sessions WHERE user_id=$1', at: 'created_at', id: 'id' },
  // Tropos Field (C.10.9): what is recorded about the person who works. The words about a customer's installation are the customer's.
  fieldVisits: { cols: 'id, activity, state, scheduled_start, scheduled_end, submitted_at, created_at', from: 'service_visits WHERE assignee_user_id=$1', at: 'created_at', id: 'id' },
  fieldTime: { cols: 'id, visit_id, kind, started_at, ended_at, note, status, decided_at, decision_note', from: 'field_time_entries WHERE user_id=$1', at: 'started_at', id: 'id' },
  fieldNotes: { cols: 'id, visit_id, kind, recorded_at, lat, lng, location_source', from: 'field_observations WHERE author_user_id=$1', at: 'recorded_at', id: 'id' },
  fieldMeasurements: { cols: 'id, visit_id, parameter, observed_at', from: 'field_measurements WHERE observer_user_id=$1', at: 'observed_at', id: 'id' },
  fieldSteps: { cols: 'visit_id, action, from_state, to_state, at', from: 'service_visit_events WHERE actor_user_id=$1', at: 'at', id: 'id' },
  uploads: { cols: 'id, kind, filename, created_at', from: 'documents WHERE uploaded_by=$1 AND deleted_at IS NULL', at: 'created_at', id: 'id' },
  assistantUse: { cols: 'id, product, feature, outcome, created_at', from: 'ai_usage WHERE user_id=$1', at: 'created_at', id: 'id' },
  accountActivity: { cols: 'occurred_at, action, category, target_type, target_id', from: 'audit_events WHERE actor_user_id=$1', at: 'occurred_at', id: 'id' },
} as const satisfies Record<string, List>;
export type OwnList = keyof typeof OWN_LISTS;
const NAMES = Object.keys(OWN_LISTS) as OwnList[];

/** What Tropos also holds, and why it is not in this file. DRAFT: what a person is entitled to is decided by REAP with legal advice. */
export const NOT_INCLUDED = [
  'The content of the files you uploaded. Each file is listed under "uploads" and can be opened in Tropos.',
  'What you wrote or measured about a customer\'s installation. It belongs to that customer\'s record; the visit, the time and the kind of record are listed.',
  'Records of your organisation, such as facilities, energy readings, reports and work orders. Your organisation asks REAP for a copy of those.',
  'The security log of the service, for example refused sign-ins. Ask REAP if you need it.',
];

const encode = (list: OwnList, at?: string, id?: string) => Buffer.from(JSON.stringify([list, at ?? null, id ?? null])).toString('base64url');
/** The position after which to go on, or null when it is not one of ours. */
export function positionOf(next: string): { list: OwnList; at: string | null; id: string | null } | null {
  try {
    const [list, at, id] = JSON.parse(Buffer.from(next, 'base64url').toString('utf8')) as unknown[];
    if (typeof list !== 'string' || !NAMES.includes(list as OwnList)) return null;
    if (at === null && id === null) return { list: list as OwnList, at: null, id: null };
    return typeof at === 'string' && typeof id === 'string' && /^\d{4,6}-\d{2}-\d{2} [\d:.+-]{8,30}$/.test(at) ? { list: list as OwnList, at, id } : null;
  } catch { return null; }
}

/**
 * What the making of the copy itself, and working on, leaves behind: not part of the state. The log of actions is only added to, so the copy ends at the last
 * entry of its beginning; the request for the copy is not in it. When a session was used last changes by itself and is not in the checksum.
 */
export interface State { sum: string; lastAction: number; request?: string }
function fromOf(name: OwnList, s?: Pick<State, 'lastAction' | 'request'>): string {
  const { from } = OWN_LISTS[name];
  if (name === 'accountActivity' && s) return `${from} AND id <= ${Number(s.lastAction)}`;
  if (name === 'privacyRequests' && s?.request) { if (!/^[\w-]{1,80}$/.test(s.request)) throw new Error('not the id of a request'); return `${from} AND id <> '${s.request}'`; }
  return from;
}
const SUMMED: Partial<Record<OwnList, string>> = { sessions: 'id, method, mfa, user_agent, created_at, expires_at, revoked_at' };
/** The checksum of all lists as they are now. Without `of`: at the beginning, up to the last action until now. */
export async function stateOf(q: Queryable, userId: string, of?: Pick<State, 'lastAction' | 'request'>): Promise<State> {
  const lastAction = of?.lastAction ?? Number((await q.query<Row>('SELECT coalesce(max(id), 0) AS n FROM audit_events WHERE actor_user_id=$1', [userId])).rows[0]!.n);
  const s = { lastAction, request: of?.request };
  // The sum of the first 60 bits of the checksum of every record: no order and no memory needed, whatever their number.
  const r = (await q.query<Row>(`SELECT md5(concat_ws('|', ${NAMES.map((n) => `(SELECT count(*) || ':' || coalesce(sum(('x' || substr(md5(x::text), 1, 15))::bit(60)::bigint), 0) FROM (SELECT ${SUMMED[n] ?? OWN_LISTS[n].cols} FROM ${fromOf(n, s)}) x)`).join(', ')})) AS sum`, [userId])).rows[0]!;
  return { sum: String(r.sum), lastAction };
}

/** How many records of each list are stored now. */
export async function countOwn(q: Queryable, userId: string): Promise<Record<OwnList, number>> {
  const r = (await q.query<Row>(`SELECT ${NAMES.map((n) => `(SELECT count(*) FROM ${OWN_LISTS[n].from}) AS "${n}"`).join(', ')}`, [userId])).rows[0]!;
  return Object.fromEntries(NAMES.map((n) => [n, Number(r[n])])) as Record<OwnList, number>;
}

/** The records after a position, list by list, at most `limit`. `next` is null when there are no more. */
export async function readOwn(q: Queryable, userId: string, after: string | null, limit = ROWS_PER_ANSWER, state?: Pick<State, 'lastAction' | 'request'>): Promise<{ records: Partial<Record<OwnList, Row[]>>; next: string | null }> {
  const start = after == null ? { list: NAMES[0]!, at: null, id: null } : positionOf(after)!, records: Partial<Record<OwnList, Row[]>> = {};
  let left = limit;
  for (const name of NAMES.slice(NAMES.indexOf(start.list))) {
    if (left === 0) return { records, next: encode(name) };
    const l: List = OWN_LISTS[name], resumed = name === start.list && start.at != null;
    const rows = (await q.query<Row>(`SELECT ${l.cols}, (${l.at})::text AS _at, (${l.id})::text AS _id FROM ${fromOf(name, state)}${resumed ? ` AND (${l.at}, (${l.id})::text COLLATE "C") > ($2::timestamptz, $3::text COLLATE "C")` : ''}
      ORDER BY ${l.at}, (${l.id})::text COLLATE "C" LIMIT ${left + 1}`, resumed ? [userId, start.at, start.id] : [userId])).rows;
    const more = rows.length > left, page = more ? rows.slice(0, left) : rows, last = page.at(-1);
    records[name] = page.map(({ _at, _id, ...r }) => r); left -= page.length;
    if (more) return { records, next: encode(name, String(last!._at), String(last!._id)) };
  }
  return { records, next: null };
}
