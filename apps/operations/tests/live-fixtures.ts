// Synthetic answers of Tropos Core for one role, for tests that render whole live screens without a browser.
// `empty`: a new organisation with nothing recorded. `failed`: every dataset that may fail did fail. `sparse`: one record
// of each kind with the optional fields missing.
import type { Live, Role } from '../src/live';

export type Variant = 'empty' | 'failed' | 'sparse';
export const VARIANTS: Variant[] = ['empty', 'failed', 'sparse'];
const T = 'ten_x';
const PERMS: Record<string, string[]> = { operator: ['chargers.read'], admin: ['audit.read'], fleet: ['vehicles.write'], orgrole: [], ministry: [], host: [], driver: [], energy: [] };

export function liveFixture(role: Role, variant: Variant): Live {
  const failed = variant === 'failed', some = variant === 'sparse';
  const opt = <X,>(x: X): X | null => (failed ? null : x);
  const list = <X,>(...x: X[]): X[] => (some ? x : []);
  const now = Date.now();
  const iso = (h: number) => new Date(now + h * 3_600_000).toISOString();
  const optional: Record<string, string[]> = {
    operator: ['daily', 'cases', 'disputes', 'tariffs', 'report', 'payments'], fleet: ['daily', 'drivers', 'schedule', 'depots', 'matrix', 'plans'], orgrole: ['invitations', 'report'],
    ministry: ['emissions.m', 'emissions.q3', 'emissions.y', 'emissions.b', 'grid'], host: [], admin: ['plans'], driver: ['privacy'], energy: ['site', 'rec'],
  };
  const connector = { connectorNo: 1, standard: 'Type 2', status: 'available', powerKw: 22 };
  const site = { id: 'site_x', name: 'Site X', parish: 'Parish X', operatorTenantId: T, lifecycle: 'live', access: 'public', chargers: [{ connectors: [connector] }] };
  const session = { id: 'ses_abcdefghijkl', state: 'completed', siteId: 'site_x', chargerOcppId: 'X-1', connectorNo: 1, startedAt: null, endedAt: null, energyKwh: null, gross: null };
  const zero = { amountMinor: 0, currency: 'XCD' };
  const costs = { data: [], totals: { energyKwh: 0, cost: zero } };
  const emission = opt({ period: { from: '2026-12-01', to: '2026-12-22' }, rows: [], methodology: { emissionFactorId: null, factorStatus: null, iceLitresPer100km: 0 } });
  const daily = opt({ period: { from: '2026-12-21', to: '2026-12-22', timeZone: 'America/Grenada' }, days: ['2026-12-21', '2026-12-22'].map((day) => ({ day, sessions: 0, energyKwh: 0, amounts: [], unpriced: 0 })), now: { active: 0, activeSites: 0, interrupted: 0 } });
  const data: Record<Role, Record<string, unknown>> = {
    operator: { chargers: list({ id: 'chg_x', ocppId: 'X-1', siteName: 'Site X', lifecycle: 'live', freshness: 'unavailable', lastSeenAt: null, utilisation30d: null, connectors: [connector] }), sessions: list(session), daily, sites: list(site),
      cases: opt([]), disputes: opt(list({ id: 'sup_x1', state: 'open', category: 'billing', channel: 'in_app', reporter: 'Reporter X', description: 'Complaint X', ageHours: 1, siteName: null, receiptNumber: null, currency: null, paidMinor: null, requestedAmountMinor: null, decision: null, evidence: null })),
      tariffs: opt([]), report: opt({ period: { from: '2026-12-01' }, sites: [], refunds: [] }), payments: opt([]) },
    fleet: { ready: list({ id: 'veh_x', plate: 'X 1', make: 'Make', model: 'Model', depot: null, telematics: 'none', batteryKwh: 50, soc: { value: null, observedAt: null }, freshness: 'unavailable', readiness: 'NO DATA', reason: 'No reading', assignment: null, charging: null }),
      costs, costsMtd: costs, daily, drivers: opt([]), schedule: opt({ data: [], peakLabel: '' }), depots: opt([]), matrix: opt({ roles: [], rows: [], monitoring: [] }), plans: opt([]) },
    orgrole: { departments: [], users: [], sites: list(site), invitations: opt([]), report: opt({ sites: [] }) },
    ministry: { national: { byParish: [], byNetwork: [], adoption: { tropoRegisteredEvs: 0 }, infrastructure: { liveSites: 0, connectors: 0 }, utilisation: { energyKwh: null, suppressed: false, simulated: true }, emissions: { avoidedKg: null } }, sites: list(site),
      emissions: { m: emission, q3: emission, y: emission, b: emission }, emissionFrom: {}, grid: opt({ period: { from: '2026-12-01', to: '2026-12-22' }, chargingProfileKw: [], chargingPeak: null, shareInEveningPeak: null }) },
    host: { statement: { period: { from: '2026-12-01' }, sites: [] } },
    admin: { tenants: [], health: { database: 'pg', chargers: { online: 0, total: 0 }, simulation: true, energyLatestInterval: null, integrations: [], status: 'ok' }, audit: [], plans: opt([]) },
    driver: { vehicles: list({ id: 'veh_x', make: 'Make', model: 'Model', plate: 'X 1', ownership: 'fleet', soc: { value: null }, range: { value: null }, assignment: null }), sessions: [], privacy: opt({ preferences: null, currentNoticeVersion: 'v1', noticeStatus: 'draft' }) },
    energy: { site: opt({ dcKwp: 0, series: [] }), rec: opt({ data: [] }) },
  };
  return {
    role, email: 'session', tenantId: T, tenants: [{ id: T, name: 'Organisation X' }], loadedAt: iso(0), data: data[role],
    me: { user: { id: 'usr_x', displayName: 'Person X', email: 'person.x@example.invalid' }, memberships: [{ tenantId: T, tenantName: 'Organisation X', role: 'org_admin' }], permissions: PERMS[role] },
    availability: Object.fromEntries(optional[role]!.map((k) => [k, failed ? { state: 'unavailable', syncedAt: null, reason: 'test' } : { state: 'current', syncedAt: iso(0), reason: null }])) as Live['availability'],
    energySites: some ? [{ id: 'es_x', name: 'Energy site X' }] : [], energySiteId: some ? 'es_x' : null,
  };
}
