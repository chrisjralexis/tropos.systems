// Regional (territory) configuration — centrally managed and versioned.
//
// A territory carries currency, time zone, UTC offset, VAT, emission factor, locale, utility and regulatory
// notes, each change recorded as an immutable version with a reason. New territories are created
// 'planned'. Going live ('active') is a two-person decision (approval kind territory_activate) and needs
// a supported currency, a known emission factor, a verified VAT rate and a cited source. Tropos seeds no
// values for other islands: entries are made by REAP from verified sources, and nothing here is a
// compliance claim.
import type { Hono } from 'hono';
import { z } from 'zod';
import { EMISSION_FACTORS, isCurrency } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, iso, num, requireAuth } from './common';
import type { Queryable } from '../db/db';
import type { Principal } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';

type Row = Record<string, unknown>;

export const territoryDto = (t: Row) => ({
  code: t.code, name: t.name, status: t.status, currency: t.currency, timezone: t.timezone, utcOffsetHours: t.utc_offset_hours == null ? null : Number(t.utc_offset_hours),
  vatRate: num(t.vat_rate_bps) / 10_000, vatVerified: !!t.vat_verified, emissionFactorId: t.emission_factor_id ?? null, locale: t.locale, utilityName: t.utility_name ?? null,
  regulatoryNotes: t.regulatory_notes ?? null, sourceNote: t.source_note ?? null, configVersion: num(t.config_version), updatedAt: iso(t.updated_at),
});

/** What still blocks a territory from going live. Empty = ready. */
export function territoryReadiness(t: Row): string[] {
  const out: string[] = [];
  if (!isCurrency(t.currency)) out.push('currency not supported by the platform money type');
  if (!t.timezone || !validTimeZone(String(t.timezone))) out.push('time zone missing or not a valid IANA zone');
  if (t.utc_offset_hours == null) out.push('UTC offset not set');
  if (!t.vat_verified) out.push('VAT rate not marked verified');
  if (!t.emission_factor_id || !EMISSION_FACTORS.some((f) => f.id === t.emission_factor_id)) out.push('no registered grid emission factor');
  if (!t.source_note || String(t.source_note).length < 10) out.push('source citation missing');
  return out;
}

function validTimeZone(tz: string) { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } }

/** Record the current row as a new immutable version (call inside the same transaction as the change). */
export async function snapshotTerritory(q: Queryable, code: string, reason: string, userId: string | null, at: Date) {
  const t = (await q.query<Row>('UPDATE territories SET config_version = config_version + 1, updated_at=$2 WHERE code=$1 RETURNING *', [code, at.toISOString()])).rows[0]!;
  const { updated_at: _u, ...snap } = t;
  await q.query('INSERT INTO territory_versions (code, version, snapshot, reason, changed_by, changed_at) VALUES ($1,$2,$3,$4,$5,$6)', [code, t.config_version, JSON.stringify(snap), reason, userId, at.toISOString()]);
  return t;
}

const isTerritoryAdmin = (p: Principal) => p.memberships.some((m) => m.role === 'platform_admin');

export function registerRegional(app: Hono<Env>, deps: Deps) {
  app.get('/v1/territories', async (c) => {
    const rows = (await deps.db.query<Row>('SELECT * FROM territories ORDER BY code')).rows;
    return c.json({ data: rows.map((t) => ({ ...territoryDto(t), regulatoryNotes: t.regulatory_notes ?? null })), note: 'Configuration values are maintained by REAP from cited sources; they are not legal or tax advice.' });
  });

  app.get('/v1/platform/territories/:code/history', async (c) => {
    const p = requireAuth(c);
    if (!isTerritoryAdmin(p)) throw new ApiError('forbidden', 'platform admin only');
    const rows = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM territory_versions WHERE code=$1 ORDER BY version DESC', [c.req.param('code')]))).rows;
    if (!rows.length) throw notFound('territory');
    const t = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM territories WHERE code=$1', [c.req.param('code')]))).rows[0]!;
    return c.json({ territory: territoryDto(t), readiness: territoryReadiness(t), versions: rows.map((v) => ({ version: num(v.version), reason: v.reason, changedBy: v.changed_by ?? null, changedAt: iso(v.changed_at), snapshot: v.snapshot })) });
  });

  const TerritoryIn = z.object({
    code: z.string().regex(/^[A-Z]{2}$/), name: z.string().min(2).max(80), currency: z.string().regex(/^[A-Z]{3}$/), timezone: z.string().min(3).max(60),
    utcOffsetHours: z.number().min(-12).max(14).multipleOf(0.25), vatRateBps: z.number().int().min(0).max(10_000), vatVerified: z.boolean().default(false),
    emissionFactorId: z.string().max(60).nullable().default(null), locale: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/).default('en'), utilityName: z.string().max(120).nullable().default(null),
    regulatoryNotes: z.string().max(2000).nullable().default(null), sourceNote: z.string().max(2000).nullable().default(null), reason: z.string().min(10).max(500),
  });
  // Create or update. A new territory is always planned. On an active territory the currency cannot change
  // (balances and tariffs are held in it) and VAT/factor changes are versioned with the reason given.
  app.post('/v1/platform/territories', async (c) => {
    const p = requireAuth(c);
    if (!isTerritoryAdmin(p)) throw new ApiError('forbidden', 'platform admin only');
    const req = await body(c, TerritoryIn);
    if (!isCurrency(req.currency)) throw new ApiError('unprocessable', `currency ${req.currency} is not supported by the platform money type`);
    if (!validTimeZone(req.timezone)) throw new ApiError('unprocessable', 'timezone must be a valid IANA zone');
    if (req.emissionFactorId && !EMISSION_FACTORS.some((f) => f.id === req.emissionFactorId)) throw new ApiError('unprocessable', 'unknown emission factor id (register the factor with its source first)');
    const at = deps.now();
    const t = await deps.db.sys(async (q) => {
      const cur = (await q.query<Row>('SELECT * FROM territories WHERE code=$1 FOR UPDATE', [req.code])).rows[0];
      if (cur?.status === 'active' && cur.currency !== req.currency) throw new ApiError('conflict', 'currency of an active territory cannot change');
      if (cur?.status === 'active' && (!req.vatVerified || !req.emissionFactorId)) throw new ApiError('conflict', 'an active territory must keep a verified VAT rate and an emission factor');
      const vals = [req.code, req.name, req.currency, req.timezone, req.utcOffsetHours, req.vatRateBps, req.vatVerified, req.emissionFactorId, req.locale, req.utilityName, req.regulatoryNotes, req.sourceNote];
      if (cur) await q.query(`UPDATE territories SET name=$2, currency=$3, timezone=$4, utc_offset_hours=$5, vat_rate_bps=$6, vat_verified=$7, emission_factor_id=$8, locale=$9, utility_name=$10, regulatory_notes=$11, source_note=$12 WHERE code=$1`, vals);
      else await q.query(`INSERT INTO territories (code,name,currency,timezone,utc_offset_hours,vat_rate_bps,vat_verified,emission_factor_id,locale,utility_name,regulatory_notes,source_note,status,config_version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'planned',0)`, vals);
      const row = await snapshotTerritory(q, req.code, req.reason, p.userId, at);
      await audit(q, c, { tenantId: null, action: cur ? 'territory.updated' : 'territory.created', category: 'config', targetType: 'territory', targetId: req.code, detail: { version: num(row.config_version), reason: req.reason } });
      return row;
    });
    return c.json({ territory: territoryDto(t), readiness: territoryReadiness(t) }, 201);
  });
}
