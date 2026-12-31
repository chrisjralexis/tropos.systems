// Pure mapping helpers for live data (no React Native imports — unit-tested in Node).
import { fromMinor, type VehicleDto } from '@tropos/shared';
import type { SessionListItem } from '@tropos/api-client';

/** Session times are shown in the charging site's own time zone (territory configuration); Grenada when unknown. */
const dateLabel = (iso: string | null, timeZone = 'America/Grenada') => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone }) + ', ' + new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone }) : '—');

export interface LiveHistoryItem {
  id: string; site: string; date: string; vehicle: string; kwh: string; costXcd: number;
  sessionId: string; siteId: string; receiptNumber: string | null; paymentStatus: string | null; state: string;
  /** The vehicle the session was started with (by id, never by model name). */
  vehicleId: string | null;
  /** The session's own currency and gross in minor units (null = not priced). costXcd is kept for the design screens. */
  currency: string | null; grossMinor: number | null;
  /** ISO end (or start) time — for month totals and "last charged". */
  at: string | null;
}


export function historyItem(s: SessionListItem, vehicles: VehicleDto[], timeZoneOf: (siteId: string) => string | null | undefined = () => null): LiveHistoryItem {
  const v = vehicles.find((x) => x.id === s.vehicleId);
  return {
    id: s.receiptNumber ?? s.id, sessionId: s.id, siteId: s.siteId, site: s.siteName, date: dateLabel(s.endedAt ?? s.startedAt ?? s.requestedAt, timeZoneOf(s.siteId) ?? undefined),
    vehicle: v ? `${v.model}` : s.vehiclePlate ?? '—', kwh: s.energyKwh == null ? '—' : s.energyKwh.toFixed(1), costXcd: s.gross ? fromMinor(s.gross) : 0,
    receiptNumber: s.receiptNumber ?? null, paymentStatus: s.paymentStatus ?? null, state: s.state,
    vehicleId: s.vehicleId ?? null, currency: s.gross?.currency ?? null, grossMinor: s.gross?.amountMinor ?? null,
    at: s.endedAt ?? s.startedAt ?? s.requestedAt ?? null,
  };
}

/** Billing reasons in the Issue screen become refund requests; the rest become support cases. */
export const ISSUE_ROUTING: ('refund' | 'charger_fault' | 'billing' | 'other')[] = ['refund', 'refund', 'refund', 'refund', 'charger_fault', 'other'];


// ── Privacy screen (live): built from what Core actually holds and applies ─────────────────────
export interface LiveService { name: string; shares: string; state: string; tone: 'success' | 'neutral' | 'brand'; meta: string; action: string }
export interface LiveRetentionRow { name: string; why: string; keep: string }

const SCOPE_LABEL: Record<string, string> = { soc: 'battery level', range: 'range', charge_state: 'charging status', location: 'location', odometer: 'odometer', trips: 'trips' };
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'America/Grenada' }).toUpperCase() : '—');

export function liveServices(privacy: { consents?: { id: string; vehicleId: string; provider: string; scopes: string[]; grantedAt: string | null; revokedAt: string | null }[] } | null,
  vehicles: { id: string; model: string }[]): LiveService[] {
  const consents = (privacy?.consents ?? []).filter((c) => !c.revokedAt);
  const rows: LiveService[] = consents.map((c) => ({
    name: `${vehicles.find((v) => v.id === c.vehicleId)?.model ?? 'Vehicle'} · ${c.provider.startsWith('sim.') ? 'simulated vehicle data' : c.provider}`,
    shares: `Read-only: ${c.scopes.map((s) => SCOPE_LABEL[s] ?? s).join(', ')}. Tropos never sends commands to the vehicle.`,
    state: 'CONNECTED', tone: 'success', meta: `SINCE ${day(c.grantedAt)}`, action: 'Manage',
  }));
  if (!rows.length) rows.push({ name: 'Vehicle data', shares: 'No vehicle is sharing data with Tropos. Vehicles added manually never show a battery level.', state: 'NOT CONNECTED', tone: 'neutral', meta: 'NO CONSENT GIVEN', action: 'Connect' });
  rows.push({ name: 'Payments (beta sandbox)', shares: 'The beta uses a payment simulator: no card details are collected and no real money moves.', state: 'SIMULATED', tone: 'brand', meta: 'NO CARD DATA HELD', action: 'Details' });
  return rows;
}

