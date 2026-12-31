// A system that was restored from a backup: what has to be reconciled, ending once more what was ended after the backup, and the decision to open it (docs/58 §3).
// Platform administrators only. The mark itself, and who gets in while it is there: services/recovery.ts.
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import type { Queryable } from '../db/db';
import { ApiError, notFound } from '../http/errors';
import { NOT_RECOVERED, RECOVERY_ACCEPTED, RECOVERY_ITEMS, RECOVERY_ITEM_KEYS, wasAccepted, type RecoveryItem } from '../services/recovery';
import { audit, body, iso, num, requireAuth, type Deps, type Env } from './common';
import { endReportingConsent } from './ecosystem-reporting';
import { endGateway } from './edge';
import { endDelegation } from './field-edge';
import { endVehicleConsent } from './vehicles';

type Row = Record<string, unknown>;
function administrator(c: Context<Env>) {
  const p = requireAuth(c);
  if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'platform administrators only');
  return p;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** What the copy itself holds. It says where to look, and never what is missing: a copy cannot know that. */
async function inCopy(q: Queryable, since: Date, now: Date): Promise<Record<RecoveryItem, string>> {
  const r = (await q.query<Row>(`SELECT
    (SELECT count(*) FROM consents WHERE revoked_at IS NULL) AS vehicle, (SELECT count(*) FROM ecosystem_consents WHERE revoked_at IS NULL) AS reporting,
    (SELECT count(*) FROM users WHERE disabled_at IS NULL AND erased_at IS NULL) AS accounts, (SELECT count(*) FROM memberships) AS roles,
    (SELECT count(*) FROM service_delegations WHERE status='active' AND expires_at > $2) AS delegations, (SELECT count(*) FROM edge_gateways WHERE status='active') AS gateways,
    (SELECT count(*) FROM invitations WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $2) + (SELECT count(*) FROM transition_invitations WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $2) AS invitations,
    (SELECT count(*) FROM service_visits WHERE state NOT IN ('verified','closed','cancelled')) AS visits, (SELECT count(*) FROM field_sync_operations WHERE result IN ('conflict','quarantined') AND resolution IS NULL) AS undecided,
    (SELECT count(*) FROM documents WHERE state IN ('stored','quarantined') AND deleted_at IS NULL) AS files,
    (SELECT count(*) FROM auth_sessions WHERE created_at < $1 AND revoked_at IS NULL AND expires_at > $2) AS sessions,
    (SELECT max(occurred_at) FROM audit_events WHERE occurred_at < $1) AS entry`, [since, now])).rows[0]!;
  const n = (k: string) => num(r[k]);
  return {
    withdrawn_consent: `${n('vehicle')} for vehicles and ${n('reporting')} for reporting in force in the copy`,
    deactivated_accounts: `${plural(n('accounts'), 'active account')} with ${plural(n('roles'), 'role')} in the copy`,
    provider_relationships: `${plural(n('delegations'), 'access', 'accesses')} of service companies and ${plural(n('gateways'), 'gateway')} in force in the copy`,
    revoked_invitations: `${plural(n('invitations'), 'open invitation')} in the copy`,
    technician_work: `${plural(n('visits'), 'unfinished visit')} and ${plural(n('undecided'), 'undecided record')} in the copy`,
    lost_evidence: `${plural(n('files'), 'file')} known to the copy (check them with cli documents-verify)`,
    sessions_after_backup: `${plural(n('sessions'), 'session')} of the backup; none of them works`,
    audit_history: r.entry ? `the last entry before the restoration is of ${iso(r.entry)}` : 'no entry in the copy',
  };
}

