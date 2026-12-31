// The words of customer reports (B55; wording approved by REAP's owner on 22 December 2026, docs/qa/phase-c10.3b-report.md).
// Reports only: the CSV files, the API and the applications keep the codes and notes they have. Nothing here calculates;
// a code or note without words of its own is still shown, with a capital letter, never dropped.
import { KPI_METHODS, localDate, NIGHTS_MISSING } from '@tropos/shared';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 2026-11-01 → 1 Nov 2026. A calendar day as recorded: no time zone is applied. */
export const day = (d: string | null | undefined): string => {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d ?? '');
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : d ?? '—';
};
/** 2026-11 → Nov 2026. */
export const month = (m: string): string => { const x = /^(\d{4})-(\d\d)/.exec(m); return x ? `${MONTHS[Number(x[2]) - 1]} ${x[1]}` : m; };
/** An instant, in UTC: 22 Dec 2026, 04:36 UTC. */
export const stamp = (iso: string | null | undefined): string => (iso ? `${day(iso)}, ${iso.slice(11, 16)} UTC` : '—');
/** An instant on the clock of the facility, with that clock: 22 Dec 2026, 00:36 (UTC−4). A report prepared at 21:00 in Grenada belongs to that day. */
export const stampAt = (iso: string | null | undefined, timeZone: string): string => {
  if (!iso) return '—';
  const at = new Date(iso), part = (o: Intl.DateTimeFormatOptions, type: string) => new Intl.DateTimeFormat('en-GB', { timeZone, ...o }).formatToParts(at).find((x) => x.type === type)!.value;
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
  return `${day(localDate(at, timeZone))}, ${clock} (${part({ timeZoneName: 'shortOffset' }, 'timeZoneName').replace('GMT', 'UTC').replace(/\+0$/, '').replace('-', '−')})`;
};
/** The day of an instant at the facility. An alarm at 21:00 in Grenada belongs to that day, not to the next one in UTC. */
export const dayAt = (iso: string, timeZone: string): string => day(localDate(new Date(iso), timeZone));

