// Charging service: session state machine, pricing and payment capture.
// Shared by HTTP handlers and the background engine, so session progress no
// longer depends on someone polling (the engine ticks active sessions).

import { effectivePaymentStatusSql } from './payments';
import { assertTransition, freshness, priceSession, STALE_AFTER_S, type SessionDto, type SessionState, type TariffVersion, formatMoney, money, type CurrencyCode } from '@tropos/shared';
import type { Queryable } from '../db/db';
import type { Actor, Deps } from '../modules/common';
import { audit, iso, newId, num, sessionWh, systemActor } from '../modules/common';
import type { ChargerRef, ChargingEvent } from '../integrations/charging/types';
import { notFound } from '../http/errors';
import { allocateReceipt } from './payments';

type Row = Record<string, unknown>;
export const ACTIVE_STATES: SessionState[] = ['requested', 'authorising', 'handshake', 'charging', 'suspended', 'finishing'];
/** States in which a driver occupies a charger (one at a time; database index sessions_active_user_uq). */
export const DRIVER_BUSY_STATES: SessionState[] = ['requested', 'authorising', 'handshake', 'charging', 'suspended'];
/** How long a start reservation may wait for its dispatch outcome before it is failed as unconfirmed. */
export const START_UNCONFIRMED_MS = 2 * 60_000;
/** A card capture intent older than this with no recorded outcome is treated as "outcome unknown": never re-captured. */
export const CAPTURE_UNCONFIRMED_MS = 2 * 60_000;

export async function chargerRef(q: Queryable, chargerId: string, connectorNo: number): Promise<ChargerRef & { tenantId: string; siteId: string; standard: string; lifecycle: string }> {
  const r = (await q.query<Row>(`SELECT c.id, c.ocpp_id, c.last_seen_at, c.tenant_id, c.site_id, c.lifecycle, k.status, k.power_kw, k.mode, k.standard
    FROM chargers c JOIN connectors k ON k.charger_id=c.id WHERE c.id=$1 AND k.connector_no=$2`, [chargerId, connectorNo])).rows[0];
  if (!r) throw notFound('connector');
  return { chargerId: r.id as string, ocppId: r.ocpp_id as string, connectorNo, lastSeenAt: iso(r.last_seen_at), connectorStatus: r.status as string,
    powerKw: num(r.power_kw), mode: r.mode as 'AC', tenantId: r.tenant_id as string, siteId: r.site_id as string, standard: r.standard as string, lifecycle: r.lifecycle as string };
}

export function tariffOf(r: Row): TariffVersion {
  return { id: r.id as string, currency: r.currency as CurrencyCode, energyPriceMinorPerKwh: num(r.energy_price_minor_per_kwh), idleFeeMinorPerMin: num(r.idle_fee_minor_per_min),
    idleGraceMin: num(r.idle_grace_min), sessionFeeMinor: num(r.session_fee_minor), taxRate: num(r.tax_rate), effectiveFrom: iso(r.effective_from)!, effectiveTo: iso(r.effective_to) };
}

export function sessionDto(s: Row, tariff: TariffVersion | null, now: Date): SessionDto & { failureReason: string | null; paymentId: string | null; receiptNumber: string | null; paymentStatus: string | null } {
  const wh = sessionWh(s.meter_start_wh, s.last_meter_wh), kwh = wh == null ? null : wh / 1000;
  const meterAt = iso(s.last_meter_at);
  const price = s.state === 'completed' && tariff && sessionWh(s.meter_start_wh, s.meter_stop_wh) != null ? priceSession(tariff, num(s.meter_start_wh), num(s.meter_stop_wh)) : null;
  return {
    id: s.id as string, siteId: s.site_id as string, chargerId: s.charger_id as string, connectorNo: num(s.connector_no), vehicleId: (s.vehicle_id as string) ?? null,
    state: s.state as SessionState, startedAt: iso(s.started_at), endedAt: iso(s.ended_at),
    energyKwh: { value: kwh, unit: 'kWh', source: 'measured', quality: s.simulated ? 'simulated' : 'good', observedAt: meterAt, receivedAt: meterAt, provider: 'sim.ocpp16' },
    powerKw: { value: s.state === 'charging' && s.last_power_w != null ? num(s.last_power_w) / 1000 : null, unit: 'kW', source: 'measured',
      quality: freshness(meterAt, STALE_AFTER_S.meterValue, now) === 'live' ? (s.simulated ? 'simulated' : 'good') : 'suspect', observedAt: meterAt, receivedAt: meterAt, provider: 'sim.ocpp16' },
    price, simulated: Boolean(s.simulated),
    failureReason: (s.failure_reason as string) ?? null,
    paymentId: (s.payment_id as string) ?? null, receiptNumber: (s.receipt_number as string) ?? null, paymentStatus: (s.payment_status as string) ?? null,
  };
}