const Outcome = z.enum(['reconciled', 'none_found', 'confirmed_by_person', 'not_established']);
const Item = z.object({ outcome: Outcome, note: z.string().trim().max(500).optional() });
const Accept = z.object({
  recoveryId: z.string().max(60),
  /** Whether the list of scripts/db-since.sh could be made from the old database. */
  oldDatabase: z.enum(['read', 'unavailable']),
  /** The reference at the end of that list. */
  listSha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  items: z.object(Object.fromEntries(RECOVERY_ITEM_KEYS.map((k) => [k, Item])) as Record<RecoveryItem, typeof Item>).strict(),
  understood: z.literal(true),
});
/** What is wrong with the answers, one sentence each. An empty list may be accepted. */
export function acceptanceProblems(a: Pick<z.infer<typeof Accept>, 'oldDatabase' | 'listSha256' | 'items'>): string[] {
  const out: string[] = [];
  if (a.oldDatabase === 'read' && !a.listSha256) out.push('The old database was read: the reference at the end of the list of scripts/db-since.sh is missing.');
  if (a.oldDatabase === 'unavailable' && a.listSha256) out.push('A list was given, but the old database is said to be unavailable.');
  for (const k of RECOVERY_ITEM_KEYS) {
    const { outcome, note } = a.items[k], { title } = RECOVERY_ITEMS[k];
    if (outcome === 'none_found' && a.oldDatabase === 'unavailable') out.push(`${title}: without the old database nobody can see that there is nothing. Somebody has to confirm it, or it is not established.`);
    else if (outcome !== 'none_found' && (note ?? '').length < 10) out.push(`${title}: write ${outcome === 'reconciled' ? 'what was done' : outcome === 'confirmed_by_person' ? 'who confirmed it, and when' : 'why it cannot be established, and what follows'} (10 characters or more).`);
  }
  return out;
}

