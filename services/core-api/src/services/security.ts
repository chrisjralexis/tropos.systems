// Security event recording, threshold monitoring and audit-log sealing.
//
// • Security events are append-only rows (no updates) holding coded facts and a HASHED client address.
//   They are written through the privileged path and never block the request that triggered them.
// • Thresholds: when a kind exceeds its limit within 15 minutes an alert is raised (de-duplicated).
// • Audit seals: a periodic job hashes every new audit row (in id order) together with the previous
//   seal's hash. verifyAuditChain() recomputes the chain; any edited, inserted or removed sealed row
//   breaks it. This detects tampering by anyone without the ability to rewrite every later seal.
import { createHash } from 'node:crypto';
import type { Deps } from '../modules/common';

type Row = Record<string, unknown>;
export type SecurityEventKind =
  | 'auth.rate_limited' | 'auth.refresh_reuse' | 'auth.token_rejected' | 'webhook.signature_invalid'
  | 'admin.approval_requested' | 'admin.approval_decided' | 'admin.access_granted' | 'admin.access_revoked'
  | 'admin.tenant_suspended' | 'admin.tenant_reactivated' | 'admin.user_suspended' | 'admin.user_reactivated' | 'data.export' | 'upload.quarantined';

const SEVERITY: Record<SecurityEventKind, 'info' | 'warning' | 'high'> = {
  'auth.rate_limited': 'warning', 'auth.refresh_reuse': 'high', 'auth.token_rejected': 'info', 'webhook.signature_invalid': 'warning',
  'admin.approval_requested': 'info', 'admin.approval_decided': 'info', 'admin.access_granted': 'warning', 'admin.access_revoked': 'info',
  'admin.tenant_suspended': 'high', 'admin.tenant_reactivated': 'warning', 'admin.user_suspended': 'high', 'admin.user_reactivated': 'warning', 'data.export': 'info', 'upload.quarantined': 'high',
};
/** Events per 15 minutes above which an alert is raised. */
export const SECURITY_THRESHOLDS: Partial<Record<SecurityEventKind, number>> = {
  'auth.rate_limited': 20, 'auth.token_rejected': 50, 'webhook.signature_invalid': 10, 'auth.refresh_reuse': 1, 'upload.quarantined': 1, 'admin.user_suspended': 1,
};

export const hashSource = (ip: string | null | undefined, secret: string) => (ip ? createHash('sha256').update(`${secret}:${ip}`).digest('hex').slice(0, 16) : null);