import { notify } from '../modules/driver';

export function createChargingService(deps: Deps) {
  const sysFor = (tenantId: string) => ({ tenantIds: [tenantId], userId: null });

  async function applyEvents(s: Row, events: ChargingEvent[], tx?: Queryable): Promise<Row> {
    if (!events.length) return s;
    let state = s.state as SessionState;
    const patch: Row = {};
    for (const e of events) {
      if (e.type === 'status' && e.state !== state) { assertTransition(state, e.state); state = e.state; if (e.state === 'charging') patch.started_at = e.at; }
      if (e.type === 'transaction_started') { patch.meter_start_wh = e.meterStartWh; patch.last_meter_wh = e.meterStartWh; patch.last_meter_at = e.at; }
      if (e.type === 'meter') { patch.last_meter_wh = e.energyWh; patch.last_power_w = e.powerW; patch.last_meter_at = e.at; }
      if (e.type === 'transaction_stopped') { patch.meter_stop_wh = e.meterStopWh; patch.ended_at = e.at; }
    }
    const next: Row = { ...s, ...patch, state };
    const write = (q: Queryable) => q.query(
      `UPDATE charging_sessions SET state=$2, started_at=$3, meter_start_wh=$4, last_meter_wh=$5, last_power_w=$6, last_meter_at=$7, meter_stop_wh=$8, ended_at=$9 WHERE id=$1`,
      [s.id, state, next.started_at ?? null, next.meter_start_wh ?? null, next.last_meter_wh ?? null, next.last_power_w ?? null, next.last_meter_at ?? null, next.meter_stop_wh ?? null, next.ended_at ?? null]);
    if (tx) await write(tx); else await deps.db.tx(sysFor(s.tenant_id as string), write);
    return next;
  }

  async function heldWithoutStart(s: Row, actor: Actor): Promise<Row> {
    const held = await deps.db.sys(async (q) => {
      const r = (await q.query<Row>(`UPDATE charging_sessions SET state='interrupted', failure_reason='no meter reading at the start: the energy is not known, and nothing was charged' WHERE id=$1 AND state='finishing' AND meter_start_wh IS NULL RETURNING *`, [s.id])).rows[0];
      if (r) await audit(q, actor, { tenantId: r.tenant_id as string, action: 'session.held.no_start_reading', category: 'money', targetType: 'session', targetId: r.id as string, detail: { meterStopWh: num(r.meter_stop_wh) } });
      return r;
    });
    if (held) deps.alerts.alert(`charging.no_start_reading.${s.id}`, `Session ${s.id} ended without a meter reading at its start: the energy is not known, nothing was charged; review required`, { session: s.id });
    return held ?? s;
  }

  /** Price, capture and close a session. Exactly-once: guarded by state='finishing' under row lock. */
  async function finalise(s: Row, actor: Actor): Promise<Row> {
    if (s.meter_stop_wh == null) return s;
    // Without the reading at the start nobody knows the energy, and no price can be worked out. It was taken for 0: the whole register of the charger was the
    // energy of one session. Nothing is captured; a person settles it.
    if (s.meter_start_wh == null) return heldWithoutStart(s, actor);
    // Card payments (Phase 6 WS3): the provider is never called inside the database transaction. An intent row is
    // recorded first (one per session: payments_one_per_session), the capture runs outside any transaction, and its
    // outcome is settled below. An intent found with no outcome is never captured again: it is settled as unknown
    // once older than CAPTURE_UNCONFIRMED_MS (left alone before that, in case another worker is mid-capture).
    let card: { payId: string; outcome: 'captured' | 'declined' | 'unknown'; providerRef: string | null } | null = null;
    if (s.payment_method === 'card_sandbox') {
      const intent = await deps.db.sys(async (q) => {
        const cur = (await q.query<Row>('SELECT * FROM charging_sessions WHERE id=$1 FOR UPDATE', [s.id])).rows[0]!;
        if (cur.state !== 'finishing') return { done: cur };
        const existing = (await q.query<Row>('SELECT * FROM payments WHERE session_id=$1', [cur.id])).rows[0];
        if (existing) return { existing };
        const t = tariffOf((await q.query<Row>('SELECT * FROM tariff_versions WHERE id=$1', [cur.tariff_version_id])).rows[0]!);
        const p = priceSession(t, num(cur.meter_start_wh), num(cur.meter_stop_wh), 0);
        const payId = newId('pay');
        await q.query(`INSERT INTO payments (id,tenant_id,session_id,user_id,provider,provider_ref,amount_minor,currency,status,created_at) VALUES ($1,$2,$3,$4,$5,NULL,$6,$7,'authorised',$8)`,
          [payId, cur.tenant_id, cur.id, cur.user_id, deps.payments.key, p.gross.amountMinor, p.gross.currency, deps.now().toISOString()]);
        return { created: { payId, amountMinor: p.gross.amountMinor, currency: p.gross.currency } };
      });
      if ('done' in intent) return intent.done!;
      if ('existing' in intent) {
        const e = intent.existing!;
        if (e.status === 'authorised' && deps.now().getTime() - new Date(e.created_at as string).getTime() < CAPTURE_UNCONFIRMED_MS) return s; // maybe in flight elsewhere
        card = { payId: e.id as string, outcome: e.status === 'captured' ? 'captured' : e.status === 'authorised' ? 'unknown' : 'declined', providerRef: (e.provider_ref as string) ?? null };
      } else {
        const c0 = intent.created!;
        try {
          const r = await deps.payments.capture({ amountMinor: c0.amountMinor, currency: c0.currency, reference: s.id as string, method: 'card_sandbox' });
          card = { payId: c0.payId, outcome: r.status === 'captured' ? 'captured' : 'declined', providerRef: r.providerRef };
        } catch {
          card = { payId: c0.payId, outcome: 'unknown', providerRef: null };
        }
      }
    }
    const box: { done: { currency: CurrencyCode; userId: string; tenantId: string; id: string; kwh: number; grossMinor: number; receipt: string | null; status: string } | null } = { done: null };
    const result = await deps.db.sys(async (q) => {
      const cur = (await q.query<Row>('SELECT * FROM charging_sessions WHERE id=$1 FOR UPDATE', [s.id])).rows[0]!;
      if (cur.state !== 'finishing') return cur; // already finalised by another worker
      const t = tariffOf((await q.query<Row>('SELECT * FROM tariff_versions WHERE id=$1', [cur.tariff_version_id])).rows[0]!);
      const p = priceSession(t, num(cur.meter_start_wh), num(cur.meter_stop_wh), 0);
      let status: 'captured' | 'failed' | 'declined' | 'authorised' = 'captured';
      let provider = 'wallet', providerRef: string | null = null;
      if (card) {
        // Outcome of the capture made outside this transaction; 'unknown' stays 'authorised' (no receipt, review).
        status = card.outcome === 'captured' ? 'captured' : card.outcome === 'declined' ? 'declined' : 'authorised';
        provider = deps.payments.key; providerRef = card.providerRef;
      } else if (cur.payment_method === 'fleet_account') {
        provider = 'fleet_invoice';
      } else {
        const w = (await q.query<Row>('SELECT balance_minor, currency FROM wallets WHERE user_id=$1 FOR UPDATE', [cur.user_id])).rows[0];
        // Never debit across currencies; insufficient or mismatched funds → payment failed and routed for review.
        if (!w || w.currency !== p.gross.currency || num(w.balance_minor) < p.gross.amountMinor) status = 'failed';
        else {
          await q.query('UPDATE wallets SET balance_minor = balance_minor - $2 WHERE user_id=$1', [cur.user_id, p.gross.amountMinor]);
          await q.query(`INSERT INTO ledger_entries (tenant_id,user_id,kind,amount_minor,currency,session_id) VALUES ('ten_public',$1,'charge',$2,$3,$4)`, [cur.user_id, -p.gross.amountMinor, p.gross.currency, cur.id]);
        }
      }
      const receipt = status === 'captured' ? await allocateReceipt(q, cur.tenant_id as string, deps.now()) : null;
      await q.query(`UPDATE charging_sessions SET state='completed', gross_minor=$2, net_minor=$3, tax_minor=$4, currency=$5 WHERE id=$1`, [cur.id, p.gross.amountMinor, p.net.amountMinor, p.tax.amountMinor, p.gross.currency]);
      if (card) {
        await q.query(`UPDATE payments SET status=$2, provider_ref=coalesce($3, provider_ref), receipt_number=$4 WHERE id=$1 AND status='authorised'`, [card.payId, status, providerRef, receipt]);
      } else {
        await q.query(`INSERT INTO payments (id,tenant_id,session_id,user_id,provider,provider_ref,amount_minor,currency,status,receipt_number,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [newId('pay'), cur.tenant_id, cur.id, cur.user_id, provider, providerRef, p.gross.amountMinor, p.gross.currency, status, receipt, deps.now().toISOString()]);
      }
      await q.query(`UPDATE connectors SET status='available', status_observed_at=$3 WHERE charger_id=$1 AND connector_no=$2 AND status='inuse'`, [cur.charger_id, cur.connector_no, deps.now().toISOString()]);
      await audit(q, actor, { tenantId: cur.tenant_id as string, action: `session.completed.payment_${status}`, category: 'money', targetType: 'session', targetId: cur.id as string, detail: { grossMinor: p.gross.amountMinor, tariff: t.id, receipt } });
      box.done = { currency: p.gross.currency, userId: cur.user_id as string, tenantId: cur.tenant_id as string, id: cur.id as string, kwh: (num(cur.meter_stop_wh) - num(cur.meter_start_wh)) / 1000, grossMinor: p.gross.amountMinor, receipt, status };
      return (await q.query<Row>('SELECT * FROM charging_sessions WHERE id=$1', [cur.id])).rows[0]!;
    });
    const done = box.done;
    if (done && done.status === 'authorised') deps.alerts.alert(`payments.outcome_unknown.${done.id}`, `Session ${done.id}: the card capture was not confirmed by the provider (outcome unknown). Reconcile with the provider; never retried automatically.`, { session: done.id });
    else if (done && done.status !== 'captured') deps.alerts.alert(`payments.session_unpaid.${done.id}`, `Session ${done.id} completed without a captured payment (${done.status}); review required`, { session: done.id });
    if (done) await notify(deps, { userId: done.userId, tenantId: done.tenantId, kind: 'session', title: done.status === 'captured' ? 'Charging complete' : 'Charging complete — payment needs attention',
      body: `${done.kwh.toFixed(1)} kWh · ${formatMoney(money(done.grossMinor, done.currency))}${done.receipt ? ' · receipt ' + done.receipt : ''}`, refType: 'session', refId: done.id });
    return result;
  }

  /** Pull simulated events (or, for real adapters, nothing — events arrive by webhook) and apply them.
   *  The session is re-read under a row lock, so concurrent polls, the engine tick and a stop request (on any
   *  instance) apply each event once and never overwrite newer progress with an older read. */
  async function advance(s: Row, actor: Actor): Promise<Row> {
    if (!ACTIVE_STATES.includes(s.state as SessionState)) return s;
    if (s.state === 'finishing') return finalise(s, actor); // e.g. a process ended between "finishing" and payment
    if (!deps.charging.pollEvents) return s;
    const ref = await deps.db.sys((q) => chargerRef(q, s.charger_id as string, num(s.connector_no)));
    const next = await deps.db.tx(sysFor(s.tenant_id as string), async (q) => {
      const cur = (await q.query<Row>('SELECT * FROM charging_sessions WHERE id=$1 FOR UPDATE', [s.id])).rows[0];
      if (!cur || !ACTIVE_STATES.includes(cur.state as SessionState) || cur.state === 'finishing') return cur ?? s;
      const ev = deps.charging.pollEvents!({ id: cur.id as string, startedAt: iso(cur.started_at), requestedAt: iso(cur.requested_at)!, meterStartWh: cur.meter_start_wh == null ? null : num(cur.meter_start_wh),
        lastMeterWh: cur.last_meter_wh == null ? null : num(cur.last_meter_wh), state: cur.state as string, stopRequestedAt: iso(cur.stop_requested_at) }, ref, deps.now());
      let n = await applyEvents(cur, ev, q);
      if (ev.some((e) => e.type === 'transaction_stopped')) {
        assertTransition(n.state as SessionState, 'finishing');
        await q.query(`UPDATE charging_sessions SET state='finishing' WHERE id=$1`, [cur.id]);
        n = { ...n, state: 'finishing' };
      }
      return n;
    });
    return next.state === 'finishing' ? finalise({ ...s, ...next }, actor) : { ...s, ...next };
  }

  /** A start reservation whose dispatch outcome was never recorded (the process ended mid-request). It is failed
   *  as "not confirmed" and NEVER re-sent: re-sending could start a charger twice. An operator reconciles any
   *  CSMS transaction that arrives for it (csms_transactions). */
  async function failUnconfirmedStarts(): Promise<number> {
    const cut = new Date(deps.now().getTime() - START_UNCONFIRMED_MS).toISOString();
    return deps.db.sys(async (q) => {
      const rows = (await q.query<Row>(`UPDATE charging_sessions SET state='failed', ended_at=$2, failure_reason='start not confirmed by the charger (outcome unknown; not retried)'
        WHERE state='requested' AND requested_at < $1 RETURNING id, tenant_id`, [cut, deps.now().toISOString()])).rows;
      for (const r of rows) await audit(q, systemActor('engine-tick'), { tenantId: r.tenant_id as string, action: 'session.start.unconfirmed', category: 'charger', targetType: 'session', targetId: r.id as string });
      return rows.length;
    });
  }

  /** Engine tick: progress every active session. */
  async function tick(): Promise<number> {
    await failUnconfirmedStarts();
    const active = (await deps.db.sys((q) => q.query<Row>(`SELECT * FROM charging_sessions WHERE state = ANY($1)`, [ACTIVE_STATES]))).rows;
    const actor = systemActor('engine-tick');
    for (const s of active) {
      try { await advance(s, actor); } catch (e) { console.error(JSON.stringify({ level: 'warn', msg: 'engine advance failed', session: s.id, err: (e as Error).message })); }
    }
    return active.length;
  }

  /** Load a session row joined with its payment (for DTOs). */
  async function loadWithPayment(q: Queryable, id: string): Promise<Row | undefined> {
    return (await q.query<Row>(`SELECT s.*, p.id AS payment_id, p.receipt_number, ${effectivePaymentStatusSql('p')} AS payment_status FROM charging_sessions s
      LEFT JOIN LATERAL (SELECT id, receipt_number, status, under_review_since FROM payments WHERE session_id=s.id ORDER BY created_at DESC LIMIT 1) p ON true WHERE s.id=$1`, [id])).rows[0];
  }

  return { applyEvents, finalise, advance, tick, failUnconfirmedStarts, loadWithPayment, sysFor };
}
export type ChargingService = ReturnType<typeof createChargingService>;