const RETENTION_LABEL: Record<string, { name: string; why: string }> = {
  payments: { name: 'Payments and receipts', why: 'Accounting and tax records; also your evidence in a dispute. Kept without your identity if you erase your account.' },
  vehicle_telemetry: { name: 'Vehicle telemetry', why: 'Battery, charging status and odometer readings you consented to. Deleted when you withdraw consent.' },
  notifications: { name: 'Notifications', why: 'Your in-app message history.' },
  auth_sessions: { name: 'Sign-in records', why: 'Security: which devices signed in, and when.' },
};

export function liveRetention(privacy: { retention?: { dataClass: string; retainDays: number | null; action: string }[] } | null): LiveRetentionRow[] {
  return (privacy?.retention ?? []).filter((r) => RETENTION_LABEL[r.dataClass]).map((r) => ({
    ...RETENTION_LABEL[r.dataClass]!,
    keep: r.action === 'keep' || r.retainDays == null ? 'KEPT · PERIOD UNDER REVIEW' : `${r.retainDays} DAYS`,
  }));
}

// ── Home / History / Account (live): totals from the person's own completed sessions ─────────────
const ymLocal = (d: Date) => d.toLocaleDateString('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'America/Grenada' });

export function monthSummary(history: LiveHistoryItem[], now: Date): { label: string; kwh: string; spendXcd: number; sessions: string } {
  const ym = ymLocal(now);
  const mine = history.filter((h) => h.state === 'completed' && h.at && ymLocal(new Date(h.at)) === ym);
  return {
    label: now.toLocaleDateString('en-GB', { month: 'long', timeZone: 'America/Grenada' }).toUpperCase(),
    kwh: mine.reduce((a, h) => a + (Number(h.kwh) || 0), 0).toFixed(0),
    spendXcd: mine.reduce((a, h) => a + h.costXcd, 0),
    sessions: String(mine.length),
  };
}

export function lastChargedLine(history: LiveHistoryItem[], now: Date): string {
  const last = history.filter((h) => h.state === 'completed' && h.at).sort((a, b) => Date.parse(b.at!) - Date.parse(a.at!))[0];
  if (!last) return 'No charging sessions yet';
  // Calendar days in Grenada local time (not 24-hour blocks): 23:56 on 30 Nov is "2 days ago" on 2 Dec.
  const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Grenada' });
  const days = Math.round((Date.parse(ymd(now)) - Date.parse(ymd(new Date(last.at!)))) / 86_400_000);
  return `Last charged ${days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`} · ${last.site}`;
}

export function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '—';
}

/** Per-vehicle totals for the current month, matched on the vehicle id (two cars of the same model stay separate). */
export function vehicleMonth(history: readonly LiveHistoryItem[], vehicleId: string, now: Date, timeZone = 'America/Grenada') {
  const ym = (d: Date) => d.toLocaleDateString('en-CA', { year: 'numeric', month: '2-digit', timeZone });
  const cur = ym(now);
  const mine = history.filter((h) => h.vehicleId === vehicleId && h.state === 'completed' && h.at && ym(new Date(h.at)) === cur);
  return {
    kwh: mine.reduce((a, h) => a + (Number(h.kwh) || 0), 0),
    grossMinor: mine.reduce((a, h) => a + (h.grossMinor ?? 0), 0),
    sessions: mine.length,
  };
}

// ── Server-side spending summary (GET /v1/me/spending) → Driver display. Currencies are never added together. ──
import type { Spending } from '@tropos/api-client';
import { CURRENCY_SYMBOL, isCurrency } from '@tropos/shared';
const sym = (c: string) => (isCurrency(c) ? CURRENCY_SYMBOL[c] : c);
const amt = (minor: number) => (minor / 100).toFixed(2);

/** The sum of what is known; null when there is something and nothing of it is known. */
const sumKnown = (xs: (number | null)[]): number | null => (xs.length && xs.every((x) => x == null) ? null : xs.reduce<number>((a, x) => a + (x ?? 0), 0));
/** What the meter counted, for the page after a session. A session that never began took nothing; of any other without a reading the energy is not known. */
export const deliveredText = (s: { state: string; startedAt: string | null; energyKwh: { value: number | null }; price?: { energyKwh: number } | null }): string =>
  (s.price ? s.price.energyKwh.toFixed(1) : s.energyKwh.value != null ? s.energyKwh.value.toFixed(1) : s.state === 'failed' && !s.startedAt ? '0.0' : '—');

export interface MonthView {
  label: string;
  /** Personal spend (captured, net of refunds) in the main currency; null when no figure is available. */
  spend: string | null; currency: string;
  /** Other currencies, e.g. "+ Bds$ 96.00", shown separately — never converted or summed. */
  other: string | null;
  kwh: string; sessions: string;
  /** e.g. "2 sessions billed to your fleet" (not part of personal spend). */
  fleetNote: string | null;
  /** e.g. "1 session unpaid (EC$ 18.50)". */
  unpaidNote: string | null;
}

export function monthView(s: Spending | null, preferredCurrency: string | null, timeZone = 'America/Grenada'): MonthView {
  const label = s ? new Date(s.period.from).toLocaleDateString('en-GB', { month: 'long', timeZone }).toUpperCase() : new Date().toLocaleDateString('en-GB', { month: 'long', timeZone }).toUpperCase();
  if (!s) return { label, spend: null, currency: preferredCurrency ? sym(preferredCurrency) : '—', other: null, kwh: '—', sessions: '—', fleetNote: null, unpaidNote: null };
  const rows = [...s.currencies].sort((a, b) => (a.currency === preferredCurrency ? -1 : b.currency === preferredCurrency ? 1 : b.personal.grossMinor - a.personal.grossMinor));
  const main = rows.find((c) => isCurrency(c.currency)) ?? rows[0], priced = !main || main.personal.sessions === 0 || (main.personal.unpricedSessions ?? 0) < main.personal.sessions; // sessions without any price are not free ones
  const buckets = s.currencies.flatMap((c) => [c.personal, c.fleet]).filter((b) => b.sessions > 0);
  const kwh = sumKnown(buckets.map((b) => b.energyKwh)); // energy is unit-safe to add; without any reading it is not 0
  const sessions = s.currencies.reduce((a, c) => a + c.personal.sessions + c.fleet.sessions, 0);
  const fleet = s.currencies.reduce((a, c) => a + c.fleet.sessions, 0);
  const unpaid = s.currencies.filter((c) => c.personal.unpaidSessions > 0);
  return {
    label,
    spend: !priced ? null : main ? amt(main.personal.netMinor) : amt(0),
    currency: sym(main?.currency ?? preferredCurrency ?? 'XCD'),
    other: rows.filter((c) => c !== main).filter((c) => c.personal.netMinor > 0).map((c) => `+ ${sym(c.currency)} ${amt(c.personal.netMinor)}`).join(' · ') || null,
    kwh: kwh == null ? '—' : kwh.toFixed(0), sessions: String(sessions),
    fleetNote: fleet ? `${fleet} session${fleet === 1 ? '' : 's'} billed to your fleet (not included in your spend)` : null,
    unpaidNote: unpaid.length ? unpaid.map((c) => `${c.personal.unpaidSessions} unpaid (${sym(c.currency)} ${amt(c.personal.unpaidMinor)})`).join(' · ') : null,
  };
}

/** One vehicle's month from the summary: energy and sessions, and spend per currency (never summed). */
export function vehicleView(s: Spending | null, vehicleId: string): { kwh: number | null; sessions: number; spend: { currency: string; minor: number; paidBy: 'personal' | 'fleet' }[] } {
  const rows = (s?.vehicles ?? []).filter((v) => v.vehicleId === vehicleId);
  return {
    kwh: sumKnown(rows.map((v) => v.energyKwh)),
    sessions: rows.reduce((a, v) => a + v.sessions, 0),
    spend: rows.filter((v) => (v.unpricedSessions ?? 0) < v.sessions).map((v) => ({ currency: sym(v.currency), minor: v.grossMinor, paidBy: v.paidBy })),
  };
}

// ── C.9.3: measured charging summary (GET /v1/me/charging/summary) → Driver display. ──
import type { ChargingSummary } from '@tropos/api-client';
export type SummaryTile = { label: string; value: string; note: string };
/** C.9.4.6: tag follows the server's provenance; sandbox sessions are never shown as MEASURED. */
export type SummaryTag = 'MEASURED' | 'SIMULATED' | 'MIXED';
export type SummaryBar = { month: string; label: string; fullLabel: string; showLabel: boolean; kwh: number | null; height: number; current: boolean; partial: boolean };
export type SummaryView = { tag: SummaryTag | null; tiles: SummaryTile[]; bars: SummaryBar[]; quality: string[]; basis: string };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Unknown is "—", never 0 (ADR-0008); currencies are listed separately, never added together.
 *  C.9.6.1 (C961-08): the chart shows every month of the selected period (3, 6, 12 or 24), not a fixed six; pass
 *  lastMonths only to deliberately show fewer. Over 12 months, axis labels are thinned (every sixth month, with the
 *  year) so they stay legible at 320 px; every bar keeps its full label for screen readers. */
export function chargingSummaryView(s: ChargingSummary | null, barMaxPx = 84, lastMonths?: number): SummaryView {
  const dash = '—';
  if (!s) return { tag: null, tiles: [{ label: 'SESSIONS', value: dash, note: 'Could not load your charging records' }], bars: [], quality: [], basis: '' };
  const money = (minor: number) => (minor / 100).toFixed(2);
  const spend = s.spendByCurrency.filter((c) => c.pricedSessions > 0);
  const refunds = s.spendByCurrency.filter((c) => c.refundedMinor > 0);
  const tiles: SummaryTile[] = [
    { label: 'SESSIONS', value: String(s.sessions), note: `${s.sessionsPerMonth.toFixed(1)} per month on average` },
    { label: 'ENERGY DELIVERED', value: s.energyKwh == null ? dash : `${s.energyKwh.toFixed(0)} kWh`,
      note: s.averageKwhPerSession == null ? (s.sessions ? 'No meter readings recorded yet' : 'No completed sessions yet') : `${s.averageKwhPerSession.toFixed(1)} kWh per metered session` },
    { label: 'AVERAGE SESSION', value: s.averageDurationMinutes == null ? dash : `${s.averageDurationMinutes} min`, note: 'Plugged-in time, start to stop' },
    { label: 'SPENT', value: spend.length ? spend.map((c) => `${sym(c.currency)} ${money(c.grossMinor)}`).join(' · ') : (s.sessions ? dash : '0.00'),
      note: refunds.length ? `Before refunds. Refunded: ${refunds.map((c) => `${sym(c.currency)} ${money(c.refundedMinor)}`).join(' · ')}` : 'Session prices before refunds, by currency' },
  ];
  const recent = lastMonths == null ? s.monthly : s.monthly.slice(-lastMonths);
  const max = Math.max(0, ...recent.map((m) => m.energyKwh ?? 0));
  const n = recent.length;
  const step = n <= 6 ? 1 : n <= 12 ? 2 : 6;
  const bars = recent.map((m, i): SummaryBar => ({
    month: m.month,
    label: (MONTHS[Number(m.month.slice(5, 7)) - 1] ?? m.month) + (n > 12 ? ` ’${m.month.slice(2, 4)}` : ''),
    fullLabel: `${MONTHS[Number(m.month.slice(5, 7)) - 1] ?? m.month} ${m.month.slice(0, 4)}`,
    showLabel: (n - 1 - i) % step === 0, kwh: m.energyKwh,
    height: m.energyKwh != null && max > 0 ? Math.max(3, Math.round((m.energyKwh / max) * barMaxPx)) : m.energyKwh == null ? 0 : 3,
    current: i === recent.length - 1, partial: !!m.partial,
  }));
  const quality: string[] = [];
  if (s.simulatedSessions > 0) quality.push(s.simulatedSessions === s.sessions ? 'All of these sessions ran on the sandbox charging network (simulated).' : `${s.simulatedSessions} of ${s.sessions} sessions ran on the sandbox charging network (simulated).`);
  if (s.sessionsMissingEnergy > 0) quality.push(`${s.sessionsMissingEnergy} session${s.sessionsMissingEnergy === 1 ? '' : 's'} had no meter reading; counted, but no energy added.`);
  if (s.unpricedSessions > 0) quality.push(`${s.unpricedSessions} session${s.unpricedSessions === 1 ? '' : 's'} had no recorded price; not counted as spend.`);
  if (bars.some((b) => b.partial)) quality.push('This month is still in progress.');
  const tag: SummaryTag | null = s.provenance === 'measured' ? 'MEASURED' : s.provenance === 'simulated' ? 'SIMULATED' : s.provenance === 'mixed' ? 'MIXED' : null;
  return { tag, tiles, bars, quality, basis: s.basis };
}

// ── C.9.4.6: manual home-charging log ────────────────────────────────────────────
export type HomeChargingForm = { date: string; start: string; end: string; kwh: string; cost: string; currency: string; note: string };
/**
 * Turns the form into an API entry, or a message the driver can act on. Times are the device's local time. An empty
 * cost stays unknown (never 0); a cost needs a currency. Nothing here is measured: the entry is labelled manual.
 */
export function parseHomeChargingForm(f: HomeChargingForm, now = new Date()): { entry: import('@tropos/api-client').HomeChargingInput } | { error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date.trim())) return { error: 'Enter the date as YYYY-MM-DD.' };
  if (!/^\d{1,2}:\d{2}$/.test(f.start.trim())) return { error: 'Enter the start time as HH:MM.' };
  const at = (t: string) => new Date(`${f.date.trim()}T${t.trim().padStart(5, '0')}:00`);
  const start = at(f.start);
  if (Number.isNaN(start.getTime())) return { error: 'That date or start time does not exist.' };
  if (start.getTime() > now.getTime() + 5 * 60_000) return { error: 'The start cannot be in the future.' };
  let end: Date | null = null;
  if (f.end.trim()) {
    if (!/^\d{1,2}:\d{2}$/.test(f.end.trim())) return { error: 'Enter the end time as HH:MM, or leave it empty.' };
    end = at(f.end);
    if (end <= start) end = new Date(end.getTime() + 24 * 3600_000); // overnight: ends the next morning
  }
  const kwh = Number(f.kwh.replace(',', '.'));
  if (!f.kwh.trim() || !Number.isFinite(kwh) || kwh <= 0 || kwh > 300) return { error: 'Enter the energy in kWh (more than 0, at most 300).' };
  let costMinor: number | null = null;
  if (f.cost.trim()) {
    const c = Number(f.cost.replace(',', '.'));
    if (!Number.isFinite(c) || c < 0) return { error: 'Enter the cost as a number, or leave it empty.' };
    costMinor = Math.round(c * 100);
  }
  const currency = f.currency.trim().toUpperCase();
  if (costMinor != null && !/^[A-Z]{3}$/.test(currency)) return { error: 'A cost needs a three-letter currency, such as XCD.' };
  return { entry: {
    startedAt: start.toISOString(), endedAt: end ? end.toISOString() : null, energyKwh: Math.round(kwh * 1000) / 1000,
    costMinor, currency: costMinor != null ? currency : null, note: f.note.trim() ? f.note.trim().slice(0, 280) : null,
  } };
}

// ── C.9.5: home-charging reporting periods and editing ───────────────────────
export type HomeChargingPeriod = 'month' | '3m' | '12m' | 'all';
export const HOME_CHARGING_PERIODS: { id: HomeChargingPeriod; label: string }[] = [
  { id: 'month', label: 'This month' }, { id: '3m', label: '3 months' }, { id: '12m', label: '12 months' }, { id: 'all', label: 'All time' },
];
/** Inclusive local dates (America/Grenada, the territory's reporting zone) for a period ending today. */
export function homeChargingRange(p: HomeChargingPeriod, now = new Date()): { from?: string; to?: string; label: string } {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Grenada', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const first = (back: number) => { const d = new Date(Date.UTC(y, m - 1 - back, 1)); return d.toISOString().slice(0, 10); };
  const mon = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  if (p === 'all') return { label: 'All time' };
  const from = first(p === 'month' ? 0 : p === '3m' ? 2 : 11);
  return { from, to: today, label: p === 'month' ? `${mon(from)} so far` : `${mon(from)} – ${mon(today)}` };
}
/** The form for editing an existing entry, in the device's local time (the inverse of parseHomeChargingForm). */
export function homeChargingFormOf(e: import('@tropos/api-client').HomeChargingEntry): HomeChargingForm {
  const s = new Date(e.startedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return {
    date: `${s.getFullYear()}-${pad(s.getMonth() + 1)}-${pad(s.getDate())}`, start: hm(s), end: e.endedAt ? hm(new Date(e.endedAt)) : '',
    kwh: String(e.energyKwh), cost: e.costMinor != null ? (e.costMinor / 100).toFixed(2) : '', currency: e.currency ?? '', note: e.note ?? '',
  };
}

// ── C.10.3C: the connected vehicle (My EV, Vehicle permissions). These screens showed design samples in the live build:
// a last session, 142 kWh, a connection date. Everything here comes from the driver's sessions and consents. ──
export const TELEMATICS_SCOPES: { id: string; name: string; why: string }[] = [
  { id: 'soc', name: 'Battery level', why: 'Shown on Home, My EV and in your fleet\'s readiness.' },
  { id: 'range', name: 'Range', why: 'The car\'s own estimate of the distance it can still drive.' },
  { id: 'charge_state', name: 'Charging status', why: 'Whether the car reports that it is charging.' },
  { id: 'odometer', name: 'Odometer', why: 'Optional. The distance driven in total.' },
  { id: 'location', name: 'Vehicle location', why: 'Optional. Tropos works without it.' },
];
export interface LiveEvView {
  monthKwh: string; monthSpend: string; monthSpendLabel: string; monthSessions: string; lastSession: string | null;
  consentId: string | null; sharedSince: string | null; scopes: { id: string; name: string; why: string; on: boolean }[];
}
type ConsentRow = { id: string; vehicleId: string; scopes: string[]; grantedAt: string | null; revokedAt: string | null };
export function liveEvView(v: Pick<VehicleDto, 'id' | 'telematics'> | null, d: { history: readonly LiveHistoryItem[]; spending: Spending | null; privacy: { consents?: ConsentRow[] } | null }): LiveEvView {
  const month = v && d.spending ? vehicleView(d.spending, v.id) : null;
  const personal = month?.spend.filter((x) => x.paidBy === 'personal') ?? [];
  const last = v ? d.history.filter((h) => h.vehicleId === v.id && h.state === 'completed' && h.at).sort((a, b) => Date.parse(b.at!) - Date.parse(a.at!))[0] : undefined;
  const consentId = v?.telematics.consentId ?? null;
  const consent = consentId ? (d.privacy?.consents ?? []).find((c) => c.id === consentId) : undefined;
  const given = consentId ? v!.telematics.scopes : [];
  return {
    monthKwh: month?.kwh != null ? month.kwh.toFixed(0) : '—', monthSessions: month ? String(month.sessions) : '—',
    // One currency: the figure alone, with the currency in its label. More than one: each amount with its own.
    monthSpend: !month ? '—' : personal.length === 1 ? amt(personal[0]!.minor) : personal.length ? personal.map((x) => `${x.currency} ${amt(x.minor)}`).join(' · ') : month.spend.length ? 'Fleet' : month.sessions ? '—' : '0.00',
    monthSpendLabel: personal.length === 1 ? `${personal[0]!.currency} this month` : !personal.length && month?.spend.length ? 'billed to your fleet' : 'spent this month',
    lastSession: last ? `${last.date.split(',')[0]} · ${last.kwh === '—' ? 'energy not known' : `${last.kwh} kWh`}` : null,
    consentId, sharedSince: consent?.grantedAt ? new Date(consent.grantedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Grenada' }) : null,
    scopes: TELEMATICS_SCOPES.map((x) => ({ ...x, on: given.includes(x.id) })),
  };
}

/** Battery left on arrival, from the car's own level and range and a real road distance. Unknown → null, never a guess. */
export function arrivalPct(soc: number | null, rangeKm: number | null, roadKm: number | null): number | null {
  if (soc == null || rangeKm == null || roadKm == null || soc <= 0 || rangeKm <= 0) return null;
  return Math.max(0, Math.round(soc - (roadKm * soc) / rangeKm));
}