export async function recordSecurityEvent(deps: Pick<Deps, 'db' | 'now' | 'alerts' | 'errors' | 'cfg'>, e: { kind: SecurityEventKind; userId?: string | null; tenantId?: string | null; ip?: string | null; detail?: Record<string, unknown> }) {
  try {
    const at = deps.now();
    await deps.db.sys((q) => q.query(`INSERT INTO security_events (at, kind, severity, user_id, tenant_id, source, detail) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [at.toISOString(), e.kind, SEVERITY[e.kind], e.userId ?? null, e.tenantId ?? null, hashSource(e.ip, deps.cfg.SESSION_SECRET), JSON.stringify(e.detail ?? {})]));
    const limit = SECURITY_THRESHOLDS[e.kind];
    if (limit != null) {
      const n = Number((await deps.db.sys((q) => q.query<{ n: number }>(`SELECT count(*)::int n FROM security_events WHERE kind=$1 AND at > $2`, [e.kind, new Date(at.getTime() - 15 * 60_000).toISOString()]))).rows[0]!.n);
      if (n >= limit) deps.alerts.alert(`security.${e.kind}`, `Security: ${n} × ${e.kind} in 15 minutes`, { kind: e.kind, count: n });
    }
  } catch (err) { deps.errors.capture(err, { component: 'security-events', kind: e.kind }); }
}

const GENESIS = '0'.repeat(64);
const rowDigest = (r: Row) => JSON.stringify([r.id, r.tenant_id, r.actor_user_id, r.actor_role, r.action, r.category, r.target_type, r.target_id, r.correlation_id,
  typeof r.detail === 'string' ? r.detail : JSON.stringify(r.detail ?? {}), r.occurred_at instanceof Date ? r.occurred_at.toISOString() : r.occurred_at]);

function chainHash(prev: string, rows: Row[]): string {
  const h = createHash('sha256').update(prev);
  for (const r of rows) h.update('\n').update(rowDigest(r));
  return h.digest('hex');
}

/** Seal all audit rows written since the last seal. Idempotent; safe to run repeatedly. */
export async function sealAudit(deps: Pick<Deps, 'db' | 'now'>, settleMs = 60_000): Promise<{ sealed: number; hash: string | null }> {
  return deps.db.sys(async (q) => {
    await q.query('LOCK TABLE audit_seals IN EXCLUSIVE MODE');
    const last = (await q.query<Row>('SELECT to_event_id, hash FROM audit_seals ORDER BY id DESC LIMIT 1')).rows[0];
    const from = last ? Number(last.to_event_id) + 1 : 1;
    // Only rows older than a minute, stopping at the first newer one: a slow transaction may still
    // commit a lower id, and sealing past it would later read as tampering.
    const dbNow = new Date((await q.query<{ t: string }>('SELECT now() AS t')).rows[0]!.t).getTime();
    const settled = dbNow - settleMs;
    const all = (await q.query<Row>('SELECT * FROM audit_events WHERE id >= $1 ORDER BY id LIMIT 50000', [from])).rows;
    const cut = all.findIndex((r) => new Date(r.occurred_at as string).getTime() > settled);
    const rows = cut === -1 ? all : all.slice(0, cut);
    if (!rows.length) return { sealed: 0, hash: null };
    const hash = chainHash((last?.hash as string) ?? GENESIS, rows);
    await q.query('INSERT INTO audit_seals (sealed_at, from_event_id, to_event_id, event_count, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6)',
      [deps.now().toISOString(), Number(rows[0]!.id), Number(rows.at(-1)!.id), rows.length, (last?.hash as string) ?? GENESIS, hash]);
    return { sealed: rows.length, hash };
  });
}

/** Recompute every seal. Returns the first broken seal, if any. */
export async function verifyAuditChain(deps: Pick<Deps, 'db'>): Promise<{ ok: boolean; seals: number; events: number; brokenSealId: number | null; reason: string | null }> {
  return deps.db.sys(async (q) => {
    const seals = (await q.query<Row>('SELECT * FROM audit_seals ORDER BY id')).rows;
    let prev = GENESIS, events = 0, expectFrom: number | null = null;
    for (const s of seals) {
      if (s.prev_hash !== prev) return { ok: false, seals: seals.length, events, brokenSealId: Number(s.id), reason: 'seal chain broken (prev_hash mismatch)' };
      if (expectFrom != null && Number(s.from_event_id) < expectFrom) return { ok: false, seals: seals.length, events, brokenSealId: Number(s.id), reason: 'overlapping seal ranges' };
      const rows = (await q.query<Row>('SELECT * FROM audit_events WHERE id BETWEEN $1 AND $2 ORDER BY id', [s.from_event_id, s.to_event_id])).rows;
      if (rows.length !== Number(s.event_count)) return { ok: false, seals: seals.length, events, brokenSealId: Number(s.id), reason: `sealed range has ${rows.length} rows, expected ${s.event_count}` };
      if (chainHash(prev, rows) !== s.hash) return { ok: false, seals: seals.length, events, brokenSealId: Number(s.id), reason: 'sealed rows were modified' };
      prev = s.hash as string; events += rows.length; expectFrom = Number(s.to_event_id) + 1;
    }
    return { ok: true, seals: seals.length, events, brokenSealId: null, reason: null };
  });
}