export function registerRecovery(app: Hono<Env>, deps: Deps) {
  app.get('/v1/platform/recovery', async (c) => {
    administrator(c);
    deps.recovery.forget();
    const s = await deps.recovery.last();
    if (!s) return c.json({ mode: 'normal', restoration: null, accepted: null, items: [], administrators: [], waitingWork: [], notRecovered: null });
    const r = await deps.db.sys(async (q) => ({
      copy: await inCopy(q, s.since, deps.now()),
      accepted: (await q.query<Row>('SELECT occurred_at, actor_user_id FROM audit_events WHERE action=$1 AND target_id=$2 ORDER BY id LIMIT 1', [RECOVERY_ACCEPTED, s.id])).rows[0],
      admins: (await q.query<Row>(`SELECT u.id, u.email FROM users u WHERE u.disabled_at IS NULL AND EXISTS (SELECT 1 FROM memberships m WHERE m.user_id=u.id AND m.role='platform_admin') ORDER BY u.id`)).rows,
      work: (await q.query<Row>(`SELECT kind, count(*)::int AS n FROM jobs WHERE state IN ('queued','running') GROUP BY kind ORDER BY kind`)).rows,
    }));
    return c.json({
      mode: s.accepted ? 'normal' : 'recovery', restoration: { id: s.id, restoredAt: s.since.toISOString(), backup: s.backup, backupTakenAt: s.backupTakenAt },
      accepted: r.accepted ? { at: iso(r.accepted.occurred_at), by: r.accepted.actor_user_id } : null,
      items: RECOVERY_ITEM_KEYS.map((key) => ({ key, ...RECOVERY_ITEMS[key], inCopy: r.copy[key] })),
      administrators: r.admins.map((u) => ({ id: u.id, email: u.email })), waitingWork: r.work.map((w) => ({ kind: w.kind, count: num(w.n) })), notRecovered: NOT_RECOVERED,
    });
  });

  // While the system waits, the customers who ended an access cannot sign in to end it once more. It only takes away, and only then. Accounts, roles and
  // invitations have their own ways, which platform administrators may use already (modules/platform.ts, identity.ts).
  const EndAgain = z.object({ kind: z.enum(['service_delegation', 'vehicle_consent', 'reporting_consent', 'edge_gateway']), id: z.string().trim().min(1).max(80), reason: z.string().trim().min(10).max(300) });
  app.post('/v1/platform/recovery/end-again', async (c) => {
    const p = administrator(c), req = await body(c, EndAgain);
    if (!c.get('recovery')) throw new ApiError('conflict', 'this is only possible in a restored system that has not been accepted; afterwards whoever owns the access ends it');
    const now = deps.now(), because = { by: 'recovery', reason: req.reason };
    await deps.db.sys(async (q) => {
      const row = async (sql: string) => { const r = (await q.query<Row>(sql, [req.id])).rows[0]; if (!r) throw notFound('what was to be ended, or it has ended already'); return r; };
      if (req.kind === 'service_delegation') await endDelegation(q, c, await row(`SELECT * FROM service_delegations WHERE id=$1 AND status IN ('proposed','active') FOR UPDATE`), { userId: p.userId, reason: req.reason, side: 'recovery' }, now);
      else if (req.kind === 'vehicle_consent') await endVehicleConsent(q, c, await row('SELECT * FROM consents WHERE id=$1 AND revoked_at IS NULL FOR UPDATE'), because);
      else if (req.kind === 'reporting_consent') await endReportingConsent(q, c, await row('SELECT * FROM ecosystem_consents WHERE id::text=$1 AND revoked_at IS NULL FOR UPDATE'), p.userId, now, because);
      else await endGateway(q, c, await row(`SELECT * FROM edge_gateways WHERE id=$1 AND status NOT IN ('revoked','decommissioned') FOR UPDATE`), 'revoked', p.userId, req.reason, now, { by: 'recovery' });
    });
    return c.json({ kind: req.kind, id: req.id, ended: true });
  });

  app.post('/v1/platform/recovery/accept', async (c) => {
    const p = administrator(c), req = await body(c, Accept), s = c.get('recovery');
    if (!s || s.id !== req.recoveryId) throw new ApiError('conflict', s ? 'this is another restoration than the one that you looked at; load it again' : 'this system is not in recovery mode');
    const problems = acceptanceProblems(req);
    if (problems.length) throw new ApiError('unprocessable', `Not accepted. ${problems.join(' ')}`, { problems });
    const now = deps.now().toISOString();
    const ended = await deps.db.sys(async (q) => {
      await q.query('SELECT pg_advisory_xact_lock(727002)'); // of two people at once, one decides
      if (await wasAccepted(q, s.id)) throw new ApiError('conflict', 'somebody else has accepted it already');
      const sessions = (await q.query('UPDATE auth_sessions SET revoked_at=$2, revoked_reason=$3 WHERE created_at < $1 AND revoked_at IS NULL RETURNING 1', [s.since, now, 'restored_from_backup'])).rows.length;
      const grants = (await q.query('UPDATE support_access_grants SET revoked_at=$1, revoked_by=$2 WHERE revoked_at IS NULL AND expires_at > $1 RETURNING 1', [now, p.userId])).rows.length;
      await audit(q, c, { tenantId: null, action: RECOVERY_ACCEPTED, category: 'config', targetType: 'recovery', targetId: s.id, role: 'platform_admin',
        detail: { backup: s.backup, backupTakenAt: s.backupTakenAt, restoredAt: s.since.toISOString(), oldDatabase: req.oldDatabase, listSha256: req.listSha256 ?? null, items: req.items, sessionsEnded: sessions, supportAccessEnded: grants, complete: false } });
      return { sessions, grants };
    });
    deps.recovery.forget();
    deps.alerts.alert('recovery.accepted', 'A system restored from a backup was accepted and is open to everybody again', { recoveryId: s.id });
    const open = RECOVERY_ITEM_KEYS.filter((k) => req.items[k].outcome === 'not_established');
    return c.json({ mode: 'normal', recoveryId: s.id, acceptedAt: now, sessionsEnded: ended.sessions, supportAccessEnded: ended.grants, notEstablished: open, notRecovered: NOT_RECOVERED });
  });
}
