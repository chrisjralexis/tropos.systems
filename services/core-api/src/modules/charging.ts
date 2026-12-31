// Charging, wallet and payment-history API for drivers and operators.
//
// Session start (POST /v1/sessions) — rules, in order:
//   idempotency key (at most one start per key) → site and charger must be live → restricted sites need membership →
//   one active session per driver → vehicle must be the caller's own or assigned to them, with a compatible inlet →
//   payment method checks (fleet account only for an assigned fleet vehicle; wallet floor per territory, same
//   currency). The connector's stored status is NOT pre-checked: the charger is the authority, and its refusal
//   is recorded as a failed session with the charger's reason.
// The state machine itself, pricing and capture live in services/charging.ts and run in the background engine,
// so a session progresses without anyone polling. Ambiguous charger or payment outcomes are never retried
// automatically: they are recorded as unknown and surfaced for reconciliation (recon-cases.ts, docs/21).
// Charger commands require `chargers.command` AND site scope; equipment control stays disabled outside the simulator.
import { effectivePaymentStatusSql } from '../services/payments';
import type { Hono, Context } from 'hono';
import { z } from 'zod';
import { isValidZone, localMonthOf, localPeriod, ChargerCommandRequest, isCompatible, idempotencyKey, RefundRequest, StartSessionRequest, freshness, STALE_AFTER_S, type SessionState, type CommandDto, formatMoney, money, type CurrencyCode, DEFAULT_TIMEZONE } from '@tropos/shared';
import type { Deps, Env } from './common';
import { actorOf, audit, body, cut, idempotent, iso, lockVehicle, newId, num, requireAuth, sessionWh } from './common';
import { ctxFor, hasPerm, siteAllowed, siteCondition, tenantsWith, wholeOrg } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { ACTIVE_STATES, DRIVER_BUSY_STATES, chargerRef, sessionDto, tariffOf, type ChargingService } from '../services/charging';
import { allocateReceipt, decideRefund, processOutbox } from '../services/payments';

type Row = Record<string, unknown>;

/** A wallet keeps the currency it was opened in; a new wallet takes the public tenant's configured currency
 *  (set per deployment from its home territory). Never a hard-coded currency. */
export async function walletCurrency(deps: Deps, userId: string): Promise<CurrencyCode> {
  const r = (await deps.db.sys((q) => q.query<Row>(`SELECT coalesce((SELECT currency FROM wallets WHERE user_id=$1), (SELECT currency FROM tenants WHERE id='ten_public')) AS c`, [userId]))).rows[0];
  if (!r?.c) throw new ApiError('unprocessable', 'wallet currency is not configured for this deployment');
  return r.c as CurrencyCode;
}