const UPPER: Record<string, string> = { pv: 'PV', ev: 'EV', ac: 'AC', dc: 'DC' };
const SAID: Record<string, string> = { pq_voltage: 'Voltage quality', pq_harmonics: 'Harmonics', pq_flicker: 'Flicker', work_ordered: 'Work order raised' };
/** A stored code as words: in_progress → In progress, pv_array → PV array. */
export function words(code: string | null | undefined): string {
  if (!code) return '—';
  if (SAID[code]) return SAID[code];
  const s = code.replace(/_/g, ' ').replace(/\b[a-z]{2}\b/g, (w) => UPPER[w] ?? w);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const INTEGRATION: Record<string, string> = { no_telemetry: 'No data connection', not_connected: 'Not connected', pending_authorisation: 'Waiting for authorisation', active: 'Connected', error: 'Connection error', revoked: 'Access withdrawn', simulated: 'Simulated' };
export const integration = (s: string): string => INTEGRATION[s] ?? words(s);

/** Where an in-service date comes from. `singlePerson`: a historical date that one person stated and nobody confirmed. */
export function dateBasis(basis: string | null, singlePerson = false): string {
  if (singlePerson) return 'single-person attestation';
  return ({ commissioning_record: 'accepted commissioning record', legacy_attested: 'confirmed later by two people', legacy_unverified: 'date not verified' } as Record<string, string>)[basis ?? ''] ?? words(basis);
}

export interface AlarmTimes { raisedAt: string; clearedAt: string | null }
export const alarmTimes = (a: AlarmTimes, timeZone: string): string => `Raised ${dayAt(a.raisedAt, timeZone)}, ${a.clearedAt ? `cleared ${dayAt(a.clearedAt, timeZone)}` : 'still open'}`;

/** How each indicator is worked out, for a reader who is not an engineer. The formulas are in KPI_METHODS. */
const METHOD: Record<string, string> = {
  generation: 'Sum of the complete 15-minute readings.',
  specific_yield: 'Generation divided by DC capacity (IEC 61724-1, final yield Yf).',
  performance_ratio: 'Yf ÷ (POA irradiation ÷ 1 kW/m²) (IEC 61724-1).',
  expected_generation: 'DC capacity × reference daily yield × days with data.',
  performance_deviation: 'Generation compared with expected generation, as a percentage.',
  generation_losses: 'Expected generation minus generation; zero if generation was higher.',
  plant_availability: 'Daylight readings with generation, as a share of daylight readings with data (06:00–18:00 local time). Simplified: IEC 61724-1 uses an irradiance threshold.',
  inverter_availability: 'Share of daylight hours without a major or critical inverter alarm, averaged over all inverters.',
  grid_import: 'Sum of the complete 15-minute readings.',
  grid_export: 'Sum of the complete 15-minute readings.',
  self_consumption: '(Generation − export) ÷ generation.',
  peak_demand: 'Highest average demand in any 15 minutes.',
  battery_round_trip: 'Energy discharged divided by energy charged, over at least 7 days.',
  battery_cycles: 'Energy discharged divided by usable capacity.',
  estimated_savings: 'Solar energy used on site × import tariff, plus exported energy × export credit.',
  system_savings: '(Consumption − grid import) × import tariff, plus grid export × export credit. Solar and battery together; negative when the bill went up.',
  avoided_emissions: 'Generation × grid emission factor (versioned).',
  fault_history: 'Alarms raised in the period.',
  data_completeness: 'Share of the expected 15-minute readings (96 a day) that arrived. A meter can be missing in one that arrived.',
};
export const NO_IRRADIANCE = 'Not shown: needs measured plane-of-array irradiance for the whole period.';
const NO_BATTERY = 'Not shown: no battery data was received.';
const WITH_BATTERY: Record<string, string> = { self_consumption: 'Solar energy that the building used directly ÷ generation.', estimated_savings: 'Solar energy used on site × import tariff, plus solar energy exported × export credit.' };
/** Indicators that are withheld when the readings do not prove them. What the figure would have been is not explained then, but why there is none. */
const WITHHELD = new Set(['self_consumption', 'estimated_savings', 'system_savings']);
const sentence = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.!?]$/.test(s) ? '' : '.'}`;

/** The note of an indicator (packages/shared, computePerformance) as a sentence. '' when it says nothing to a reader. */
function note(n: string | undefined): string {
  if (!n || n === 'minor currency units') return ''; // the report shows the amount in the currency, not in cents
  const s = n.replace(/^minor currency units; /, '').replace(/(\d) %/g, '$1%');
  const cover = /^covers (\d+)% of the period; missing intervals are not counted as zero$/.exec(s);
  if (cover) return `Based on ${cover[1]}% of the period; missing readings are not counted as zero.`;
  return s === NIGHTS_MISSING ? sentence(s) : s.split('; ').map((x) => sentence(x)).join(' ');
}

type Kpi = { id: string; value: number | null; note?: string };
/** The "Method" column: what the figure is and, when it is missing, why. */
export function methodText(k: Kpi, all: Kpi[]): string {
  if (k.id === 'performance_ratio' && k.value == null) return NO_IRRADIANCE;
  if (k.id === 'fault_history') {
    const m = /^critical (\d+), major (\d+), minor (\d+), info (\d+)(?:; mean time to clear ([\d.]+) h)?(; only those that somebody recorded)?$/.exec(k.note ?? '');
    if (m) return `Alarms raised: ${m[1]} critical, ${m[2]} major, ${m[3]} minor, ${m[4]} information.${m[5] ? ` Average time to clear: ${m[5]} hour${m[5] === '1' ? '' : 's'}.` : ''}${m[6] ? ' Only those that somebody recorded: nothing reports faults to Tropos here.' : ''}`;
  }
  if (k.value == null && /^battery_/.test(k.id)) {
    const battery = all.find((x) => x.id === 'battery_round_trip')?.note;
    if (battery === 'no battery data') return NO_BATTERY;
    // With charge and discharge both received, only the capacity can be missing. With one of them, either can.
    if (k.id === 'battery_cycles') return battery === 'needs both charge and discharge data' ? 'Not shown: no battery discharge data was received, or the battery capacity is not recorded.' : 'Not shown: battery capacity is not recorded.';
  }
  // With a battery not all that is exported is solar energy, and not all that is generated is used at once.
  const battery = all.some((x) => x.id === 'system_savings'), said = battery ? WITH_BATTERY[k.id] : undefined;
  if (k.value == null && k.note && WITHHELD.has(k.id)) return `Not shown: ${/^[A-Z][a-z]/.test(note(k.note)) ? note(k.note)[0]!.toLowerCase() + note(k.note).slice(1) : note(k.note)}`;
  return [said ?? METHOD[k.id] ?? sentence(KPI_METHODS.find((m) => m.id === k.id)?.formula ?? words(k.id)), note(k.note)].filter(Boolean).join(' ');
}
