// C.9.4.6: the driver's MANUAL home-charging log. Everything here is what the driver typed: it is labelled
// "manual" in every response and is never merged into measured public-charging figures. There is no home charger
// integration; a future connected charger will be a separate, reviewed source.
import type { Hono } from 'hono';
import { z } from 'zod';
import type { Deps, Env } from './common';
import type { Queryable } from '../db/db';
import { audit, body, encodeCursor, iso, localStart, newId, pageParams, queryParams, REPORT_ZONE, requireAuth } from './common';
import { ctxFor } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';

type Row = Record<string, unknown>;

const Entry = z.object({
  vehicleId: z.string().min(1).max(64).nullable().optional(),
  startedAt: z.string().datetime({ offset: true }),
  endedAt: z.string().datetime({ offset: true }).nullable().optional(),
  energyKwh: z.number().positive().max(300),
  tariffMinorPerKwh: z.number().int().min(0).max(100000).nullable().optional(),
  costMinor: z.number().int().min(0).max(10_000_000).nullable().optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
  note: z.string().max(280).nullable().optional(),
}).strict();
type EntryIn = z.infer<typeof Entry>;

const dto = (r: Row) => ({
  id: r.id as string, vehicleId: (r.vehicle_id as string | null) ?? null,
  startedAt: iso(r.started_at)!, endedAt: iso(r.ended_at),
  energyKwh: Number(r.energy_kwh),
  tariffMinorPerKwh: r.tariff_minor_per_kwh == null ? null : Number(r.tariff_minor_per_kwh),
  costMinor: r.cost_minor == null ? null : Number(r.cost_minor),
  currency: (r.currency as string | null)?.trim() ?? null,
  note: (r.note as string | null) ?? null,
  source: 'manual' as const, createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!,
});

/** Validates the cross-field rules the database also enforces, with a message the driver can act on. */
function check(e: EntryIn, now: Date) {
  const start = new Date(e.startedAt);
  if (start.getTime() > now.getTime() + 5 * 60_000) throw new ApiError('bad_request', 'a home-charging entry cannot start in the future');
  if (e.endedAt) {
    const end = new Date(e.endedAt);
    if (end <= start) throw new ApiError('bad_request', 'the end must be after the start');
    if (end.getTime() - start.getTime() > 72 * 3600_000) throw new ApiError('bad_request', 'one entry covers at most 72 hours; record longer periods as separate entries');
  }
  const priced = e.tariffMinorPerKwh != null || e.costMinor != null;
  if (priced && !e.currency) throw new ApiError('bad_request', 'a tariff or cost needs its currency');
  if (!priced && e.currency) throw new ApiError('bad_request', 'a currency was given without a tariff or cost');
}