export function registerCharging(app: Hono<Env>, deps: Deps, svc: ChargingService) {
  const { sysFor } = svc;

  async function loadSession(c: Context<Env>, id: string): Promise<Row> {
    const p = requireAuth(c);
    // Row security answers for the organisation; whoever is limited to some sites sees the own sessions and those of these sites.
    const s = await deps.db.tx(ctxFor(p, 'sessions.read'), async (q) => {
      const args: unknown[] = [id, p.userId];
      const mine = (await q.query<Row>(`SELECT 1 FROM charging_sessions s JOIN sites st ON st.id=s.site_id WHERE s.id=$1 AND (s.user_id=$2 OR ${siteCondition(p, 'sessions.read', args, 's.site_id', 's.tenant_id', 's.driver_tenant_id', 'st.host_tenant_id')})`, args)).rows[0];
      return mine && svc.loadWithPayment(q, id);
    });
    if (!s) throw notFound('session');
    return s;
  }
  /** The session as the driver or operator sees it, with the context the app needs to present it truthfully
   *  (site, charger, connector, vehicle, tariff in force for this session, territory, payment). Callers have
   *  already passed the RLS-scoped loadSession() or created the session themselves. */
  async function respond(s: Row) {
    const { full, t, ctx } = await deps.db.sys(async (q) => {
      const full = (await svc.loadWithPayment(q, s.id as string))!;
      const t = (await q.query<Row>('SELECT * FROM tariff_versions WHERE id=$1', [full.tariff_version_id])).rows[0];
      const ctx = (await q.query<Row>(`SELECT st.name AS site_name, st.territory, te.timezone, ch.ocpp_id, k.standard, k.power_kw, v.model, v.plate
        FROM charging_sessions s JOIN sites st ON st.id=s.site_id LEFT JOIN territories te ON te.code=st.territory JOIN chargers ch ON ch.id=s.charger_id
        LEFT JOIN connectors k ON k.charger_id=s.charger_id AND k.connector_no=s.connector_no LEFT JOIN vehicles v ON v.id=s.vehicle_id WHERE s.id=$1`, [s.id])).rows[0];
      return { full, t, ctx };
    });
    const tariff = t ? tariffOf(t) : null;
    return {
      ...sessionDto(full, tariff, deps.now()),
      siteName: (ctx?.site_name as string) ?? null,
      chargerOcppId: (ctx?.ocpp_id as string) ?? null,
      connectorStandard: (ctx?.standard as string) ?? null,
      connectorPowerKw: ctx?.power_kw != null ? num(ctx.power_kw) : null,
      vehicleLabel: ctx?.model ? `${ctx.model}${ctx.plate ? ' · ' + ctx.plate : ''}` : null,
      territory: (ctx?.territory as string) ?? null,
      timeZone: (ctx?.timezone as string) ?? null,
      tariff: tariff ? { id: tariff.id, currency: tariff.currency, energyPriceMinorPerKwh: tariff.energyPriceMinorPerKwh, idleFeeMinorPerMin: tariff.idleFeeMinorPerMin, idleGraceMin: tariff.idleGraceMin, sessionFeeMinor: tariff.sessionFeeMinor, taxRate: tariff.taxRate } : null,
      paymentMethod: (full.payment_method as string) ?? null,
      stopRequestedAt: iso(full.stop_requested_at),
    };
  }

  // ── Sessions ───────────────────────────────────────────────────────────
  app.post('/v1/sessions', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'sessions.start')) throw new ApiError('forbidden', 'not permitted to start sessions');
    const req = await body(c, StartSessionRequest);
    const out = await idempotent(deps, p, 'POST /v1/sessions', req.idempotencyKey, req, async () => {
      const ctx = ctxFor(p);
      const site = (await deps.db.tx(ctx, (q) => q.query<Row>('SELECT * FROM sites WHERE id=$1', [req.siteId]))).rows[0];
      if (!site) throw notFound('site');
      if (site.lifecycle !== 'live') throw new ApiError('unprocessable', 'site is not live yet');
      if (site.access === 'restricted' && !p.memberships.some((m) => m.tenantId === site.tenant_id)) throw new ApiError('forbidden', 'restricted site');
      // Resolve the physical connector: an explicit charger (QR scan) or the site-wide position.
      const conns = (await deps.db.tx(ctx, (q) => q.query<Row>(`SELECT c.id, c.lifecycle, k.connector_no, k.status FROM chargers c JOIN connectors k ON k.charger_id=c.id WHERE c.site_id=$1 ORDER BY c.id, k.connector_no`, [req.siteId]))).rows;
      const target = req.chargerId ? conns.find((k) => k.id === req.chargerId && num(k.connector_no) === req.connectorNo) : conns[req.connectorNo - 1];
      if (!target) throw notFound('connector');
      if (target.lifecycle !== 'live') throw new ApiError('unprocessable', 'this charger is not commissioned yet');
      // One active session per driver: a repeated tap, a retry with a new key or a second device must not start
      // a second session. The existing one is returned in the details so the app can reopen it.
      const mine = (await deps.db.tx(ctx, (q) => q.query<Row>(`SELECT id FROM charging_sessions WHERE user_id=$1 AND state = ANY($2) ORDER BY requested_at DESC LIMIT 1`, [p.userId, DRIVER_BUSY_STATES]))).rows[0];
      if (mine) throw new ApiError('conflict', 'you already have a charging session in progress', { reason: 'active_session', sessionId: mine.id });
      // Connector status is NOT pre-checked here: the charger is the authority (a stored status can be stale),
      // and its refusal is recorded as a failed session with the charger's reason.
      const charger = { id: target.id };
      const chargerConnector = num(target.connector_no);
      const ref = await deps.db.sys((q) => chargerRef(q, charger.id as string, chargerConnector));
      let vehicleTenant: string | null = null;
      if (req.vehicleId) {
        // The caller's own vehicle or one assigned to them. RLS alone is not enough: every member of the public
        // driver tenant can see that tenant's rows, so ownership is checked explicitly (Phase 5.4 finding).
        const v = (await deps.db.tx(ctx, (q) => q.query<Row>(`SELECT * FROM vehicles v WHERE v.id=$1 AND (v.owner_user_id=$2 OR EXISTS (SELECT 1 FROM vehicle_assignments a
          WHERE a.vehicle_id=v.id AND a.user_id=$2 AND (a.valid_to IS NULL OR a.valid_to > now())))`, [req.vehicleId, p.userId]))).rows[0];
        if (!v) throw notFound('vehicle');
        if (v.archived_at) throw new ApiError('unprocessable', 'this vehicle was removed from your garage');
        if (!isCompatible(v.inlet as string, ref.standard)) throw new ApiError('unprocessable', `${v.model} (${v.inlet}) cannot use a ${ref.standard} connector`);
        vehicleTenant = v.tenant_id as string;
      }
      if (req.paymentMethod === 'fleet_account' && !(vehicleTenant && p.memberships.some((m) => m.tenantId === vehicleTenant && m.role === 'fleet_driver')))
        throw new ApiError('forbidden', 'fleet account requires an assigned fleet vehicle');
      if (req.paymentMethod === 'wallet') {
        // Wallet floor and currency come from the site's territory configuration (docs/47); never mixed across currencies.
        const terr = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>('SELECT currency, min_wallet_minor FROM territories WHERE code=$1', [site.territory]))).rows[0];
        if (!terr || terr.min_wallet_minor == null) throw new ApiError('unprocessable', 'wallet payment is not offered in this territory', { reason: 'wallet_not_offered' });
        const w = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>('SELECT balance_minor, currency FROM wallets WHERE user_id=$1', [p.userId]))).rows[0];
        if (w && w.currency !== terr.currency) throw new ApiError('unprocessable', `payment_declined: wallet is held in ${w.currency}, this site charges in ${terr.currency}`, { reason: 'currency_mismatch' });
        const floor = num(terr.min_wallet_minor);
        if (!w || num(w.balance_minor) < floor) throw new ApiError('unprocessable', `payment_declined: wallet balance below ${formatMoney(money(floor, terr.currency as CurrencyCode))}`, { reason: 'insufficient_balance', minimumMinor: floor });
      }
      const now = deps.now().toISOString();
      const tariff = (await deps.db.sys((q) => q.query<Row>(`SELECT id FROM tariff_versions WHERE site_id=$1 AND effective_from <= $2 AND (effective_to IS NULL OR effective_to > $2) ORDER BY effective_from DESC LIMIT 1`, [req.siteId, now]))).rows[0];
      if (!tariff) throw new ApiError('unprocessable', 'no active tariff for site');
      if (req.expectedTariffVersionId && req.expectedTariffVersionId !== tariff.id)
        throw new ApiError('conflict', 'the price at this station has changed; review it before charging', { reason: 'tariff_changed', tariffVersionId: tariff.id });

      const id = newId('ses'); // before dispatch: a CSMS adapter derives the session's OCPP id token from it
      const row = [id, site.tenant_id, vehicleTenant ?? 'ten_public', p.userId, req.vehicleId ?? null, req.siteId, ref.chargerId, chargerConnector, tariff.id, req.paymentMethod, now, deps.charging.simulated];
      // 1. Reserve: the session row exists BEFORE anything is sent to a charger. The unique indexes (one active
      //    session per driver, one per connector) make this the single point of truth across API instances.
      try {
        await deps.db.tx(ctxFor(p), async (q) => {
          if (req.vehicleId) {
            // SAFE-01: under the vehicle lock, the vehicle must still be in the garage (an archive may have committed
            // since the check above); the archive path takes the same lock before looking for active sessions.
            await lockVehicle(q, req.vehicleId);
            const still = (await q.query<Row>('SELECT archived_at FROM vehicles WHERE id=$1', [req.vehicleId])).rows[0];
            if (!still || still.archived_at) throw new ApiError('unprocessable', 'this vehicle was removed from your garage');
          }
          await q.query(
            `INSERT INTO charging_sessions (id,tenant_id,driver_tenant_id,user_id,vehicle_id,site_id,charger_id,connector_no,state,tariff_version_id,payment_method,requested_at,simulated)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'requested',$9,$10,$11,$12)`, row);
        });
      } catch (e) {
        const msg = (e as Error).message;
        if (/sessions_active_user_uq/.test(msg)) {
          const mine2 = (await deps.db.tx(ctx, (q) => q.query<Row>(`SELECT id FROM charging_sessions WHERE user_id=$1 AND state = ANY($2) LIMIT 1`, [p.userId, DRIVER_BUSY_STATES]))).rows[0];
          throw new ApiError('conflict', 'you already have a charging session in progress', { reason: 'active_session', sessionId: mine2?.id ?? null });
        }
        if (/sessions_active_connector_uq/.test(msg)) {
          // Another session holds this connector. Nothing is sent to the charger; the attempt is recorded as failed.
          await deps.db.tx(ctxFor(p), (q) => q.query(
            `INSERT INTO charging_sessions (id,tenant_id,driver_tenant_id,user_id,vehicle_id,site_id,charger_id,connector_no,state,tariff_version_id,payment_method,requested_at,simulated,failure_reason,ended_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'failed',$9,$10,$11,$12,'Connector occupied: another session is in progress on this connector',$11)`, row));
          return { status: 201, body: await respond({ id }) };
        }
        throw e;
      }
      // 2. Dispatch. The outcome is recorded with a conditional update; if this process dies before it, the engine
      //    fails the reservation after START_UNCONFIRMED_MS ("start not confirmed") — it never re-sends the start.
      let result: Awaited<ReturnType<typeof deps.charging.remoteStart>>;
      try { result = await deps.charging.remoteStart(ref, id); }
      catch (e) { result = { state: 'rejected', detail: `start not confirmed: ${(e as Error).message}`.slice(0, 300) } as typeof result; }
      const state: SessionState = result.state === 'accepted' ? 'authorising' : 'failed';
      await deps.db.tx(sysFor(site.tenant_id as string), async (q) => {
        await q.query(`UPDATE charging_sessions SET state=$2, failure_reason=$3, ended_at=CASE WHEN $2='failed' THEN $4::timestamptz ELSE ended_at END WHERE id=$1 AND state='requested'`,
          [id, state, state === 'failed' ? result.detail : null, now]);
        if (state === 'authorising') await q.query(`UPDATE connectors SET status='inuse', status_observed_at=$3 WHERE charger_id=$1 AND connector_no=$2`, [ref.chargerId, chargerConnector, now]);
        await audit(q, c, { tenantId: site.tenant_id as string, action: `session.start.${result.state}`, category: 'charger', targetType: 'session', targetId: id, detail: { charger: ref.ocppId, connector: chargerConnector } });
      });
      return { status: 201, body: await respond({ id }) };
    });
    return c.json(out.body, out.status as 201);
  });

  const SessionList = z.object({
    scope: z.enum(['mine', 'tenant']).default('mine'),
    state: z.enum(['active', 'completed', 'failed', 'all']).default('all'),
    siteId: z.string().max(64).optional(),
    vehicleId: z.string().max(64).optional(),
    limit: z.coerce.number().int().min(1).max(500).default(50),
    /** Cursor: the `nextBefore` of the previous page (sessions requested strictly before it, newest first). */
    before: z.string().datetime().optional(),
  });
  app.get('/v1/sessions', async (c) => {
    const p = requireAuth(c);
    const q0 = SessionList.safeParse(c.req.query());
    if (!q0.success) throw new ApiError('bad_request', 'invalid query');
    const { scope, state, siteId, vehicleId, limit, before } = q0.data;
    if (scope === 'tenant' && !hasPerm(p, 'sessions.read')) throw new ApiError('forbidden', 'sessions.read required');
    const where: string[] = [];
    const args: unknown[] = [];
    if (scope === 'mine') { args.push(p.userId); where.push(`s.user_id = $${args.length}`); }
    // The organisation's sessions: as operator, payer or site owner. Row security also lets people see their own private ones (B47).
    else where.push('(tropos_visible(s.tenant_id) OR tropos_visible(s.driver_tenant_id) OR tropos_visible(st.host_tenant_id))', siteCondition(p, 'sessions.read', args, 's.site_id', 's.tenant_id', 's.driver_tenant_id', 'st.host_tenant_id'));
    if (state === 'active') { args.push(ACTIVE_STATES); where.push(`s.state = ANY($${args.length})`); }
    if (state === 'completed' || state === 'failed') { args.push(state); where.push(`s.state = $${args.length}`); }
    if (siteId) { args.push(siteId); where.push(`s.site_id = $${args.length}`); }
    if (vehicleId) { args.push(vehicleId); where.push(`s.vehicle_id = $${args.length}`); }
    if (before) { args.push(before); where.push(`s.requested_at < $${args.length}`); }
    args.push(limit + 1); // one extra row tells whether another page exists
    const rows = (await deps.db.tx(ctxFor(p, scope === 'tenant' ? 'sessions.read' : undefined), (q) => q.query<Row>(
      `SELECT s.*, st.name AS site_name, c.ocpp_id, v.plate, pay.id AS payment_id, ${effectivePaymentStatusSql('pay')} AS payment_status, pay.receipt_number, pay.provider
       FROM charging_sessions s JOIN sites st ON st.id=s.site_id JOIN chargers c ON c.id=s.charger_id LEFT JOIN vehicles v ON v.id=s.vehicle_id
       LEFT JOIN LATERAL (SELECT id, status, receipt_number, provider, under_review_since FROM payments WHERE session_id=s.id ORDER BY created_at DESC LIMIT 1) pay ON true
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY s.requested_at DESC LIMIT $${args.length}`, args))).rows;
    const more = rows.length > limit;
    const page = more ? rows.slice(0, limit) : rows;
    return c.json({ nextBefore: more ? iso(page[page.length - 1]!.requested_at) : null, data: page.map((s) => ({
      id: s.id, siteId: s.site_id, siteName: s.site_name, chargerOcppId: s.ocpp_id, connectorNo: num(s.connector_no), state: s.state, vehicleId: s.vehicle_id,
      vehiclePlate: scope === 'tenant' && !p.permissions.has('vehicles.read') ? null : s.plate ?? null,
      requestedAt: iso(s.requested_at), startedAt: iso(s.started_at), endedAt: iso(s.ended_at),
      energyKwh: ((wh) => (wh == null ? null : wh / 1000))(sessionWh(s.meter_start_wh, s.meter_stop_wh ?? s.last_meter_wh)),
      gross: s.gross_minor != null ? { amountMinor: num(s.gross_minor), currency: s.currency } : null,
      net: s.net_minor != null ? { amountMinor: num(s.net_minor), currency: s.currency } : null,
      tax: s.tax_minor != null ? { amountMinor: num(s.tax_minor), currency: s.currency } : null,
      paymentMethod: s.payment_method, paymentId: s.payment_id ?? null, paymentStatus: s.payment_status ?? null, receiptNumber: s.receipt_number ?? null,
      tariffVersionId: s.tariff_version_id, failureReason: s.failure_reason ?? null, simulated: s.simulated })) });
  });

  // The driver's own charging spend for a local reporting period, from the authoritative session and payment
  // records (not from a page of history). Amounts are grouped by currency and never combined across currencies.
  // Personal spend (wallet, card) is separated from charging billed to a fleet account.
  const SpendingQuery = z.object({
    period: z.string().regex(/^\d{4}(-\d{2}){0,2}$/).optional(),
    timeZone: z.string().max(64).default(DEFAULT_TIMEZONE),
  });
  app.get('/v1/me/spending', async (c) => {
    const p = requireAuth(c);
    const q0 = SpendingQuery.safeParse(c.req.query());
    if (!q0.success) throw new ApiError('bad_request', 'invalid query');
    const tz = q0.data.timeZone;
    const period = isValidZone(tz) ? localPeriod(q0.data.period ?? localMonthOf(deps.now(), tz), tz) : null;
    if (!period) throw new ApiError('bad_request', 'period must be YYYY, YYYY-MM or YYYY-MM-DD and timeZone a valid IANA zone');
    const rows = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>(
      `SELECT s.currency, (s.payment_method = 'fleet_account') AS fleet, s.vehicle_id, coalesce(pay.status, 'none') AS status,
              count(*)::int AS sessions, sum(s.meter_stop_wh - s.meter_start_wh)::bigint AS wh, count(s.meter_stop_wh - s.meter_start_wh)::int AS metered,
              coalesce(sum(s.gross_minor), 0)::bigint AS gross, count(s.gross_minor)::int AS priced, coalesce(sum(pay.refunded), 0)::bigint AS refunded
       FROM charging_sessions s
       LEFT JOIN LATERAL (SELECT p.status, coalesce((SELECT sum(r.amount_minor) FROM refunds r WHERE r.payment_id=p.id AND r.state='processed'), 0) AS refunded
                          FROM payments p WHERE p.session_id=s.id ORDER BY p.created_at DESC LIMIT 1) pay ON true
       WHERE s.user_id=$1 AND s.state='completed' AND s.ended_at >= $2 AND s.ended_at < $3
       GROUP BY 1, 2, 3, 4`, [p.userId, period.from, period.to]))).rows;
    // What is missing is counted and never added as zero: a session without both readings of the meter has no energy, one without a price is not unpaid.
    type Bucket = { sessions: number; energyKwh: number; sessionsMissingEnergy: number; unpricedSessions: number; grossMinor: number; capturedMinor: number; refundedMinor: number; unpaidMinor: number; unpaidSessions: number };
    const empty = (): Bucket => ({ sessions: 0, energyKwh: 0, sessionsMissingEnergy: 0, unpricedSessions: 0, grossMinor: 0, capturedMinor: 0, refundedMinor: 0, unpaidMinor: 0, unpaidSessions: 0 });
    const byCur = new Map<string, { personal: Bucket; fleet: Bucket }>();
    const byVehicle = new Map<string, { vehicleId: string | null; currency: string; paidBy: 'personal' | 'fleet'; sessions: number; energyKwh: number; sessionsMissingEnergy: number; unpricedSessions: number; grossMinor: number }>();
    for (const r of rows) {
      const cur = (r.currency as string) ?? 'unknown';
      const g = byCur.get(cur) ?? { personal: empty(), fleet: empty() };
      const b = r.fleet ? g.fleet : g.personal;
      const gross = num(r.gross), n = num(r.sessions), kwh = num(r.wh) / 1000, silent = n - num(r.metered), unpriced = n - num(r.priced);
      b.sessions += n; b.energyKwh += kwh; b.sessionsMissingEnergy += silent; b.unpricedSessions += unpriced; b.grossMinor += gross; b.refundedMinor += num(r.refunded);
      if (['captured', 'partially_refunded', 'refunded'].includes(r.status as string)) b.capturedMinor += gross;
      else { b.unpaidMinor += gross; b.unpaidSessions += n - unpriced; }
      byCur.set(cur, g);
      const vk = `${r.vehicle_id ?? '-'}|${cur}|${r.fleet ? 'f' : 'p'}`;
      const v = byVehicle.get(vk) ?? { vehicleId: (r.vehicle_id as string) ?? null, currency: cur, paidBy: r.fleet ? 'fleet' as const : 'personal' as const, sessions: 0, energyKwh: 0, sessionsMissingEnergy: 0, unpricedSessions: 0, grossMinor: 0 };
      v.sessions += n; v.energyKwh += kwh; v.sessionsMissingEnergy += silent; v.unpricedSessions += unpriced; v.grossMinor += gross;
      byVehicle.set(vk, v);
    }
    /** null: there were sessions, and not one of them has both readings. */
    const energyOf = (x: { sessions: number; energyKwh: number; sessionsMissingEnergy: number }) => (x.sessions > 0 && x.sessionsMissingEnergy === x.sessions ? null : Math.round(x.energyKwh * 1000) / 1000);
    return c.json({
      period,
      currencies: [...byCur.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, g]) => ({
        currency,
        personal: { ...g.personal, energyKwh: energyOf(g.personal), netMinor: g.personal.capturedMinor - g.personal.refundedMinor },
        fleet: { ...g.fleet, energyKwh: energyOf(g.fleet) },
      })),
      vehicles: [...byVehicle.values()].map((v) => ({ ...v, energyKwh: energyOf(v) })),
      basis: 'Completed sessions that ended in the period (local time). Personal = wallet or card; fleet = billed to a fleet account. Currencies are never combined. A session without both meter readings (sessionsMissingEnergy) or without a price (unpricedSessions) is counted and adds nothing.',
    });
  });

  // C.9.3.8 (Driver analytics): a deterministic summary of the caller's OWN completed charging sessions — only what the
  // charger metered and the session record holds. No vehicle telematics: no battery health, efficiency or state of
  // charge. Spend is per currency (never combined) and is the session price, before refunds (see /v1/me/spending).
  const SummaryQuery = z.object({ months: z.coerce.number().int().min(1).max(24).default(12), timeZone: z.string().max(64).default(DEFAULT_TIMEZONE) });
  app.get('/v1/me/charging/summary', async (c) => {
    const p = requireAuth(c);
    const q0 = SummaryQuery.safeParse(c.req.query());
    if (!q0.success) throw new ApiError('bad_request', 'months must be 1–24 and timeZone a valid IANA zone');
    const { months, timeZone: tz } = q0.data;
    if (!isValidZone(tz)) throw new ApiError('bad_request', 'timeZone must be a valid IANA zone');
    const now = deps.now();
    // Calendar months counted back from the current LOCAL month (never by day arithmetic, which can skip a month).
    const [cy, cm] = localMonthOf(now, tz).split('-').map(Number) as [number, number];
    const monthsList = Array.from({ length: months }, (_, i) => { const k = cy * 12 + (cm - 1) - (months - 1 - i); return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`; });
    const from = localPeriod(monthsList[0]!, tz)!.from;
    // C.9.4.6: missing meter readings and missing prices stay NULL (never coerced to 0). A session without both meter
    // readings counts as a session but contributes no energy and is excluded from the per-session average; a session
    // without a price or currency is counted as unpriced, never as zero spend. Processed refunds are reported
    // separately, in the payment's own currency. Simulated sessions are counted so the app can label them.
    const rows = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>(
      `SELECT s.started_at, s.ended_at, s.currency, s.simulated,
              CASE WHEN s.meter_stop_wh IS NOT NULL AND s.meter_start_wh IS NOT NULL THEN (s.meter_stop_wh - s.meter_start_wh)::bigint END AS wh,
              s.gross_minor::bigint AS gross,
              (SELECT json_agg(json_build_object('currency', py.currency, 'minor', rf.amount_minor))
                 FROM payments py JOIN refunds rf ON rf.payment_id = py.id
                WHERE py.session_id = s.id AND rf.state = 'processed') AS refunds
       FROM charging_sessions s WHERE s.user_id=$1 AND s.state='completed' AND s.ended_at >= $2 AND s.ended_at <= $3 ORDER BY s.ended_at`,
      [p.userId, from, now.toISOString()]))).rows;
    const currentMonth = monthsList[monthsList.length - 1]!;
    const monthly = new Map(monthsList.map((m) => [m, { month: m, sessions: 0, wh: 0, measured: 0, spend: new Map<string, number>() }]));
    const spend = new Map<string, { sessions: number; pricedSessions: number; grossMinor: number; refundedMinor: number }>();
    const refundsOther = new Map<string, number>();
    let sessions = 0, wh = 0, measured = 0, minutes = 0, timed = 0, simulated = 0, unpriced = 0;
    for (const r of rows) {
      const end = new Date(r.ended_at as string), start = r.started_at ? new Date(r.started_at as string) : null;
      const hasWh = r.wh !== null && r.wh !== undefined;
      const e = hasWh ? num(r.wh) : 0;
      const cur = (r.currency as string | null) ?? null;
      const hasPrice = cur !== null && r.gross !== null && r.gross !== undefined;
      sessions++;
      if (r.simulated) simulated++;
      if (hasWh) { wh += e; measured++; }
      if (start && end > start) { minutes += (end.getTime() - start.getTime()) / 60_000; timed++; }
      if (hasPrice) {
        const s = spend.get(cur!) ?? { sessions: 0, pricedSessions: 0, grossMinor: 0, refundedMinor: 0 };
        s.sessions++; s.pricedSessions++; s.grossMinor += num(r.gross); spend.set(cur!, s);
      } else unpriced++;
      for (const rf of ((r.refunds as { currency: string; minor: number | string }[] | null) ?? [])) {
        const s = spend.get(rf.currency);
        if (s) s.refundedMinor += num(rf.minor); else refundsOther.set(rf.currency, (refundsOther.get(rf.currency) ?? 0) + num(rf.minor));
      }
      const m = monthly.get(localMonthOf(end, tz));
      if (m) {
        m.sessions++;
        if (hasWh) { m.wh += e; m.measured++; }
        if (hasPrice) m.spend.set(cur!, (m.spend.get(cur!) ?? 0) + num(r.gross));
      }
    }
    for (const [currency, minor] of refundsOther) spend.set(currency, { sessions: 0, pricedSessions: 0, grossMinor: 0, refundedMinor: minor });
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    return c.json({
      period: { from, to: now.toISOString(), months, timeZone: tz, currentMonthPartial: true },
      sessions,
      sessionsWithEnergy: measured,
      sessionsMissingEnergy: sessions - measured,
      unpricedSessions: unpriced,
      simulatedSessions: simulated,
      provenance: sessions === 0 ? null : simulated === 0 ? 'measured' : simulated === sessions ? 'simulated' : 'mixed',
      energyKwh: measured ? r3(wh / 1000) : null,
      averageKwhPerSession: measured ? r3(wh / 1000 / measured) : null,
      averageDurationMinutes: timed ? Math.round(minutes / timed) : null,
      sessionsPerMonth: r3(sessions / monthsList.length),
      spendByCurrency: [...spend.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, v]) => ({ currency, ...v })),
      monthly: [...monthly.values()].map((m) => ({
        month: m.month, partial: m.month === currentMonth, sessions: m.sessions,
        energyKwh: m.measured ? r3(m.wh / 1000) : m.sessions ? null : 0,
        sessionsMissingEnergy: m.sessions - m.measured,
        spendByCurrency: [...m.spend.entries()].map(([currency, grossMinor]) => ({ currency, grossMinor })),
      })),
      basis: 'Your completed charging sessions: energy from the charger\'s meter readings and the session price. Not from your car: no battery, efficiency or state-of-charge figures. Sessions without both meter readings are counted but add no energy; sessions without a price are counted as unpriced, not as zero. Spend is the session price before refunds; processed refunds are shown separately. Currencies are never combined. The current month is still in progress.',
    });
  });
  app.get('/v1/sessions/:id', async (c) => {
    const s = await svc.advance(await loadSession(c, c.req.param('id')), actorOf(c));
    return c.json(await respond(s));
  });

  app.post('/v1/sessions/:id/stop', async (c) => {
    const p = requireAuth(c);
    let s = await svc.advance(await loadSession(c, c.req.param('id')), actorOf(c));
    const own = s.user_id === p.userId;
    if (!own && !siteAllowed(p, 'chargers.command', s.tenant_id as string, s.site_id as string)) throw new ApiError('forbidden', 'only the driver or operator can stop this session');
    // Idempotent: a repeated stop (double tap, retry after a timeout) returns the session as it now is. Only
    // the first request reaches the charger. Terminal sessions are returned unchanged; the state tells the app.
    if (s.state === 'finishing' || s.state === 'completed' || s.state === 'failed' || (s.stop_requested_at && s.state !== 'authorising' && s.state !== 'handshake')) return c.json(await respond(s));
    if (!['charging', 'suspended', 'handshake', 'authorising'].includes(s.state as string)) throw new ApiError('conflict', `session is ${s.state}`);
    // Claim the stop with a conditional update: exactly one request (on any instance) sends it to the charger.
    const at = deps.now().toISOString();
    const pre = s.state === 'authorising' || s.state === 'handshake';
    const claim = (await deps.db.tx(sysFor(s.tenant_id as string), (q) => q.query<Row>(
      `UPDATE charging_sessions SET stop_requested_at=$2 WHERE id=$1 AND stop_requested_at IS NULL AND state = ANY($3) RETURNING id`,
      [s.id, at, pre ? ['authorising', 'handshake'] : ['charging', 'suspended']]))).rows[0];
    if (!claim) return c.json(await respond(s)); // another request already sent the stop: report the session as it is
    const ref = await deps.db.sys((q) => chargerRef(q, s.charger_id as string, num(s.connector_no)));
    let r: Awaited<ReturnType<typeof deps.charging.remoteStop>>;
    try { r = await deps.charging.remoteStop(ref, s.id as string); }
    catch (e) { r = { state: 'timeout', detail: `stop not confirmed: ${(e as Error).message}`.slice(0, 300) } as typeof r; }
    if (r.state !== 'accepted') {
      // Not accepted: release the claim so the driver (or operator) can try again. Never retried automatically.
      await deps.db.tx(sysFor(s.tenant_id as string), async (q) => {
        await q.query('UPDATE charging_sessions SET stop_requested_at=NULL WHERE id=$1 AND stop_requested_at=$2', [s.id, at]);
        await audit(q, c, { tenantId: s.tenant_id as string, action: `session.stop.${r.state}`, category: 'charger', targetType: 'session', targetId: s.id as string });
      });
      throw new ApiError('upstream_unavailable', r.detail);
    }
    if (pre) {
      await deps.db.tx(sysFor(s.tenant_id as string), async (q) => {
        await q.query(`UPDATE charging_sessions SET state='failed', failure_reason='cancelled by driver', ended_at=$2 WHERE id=$1 AND state IN ('authorising','handshake')`, [s.id, at]);
        await q.query(`UPDATE connectors SET status='available' WHERE charger_id=$1 AND connector_no=$2 AND status='inuse'`, [s.charger_id, s.connector_no]);
        await audit(q, c, { tenantId: s.tenant_id as string, action: 'session.cancelled', category: 'charger', targetType: 'session', targetId: s.id as string });
      });
      return c.json(await respond(s));
    }
    s = await svc.advance({ ...s, stop_requested_at: at }, actorOf(c));
    return c.json(await respond(s));
  });

  // ── Chargers & commands (operator) ───────────────────────────────────
  app.get('/v1/chargers', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'chargers.read')) throw new ApiError('forbidden', 'chargers.read required');
    const t = tenantsWith(p, 'chargers.read');
    const rows = (await deps.db.tx(ctxFor(p, 'chargers.read'), (q) => q.query<Row>(
      `SELECT c.*, s.name AS site_name, s.parish, s.network,
        (SELECT json_agg(json_build_object('connectorNo',k.connector_no,'standard',k.standard,'powerKw',k.power_kw,'mode',k.mode,'status',k.status,'note',k.note,'statusObservedAt',k.status_observed_at) ORDER BY k.connector_no) FROM connectors k WHERE k.charger_id=c.id) AS connectors,
        coalesce(u.active, 0) AS active_sessions, u.wh AS wh_30d, u.secs AS secs_30d, coalesce(u.done, 0) AS done_30d, coalesce(u.metered, 0) AS metered_30d, coalesce(u.timed, 0) AS timed_30d
       FROM chargers c JOIN sites s ON s.id=c.site_id
       -- The sessions are read once and added up per charger; before, all of them were read three times for every charger (C.10.7).
       LEFT JOIN (SELECT cs.charger_id, count(*) FILTER (WHERE cs.state = ANY($3)) AS active,
           sum(cs.meter_stop_wh - cs.meter_start_wh) FILTER (WHERE cs.state='completed' AND cs.ended_at > $4) AS wh,
           sum(extract(epoch FROM cs.ended_at - cs.started_at)) FILTER (WHERE cs.state='completed' AND cs.ended_at > $4) AS secs,
           count(*) FILTER (WHERE cs.state='completed' AND cs.ended_at > $4) AS done, count(cs.meter_stop_wh - cs.meter_start_wh) FILTER (WHERE cs.state='completed' AND cs.ended_at > $4) AS metered,
           count(cs.started_at) FILTER (WHERE cs.state='completed' AND cs.ended_at > $4) AS timed
         FROM charging_sessions cs WHERE cs.state = ANY($3) OR (cs.state='completed' AND cs.ended_at > $4) GROUP BY cs.charger_id) u ON u.charger_id=c.id
       WHERE c.tenant_id = ANY($1) OR $2 ORDER BY c.id`,
      [t === '*' ? [] : t, t === '*', ACTIVE_STATES, new Date(deps.now().getTime() - 30 * 86_400_000).toISOString()]))).rows
      .filter((r) => siteAllowed(p, 'chargers.read', r.tenant_id as string, r.site_id as string));
    const now = deps.now();
    return c.json({ data: rows.map((r) => {
      const fr = r.lifecycle !== 'live' ? 'unavailable' : freshness(iso(r.last_seen_at), STALE_AFTER_S.chargerStatus, now);
      const conns = ((r.connectors as Row[]) ?? []).map((k) => ({ ...k, powerKw: num(k.powerKw),
        // A stale heartbeat means status is unknown — never "available".
        status: fr !== 'live' && (k.status === 'available' || k.status === 'inuse') ? 'unknown' : k.status }));
      return { id: r.id, ocppId: r.ocpp_id, siteId: r.site_id, siteName: r.site_name, parish: r.parish, network: r.network, protocol: r.protocol, adapter: r.adapter,
        vendor: r.vendor, model: r.model, lifecycle: r.lifecycle, commissionedAt: iso(r.commissioned_at),
        lastSeenAt: iso(r.last_seen_at), freshness: fr, connectors: conns, activeSessions: num(r.active_sessions),
        // null: it had sessions, and none of them has the readings (or the times) that the figure needs. Without any session it is a true zero.
        energyKwh30d: num(r.done_30d) && !num(r.metered_30d) ? null : num(r.wh_30d) / 1000, sessionsMissingEnergy30d: num(r.done_30d) - num(r.metered_30d),
        utilisation30d: conns.length && !(num(r.done_30d) && !num(r.timed_30d)) ? Math.round((num(r.secs_30d) / (conns.length * 30 * 86400)) * 1000) / 1000 : null };
    }) });
  });

  app.post('/v1/chargers/:id/commands', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, ChargerCommandRequest);
    const ch = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, site_id FROM chargers WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!ch || !hasPerm(p, 'chargers.command', ch.tenant_id as string) || !siteAllowed(p, 'chargers.command', ch.tenant_id as string, ch.site_id as string)) throw notFound('charger');
    const out = await idempotent(deps, p, `POST /v1/chargers/${ch.id}/commands`, req.idempotencyKey, req, async () => {
      const id = newId('cmd');
      const ctx = { tenantIds: [ch.tenant_id as string], userId: p.userId };
      // The connector first: a command that was refused must not stay behind as one "the station did not answer".
      const ref = await deps.db.sys((q) => chargerRef(q, ch.id as string, req.connectorNo ?? 1));
      await deps.db.tx(ctx, (q) => q.query(`INSERT INTO charger_commands (id,tenant_id,charger_id,connector_no,command,state,requested_by,reason) VALUES ($1,$2,$3,$4,$5,'submitted',$6,$7)`,
        [id, ch.tenant_id, ch.id, req.connectorNo ?? null, req.command, p.userId, req.reason ?? null]));
      let r: Awaited<ReturnType<typeof deps.charging.command>>;
      try {
        r = await deps.charging.command(ref, req.command, { commandId: id });
      } catch (err) {
        // The command may have reached the charger: record "timeout" (outcome unknown) and complete the request, so a
        // retry with the same key replays this answer instead of acting twice on hardware (Phase 6 WS3).
        r = { state: 'timeout', detail: `dispatch did not confirm (${(err as Error).message}); outcome unknown — not retried automatically`, awaitingStation: false } as typeof r;
      }
      // A CSMS adapter only confirms dispatch; the station's answer arrives on the callback and settles the command.
      let final: CommandDto['state'] = r.awaitingStation ? 'submitted' : r.state;
      await deps.db.tx(ctx, async (q) => {
        await q.query(`UPDATE charger_commands SET state=$2, detail=$3, updated_at=now() WHERE id=$1`, [id, final, r.detail]);
        if (r.state === 'accepted' && deps.charging.simulated) {
          // Simulated effect, then confirmation. A real adapter completes on StatusNotification.
          if (req.command === 'hard_reset') await q.query(`UPDATE connectors SET status='available', note=NULL, status_observed_at=now() WHERE charger_id=$1 AND status='faulted'`, [ch.id]);
          if (req.command === 'unlock_connector') await q.query(`UPDATE connectors SET note=NULL WHERE charger_id=$1 AND connector_no=$2`, [ch.id, req.connectorNo ?? 1]);
          if (req.command === 'change_availability') await q.query(`UPDATE connectors SET status = CASE WHEN status='offline' THEN 'available' ELSE 'offline' END WHERE charger_id=$1 AND connector_no=$2 AND status IN ('available','offline')`, [ch.id, req.connectorNo ?? 1]);
          if (req.command !== 'change_availability') await q.query(`UPDATE chargers SET last_seen_at=$2 WHERE id=$1`, [ch.id, deps.now().toISOString()]);
          await q.query(`UPDATE charger_commands SET state='completed', updated_at=now() WHERE id=$1`, [id]);
          final = 'completed';
        }
        await audit(q, c, { tenantId: ch.tenant_id as string, action: `charger.command.${req.command}.${final}`, category: 'charger', targetType: 'charger', targetId: ch.id as string, detail: { commandId: id } });
      });
      const row = (await deps.db.tx(ctx, (q) => q.query<Row>('SELECT * FROM charger_commands WHERE id=$1', [id]))).rows[0]!;
      const dto: CommandDto = { id, chargerId: ch.id as string, command: req.command, state: row.state as CommandDto['state'], createdAt: iso(row.created_at)!, updatedAt: iso(row.updated_at)!, detail: row.detail as string };
      return { status: 202, body: dto };
    });
    return c.json(out.body, out.status as 202);
  });

  app.get('/v1/commands/:id', async (c) => {
    const p = requireAuth(c);
    const r = (await deps.db.tx(ctxFor(p, 'chargers.command'), (q) => q.query<Row>('SELECT k.*, ch.site_id FROM charger_commands k JOIN chargers ch ON ch.id=k.charger_id WHERE k.id=$1', [c.req.param('id')]))).rows[0];
    if (!r || !siteAllowed(p, 'chargers.command', r.tenant_id as string, r.site_id as string)) throw notFound('command');
    return c.json({ id: r.id, chargerId: r.charger_id, command: r.command, state: r.state, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at), detail: r.detail });
  });

  // ── Wallet & payments ────────────────────────────────────────────────
  app.get('/v1/wallet', async (c) => {
    const p = requireAuth(c);
    const r = await deps.db.tx(ctxFor(p), async (q) => ({
      w: (await q.query<Row>('SELECT * FROM wallets WHERE user_id=$1', [p.userId])).rows[0],
      l: (await q.query<Row>(`SELECT l.kind, l.amount_minor, l.currency, l.session_id, l.payment_id, l.created_at, s.site_id, p.receipt_number
        FROM ledger_entries l LEFT JOIN charging_sessions s ON s.id=l.session_id LEFT JOIN payments p ON p.id = coalesce(l.payment_id, (SELECT id FROM payments WHERE session_id=l.session_id LIMIT 1))
        WHERE l.user_id=$1 ORDER BY l.created_at DESC, l.id DESC LIMIT 100`, [p.userId])).rows,
    }));
    return c.json({ balance: { amountMinor: num(r.w?.balance_minor), currency: (r.w?.currency as string) ?? await walletCurrency(deps, p.userId) },
      ledger: r.l.map((e) => ({ kind: e.kind, amountMinor: num(e.amount_minor), currency: e.currency, sessionId: e.session_id ?? null, paymentId: e.payment_id ?? null, siteId: e.site_id ?? null, receiptNumber: e.receipt_number ?? null, createdAt: iso(e.created_at),
        // legacy field names kept for older clients
        amount_minor: num(e.amount_minor), created_at: iso(e.created_at) })),
      simulated: deps.payments.simulated });
  });

  const Topup = z.object({ amountMinor: z.number().int().min(1_000).max(100_000), idempotencyKey, method: z.enum(['card_sandbox', 'card_sandbox_decline']).default('card_sandbox') });
  app.post('/v1/wallet/topups', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Topup);
    const out = await idempotent(deps, p, 'POST /v1/wallet/topups', req.idempotencyKey, req, async () => {
      const cur = await walletCurrency(deps, p.userId);
      // Record the attempt BEFORE calling the provider (Phase 6 WS3). If the provider's answer is lost, the row stays
      // 'authorised' (outcome unknown) for reconciliation, the wallet is not credited, and the same key never
      // captures again. The payment id is the provider reference, so settlement lines can be matched to it.
      const payId = newId('pay');
      await deps.db.sys((q) => q.query(`INSERT INTO payments (id,tenant_id,user_id,provider,provider_ref,amount_minor,currency,status,created_at) VALUES ($1,'ten_public',$2,$3,NULL,$4,$5,'authorised',$6)`,
        [payId, p.userId, deps.payments.key, req.amountMinor, cur, deps.now().toISOString()]));
      let r: Awaited<ReturnType<typeof deps.payments.capture>>;
      try {
        // Test hook: method card_sandbox_decline forces a decline (sandbox only).
        r = await deps.payments.capture({ amountMinor: req.method === 'card_sandbox_decline' ? 13 : req.amountMinor, currency: cur, reference: payId, method: 'card_sandbox' });
      } catch (err) {
        await deps.db.sys((q) => audit(q, c, { tenantId: 'ten_public', action: 'wallet.topup.outcome_unknown', category: 'money', targetType: 'payment', targetId: payId, detail: { amountMinor: req.amountMinor } }));
        deps.alerts.alert(`payments.outcome_unknown.${payId}`, `Top-up ${payId} (${cur} ${req.amountMinor}): provider did not confirm (${(err as Error).message}). Reconcile with the provider; never retried automatically.`);
        throw new ApiError('outcome_unknown', 'the payment provider did not confirm this top-up; it will not be retried. Check your statement or contact support', { reason: 'outcome_unknown', paymentId: payId });
      }
      if (r.status !== 'captured') {
        await deps.db.sys(async (q) => {
          await q.query(`UPDATE payments SET status=$2, provider_ref=$3 WHERE id=$1 AND status='authorised'`, [payId, r.status === 'failed' ? 'failed' : 'declined', r.providerRef || null]);
          await audit(q, c, { tenantId: 'ten_public', action: 'wallet.topup.declined', category: 'money', targetType: 'wallet', targetId: p.userId });
        });
        return { status: 422, body: { error: { code: 'unprocessable', message: 'payment_declined: ' + r.detail, correlationId: c.get('cid'), details: { reason: 'card_declined' } } } as unknown };
      }
      await deps.db.sys(async (q) => {
        await q.query(`INSERT INTO wallets (user_id, tenant_id, currency, balance_minor) VALUES ($1,'ten_public',$2,0) ON CONFLICT DO NOTHING`, [p.userId, cur]);
        await q.query('UPDATE wallets SET balance_minor = balance_minor + $2 WHERE user_id=$1', [p.userId, req.amountMinor]);
        const receipt = await allocateReceipt(q, 'ten_public', deps.now());
        await q.query(`UPDATE payments SET status='captured', provider_ref=$2, receipt_number=$3 WHERE id=$1 AND status='authorised'`, [payId, r.providerRef, receipt]);
        await q.query(`INSERT INTO ledger_entries (tenant_id,user_id,kind,amount_minor,currency,payment_id) VALUES ('ten_public',$1,'topup',$2,$4,$3)`, [p.userId, req.amountMinor, payId, cur]);
        await audit(q, c, { tenantId: 'ten_public', action: 'wallet.topup', category: 'money', targetType: 'wallet', targetId: p.userId, detail: { amountMinor: req.amountMinor, receipt } });
      });
      const w = (await deps.db.sys((q) => q.query<Row>('SELECT balance_minor FROM wallets WHERE user_id=$1', [p.userId]))).rows[0]!;
      return { status: 201, body: { balance: { amountMinor: num(w.balance_minor), currency: cur }, simulated: deps.payments.simulated } as unknown };
    });
    return c.json(out.body as object, out.status as 201);
  });

  app.post('/v1/payments/:id/refunds', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, RefundRequest);
    const pay = (await deps.db.sys((q) => q.query<Row>('SELECT p.*, s.site_id FROM payments p LEFT JOIN charging_sessions s ON s.id=p.session_id WHERE p.id=$1', [c.req.param('id')]))).rows[0];
    // A payment without a session (a wallet top-up) belongs to no site: for the whole organisation only.
    if (!pay || !(pay.site_id ? siteAllowed(p, 'payments.refund', pay.tenant_id as string, pay.site_id as string) : wholeOrg(p, 'payments.refund', pay.tenant_id as string))) throw notFound('payment');
    const out = await idempotent(deps, p, `POST /v1/payments/${pay.id}/refunds`, req.idempotencyKey, req, async () => {
      // Decision is transactional; the provider call happens after commit (outbox).
      const d = await deps.db.sys((q) => decideRefund(q, actorOf(c), { paymentId: pay.id as string, amountMinor: req.amountMinor, reason: req.reason }));
      await processOutbox(deps);
      const after = (await deps.db.sys((q) => q.query<Row>(`SELECT r.state, p.status FROM refunds r JOIN payments p ON p.id=r.payment_id WHERE r.id=$1`, [d.refundId]))).rows[0]!;
      return { status: 201, body: { id: d.refundId, paymentId: pay.id, amountMinor: req.amountMinor, state: after.state, paymentStatus: after.status } };
    });
    return c.json(out.body, out.status as 201);
  });

  app.get('/v1/payments', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'sessions.read')) throw new ApiError('forbidden', 'sessions.read required');
    const args: unknown[] = [c.req.query('sessionId') ?? null];
    const { rows, truncated } = cut((await deps.db.tx(ctxFor(p, 'sessions.read'), (q) => q.query<Row>(
      `SELECT p.*, coalesce((SELECT sum(amount_minor) FROM refunds r WHERE r.payment_id=p.id AND r.state='processed'),0) AS refunded
       FROM payments p LEFT JOIN charging_sessions s ON s.id=p.session_id WHERE ($1::text IS NULL OR p.session_id=$1) AND ${siteCondition(p, 'sessions.read', args, 's.site_id', 'p.tenant_id')}
       ORDER BY p.created_at DESC, p.id LIMIT 201`, args))).rows);
    return c.json({ truncated, data: rows.map((r) => ({ id: r.id, sessionId: r.session_id, provider: r.provider, status: r.status, receiptNumber: r.receipt_number,
      amount: { amountMinor: num(r.amount_minor), currency: r.currency }, refunded: { amountMinor: num(r.refunded), currency: r.currency }, createdAt: iso(r.created_at) })) });
  });
}