export function registerHomeCharging(app: Hono<Env>, deps: Deps) {
  // Runs in the caller's own row-level-security context: a vehicle the caller cannot see cannot be referenced.
  const ownVehicle = async (q: Queryable, userId: string, vehicleId: string | null | undefined) => {
    if (!vehicleId) return;
    const ok = (await q.query<Row>(
      `SELECT 1 FROM vehicles v WHERE v.id=$1 AND v.archived_at IS NULL AND (v.owner_user_id=$2 OR EXISTS (SELECT 1 FROM vehicle_assignments a WHERE a.vehicle_id=v.id AND a.user_id=$2 AND (a.valid_to IS NULL OR a.valid_to > now())))`,
      [vehicleId, userId])).rows[0];
    if (!ok) throw new ApiError('bad_request', 'vehicle not found in your garage');
  };

  // C.9.5: paged history with period-correct totals. Before, the list was capped at 500 rows and the totals were
  // summed over those loaded rows, so a long history silently under-counted; the app then showed only 10. Now
  // totals and the monthly summary are SQL aggregates over the whole selected period (never truncated), and the
  // entries come in keyset pages (default 20, at most 100) with a cursor.
  const Period = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() });
  app.get('/v1/me/home-charging', async (c) => {
    const p = requireAuth(c);
    const per = queryParams(c, Period.loose());
    if (per.from && per.to && per.to < per.from) throw new ApiError('bad_request', 'the period ends before it starts');
    const pg = pageParams(c, 20, 100);
    const fromTs = per.from ? localStart(per.from).toISOString() : null;
    const toTs = per.to ? new Date(localStart(per.to).getTime() + 86_400_000).toISOString() : null; // inclusive local day (Grenada has no DST)
    const where = `user_id=$1 AND ($2::timestamptz IS NULL OR started_at >= $2) AND ($3::timestamptz IS NULL OR started_at < $3)`;
    const out = await deps.db.tx(ctxFor(p), async (q) => {
      const page = (await q.query<Row>(
        `SELECT *, to_char(started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS ckey FROM home_charging_entries WHERE ${where}
           AND ($4::timestamptz IS NULL OR (started_at, id) < ($4::timestamptz, $5))
         ORDER BY started_at DESC, id DESC LIMIT $6`,
        [p.userId, fromTs, toTs, pg.after?.[0] ?? null, pg.after?.[1] ?? null, pg.limit])).rows;
      const tot = (await q.query<Row>(`SELECT count(*)::int AS n, sum(energy_kwh) AS kwh, count(*) FILTER (WHERE cost_minor IS NULL)::int AS uncosted FROM home_charging_entries WHERE ${where}`, [p.userId, fromTs, toTs])).rows[0]!;
      const cur = (await q.query<Row>(`SELECT currency, count(*)::int AS n, sum(cost_minor)::bigint AS cost FROM home_charging_entries WHERE ${where} AND cost_minor IS NOT NULL GROUP BY currency ORDER BY currency`, [p.userId, fromTs, toTs])).rows;
      const months = (await q.query<Row>(
        `SELECT to_char(started_at AT TIME ZONE '${REPORT_ZONE}', 'YYYY-MM') AS month, currency, count(*)::int AS n, sum(energy_kwh) AS kwh, sum(cost_minor)::bigint AS cost,
                count(*) FILTER (WHERE cost_minor IS NULL)::int AS uncosted
           FROM home_charging_entries WHERE ${where} GROUP BY 1, 2 ORDER BY 1 DESC, 2`, [p.userId, fromTs, toTs])).rows;
      return { page, tot, cur, months };
    });
    const last = out.page[out.page.length - 1];
    const kwh = (v: unknown) => (v == null ? null : Math.round(Number(v) * 1000) / 1000);
    const byMonth = new Map<string, { month: string; entries: number; energyKwh: number; uncostedEntries: number; costByCurrency: { currency: string; entries: number; costMinor: number }[] }>();
    for (const m of out.months) {
      const e = byMonth.get(m.month as string) ?? { month: m.month as string, entries: 0, energyKwh: 0, uncostedEntries: 0, costByCurrency: [] };
      e.entries += Number(m.n); e.energyKwh = Math.round((e.energyKwh + Number(m.kwh)) * 1000) / 1000; e.uncostedEntries += Number(m.uncosted);
      if (m.currency && m.cost != null) e.costByCurrency.push({ currency: String(m.currency).trim(), entries: Number(m.n) - Number(m.uncosted), costMinor: Number(m.cost) });
      byMonth.set(m.month as string, e);
    }
    return c.json({
      data: out.page.map(dto),
      nextCursor: out.page.length === pg.limit && last ? encodeCursor([last.ckey as string, last.id as string]) : null,
      period: { from: per.from ?? null, to: per.to ?? null, timeZone: REPORT_ZONE },
      totals: {
        entries: Number(out.tot.n),
        energyKwh: Number(out.tot.n) ? kwh(out.tot.kwh) : null,
        uncostedEntries: Number(out.tot.uncosted),
        costByCurrency: out.cur.map((r) => ({ currency: String(r.currency).trim(), entries: Number(r.n), costMinor: Number(r.cost) })),
        complete: true,
      },
      months: [...byMonth.values()],
      source: 'manual',
      basis: 'Entered by you. Tropos does not measure home charging: these figures are your own records and are never added to measured public-charging totals. Totals cover every entry in the period (not only the page shown). Costs are listed per currency, never combined.',
    });
  });

  app.post('/v1/me/home-charging', async (c) => {
    const p = requireAuth(c);
    const e = await body(c, Entry);
    check(e, deps.now());
    const id = newId('hce');
    const row = await deps.db.tx(ctxFor(p), async (q) => {
      await ownVehicle(q, p.userId, e.vehicleId);
      const r = (await q.query<Row>(
        `INSERT INTO home_charging_entries (id, user_id, vehicle_id, started_at, ended_at, energy_kwh, tariff_minor_per_kwh, cost_minor, currency, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [id, p.userId, e.vehicleId ?? null, e.startedAt, e.endedAt ?? null, e.energyKwh, e.tariffMinorPerKwh ?? null, e.costMinor ?? null, e.currency ?? null, e.note ?? null])).rows[0]!;
      await audit(q, c, { tenantId: null, action: 'home_charging.recorded', category: 'data_access', targetType: 'home_charging_entry', targetId: id });
      return r;
    });
    return c.json(dto(row), 201);
  });

  app.post('/v1/me/home-charging/:id', async (c) => {
    const p = requireAuth(c);
    const e = await body(c, Entry);
    check(e, deps.now());
    const row = await deps.db.tx(ctxFor(p), async (q) => {
      await ownVehicle(q, p.userId, e.vehicleId);
      const r = (await q.query<Row>(
        `UPDATE home_charging_entries SET vehicle_id=$3, started_at=$4, ended_at=$5, energy_kwh=$6, tariff_minor_per_kwh=$7, cost_minor=$8, currency=$9, note=$10, updated_at=now()
         WHERE id=$1 AND user_id=$2 RETURNING *`,
        [c.req.param('id'), p.userId, e.vehicleId ?? null, e.startedAt, e.endedAt ?? null, e.energyKwh, e.tariffMinorPerKwh ?? null, e.costMinor ?? null, e.currency ?? null, e.note ?? null])).rows[0];
      if (r) await audit(q, c, { tenantId: null, action: 'home_charging.edited', category: 'data_access', targetType: 'home_charging_entry', targetId: r.id as string });
      return r;
    });
    if (!row) throw notFound();
    return c.json(dto(row));
  });

  app.post('/v1/me/home-charging/:id/delete', async (c) => {
    const p = requireAuth(c);
    const gone = await deps.db.tx(ctxFor(p), async (q) => {
      const r = (await q.query<Row>(`DELETE FROM home_charging_entries WHERE id=$1 AND user_id=$2 RETURNING id`, [c.req.param('id'), p.userId])).rows[0];
      if (r) await audit(q, c, { tenantId: null, action: 'home_charging.deleted', category: 'data_access', targetType: 'home_charging_entry', targetId: r.id as string });
      return !!r;
    });
    if (!gone) throw notFound();
    return c.json({ id: c.req.param('id'), deleted: true });
  });
}
