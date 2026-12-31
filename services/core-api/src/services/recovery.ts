// Recovery mode: a system that was brought back from a backup lets nobody but platform administrators in, and starts no work, until one of them has said
// that access was reconciled (docs/58 §3). What was withdrawn after the backup is in force again in a restored copy.
//
// • The mark is a comment on the DATABASE itself, written by scripts/db-restore.sh before the first row is restored and by scripts/db-recovery-mode.sh for a
//   copy that a provider made. It is in no dump, it changes no table (so the copy can still be compared with the backup to the last row), and the login
//   of the application cannot remove it. A database that was never restored has no such comment, and nothing here applies to it.
// • It ends with an entry in the audit log that names the mark (`system.recovery.accepted`). That log cannot be altered, so the decision stays.
// • Phase `restoring`: the restoration has not come to its end. Then nobody is served, administrators neither.
// • What cannot be read is taken as "in recovery", never as "accepted".
import type { Db, Queryable } from '../db/db';
import { ApiError } from '../http/errors';

export interface Restoration { id: string; phase: 'restoring' | 'recovery'; /** Sessions from before belong to the lost system. */ since: Date; backup: string | null; backupTakenAt: string | null }
export interface RecoveryState extends Restoration { accepted: boolean }

const MARK = 'tropos-recovery ';
export const RECOVERY_ACCEPTED = 'system.recovery.accepted';
export const RECOVERY_MESSAGE = 'Tropos was restored from a backup and is being checked before it opens again. Only platform administrators can sign in until then. Nothing you do now is saved; what waits on your device stays there.';
export const RESTORING_MESSAGE = 'The restoration of this database has not come to its end. Nobody can use it: the operator has to finish it, or to restore into a new database.';

/** What the comment on a database says. Another comment, or none, is null. One of ours that cannot be read keeps everybody out. */
export function readMark(comment: string | null | undefined): Restoration | null {
  if (!comment?.startsWith(MARK)) return null;
  const text = (v: unknown) => (typeof v === 'string' && v ? v : null);
  try {
    const m = JSON.parse(comment.slice(MARK.length)) as Record<string, unknown>, since = new Date(String(m.since));
    if (typeof m.id === 'string' && /^rec_[0-9a-f]{8,40}$/.test(m.id) && !Number.isNaN(since.getTime()) && (m.phase === 'restoring' || m.phase === 'recovery'))
      return { id: m.id, phase: m.phase, since, backup: text(m.backup), backupTakenAt: text(m.taken) };
  } catch { /* cut off or altered */ }
  return { id: 'unreadable', phase: 'restoring', since: new Date(8.64e15), backup: null, backupTakenAt: null };
}

const KEEP_MS = 5_000;
export function createRecovery(db: Db) {
  let known: { at: number; state: RecoveryState | null } | null = null, asked: Promise<RecoveryState | null> | null = null;
  async function look(): Promise<RecoveryState | null> {
    // Accepted once is accepted for good: only another mark (another restoration) changes it.
    const mark = readMark((await db.query<{ note: string | null }>(`SELECT shobj_description(oid, 'pg_database') AS note FROM pg_database WHERE datname = current_database()`)).rows[0]?.note);
    if (!mark) return null;
    if (mark.phase === 'restoring') return { ...mark, accepted: false };
    if (known?.state?.accepted && known.state.id === mark.id) return known.state;
    return { ...mark, accepted: await db.sys((q) => wasAccepted(q, mark.id)) };
  }
  /** The last restoration of this database, accepted or not; null when there was none. */
  async function last(): Promise<RecoveryState | null> {
    if (known && performance.now() - known.at < KEEP_MS) return known.state;
    asked ??= look().then((state) => { known = { at: performance.now(), state }; return state; }).finally(() => { asked = null; });
    try { return await asked; } catch (e) { if (known) return known.state; throw e; } // the database is away: what was true stays true
  }
  return {
    last,
    /** Not null while ordinary people and background work have to wait. */
    async waiting(): Promise<RecoveryState | null> { const s = await last(); return s && !s.accepted ? s : null; },
    /** Ask the database again at the next question. */
    forget() { if (known) known.at = -KEEP_MS; },
  };
}
export type Recovery = ReturnType<typeof createRecovery>;

export async function wasAccepted(q: Queryable, id: string): Promise<boolean> {
  return (await q.query('SELECT 1 FROM audit_events WHERE action=$1 AND target_id=$2 LIMIT 1', [RECOVERY_ACCEPTED, id])).rows.length > 0;
}

export const refusal = (s: RecoveryState) => new ApiError('recovery_mode', s.phase === 'restoring' ? RESTORING_MESSAGE : RECOVERY_MESSAGE);
/** Before a session is given to somebody. */
export async function refuseUnlessAdministrator(recovery: Recovery, roles: string[]): Promise<void> {
  const s = await recovery.waiting();
  if (s && (s.phase === 'restoring' || !roles.includes('platform_admin'))) throw refusal(s);
}

/** What the person who accepts has to answer for, each by itself. The keys are also those of scripts/db-since.sh. */
export const RECOVERY_ITEMS = {
  withdrawn_consent: { title: 'Withdrawn consent', ask: 'Consent that somebody withdrew after the backup is in force again. End it once more.' },
  deactivated_accounts: { title: 'Deactivated accounts and ended roles', ask: 'Accounts that were deactivated or suspended, and roles that were taken away, are active again. Look at the platform administrators first.' },
  provider_relationships: { title: 'Changed service provider relationships', ask: 'Access of a service company that was ended or changed is in force again.' },
  revoked_invitations: { title: 'Revoked invitations', ask: 'Links of invitations that were revoked work again.' },
  technician_work: { title: 'Outstanding technician work', ask: 'What phones had sent after the backup is missing, and they do not send it again. Visits stand where the backup left them.' },
  lost_evidence: { title: 'Lost evidence', ask: 'Files that were uploaded after the backup are missing, and files that were deleted are back.' },
  sessions_after_backup: { title: 'Sessions created after the backup', ask: 'They ended with the lost system. Accepting ends those of the backup and every support access as well, so everybody signs in again.' },
  audit_history: { title: 'Audit history', ask: 'Entries of the audit log from after the backup are not in this database. Keep the list of the old one, or write down that there is none.' },
} as const;
export type RecoveryItem = keyof typeof RECOVERY_ITEMS;
export const RECOVERY_ITEM_KEYS = Object.keys(RECOVERY_ITEMS) as [RecoveryItem, ...RecoveryItem[]];
export const NOT_RECOVERED = 'What was done after the backup was not brought back by the restoration. It is known only as far as the old database could be read or a person has said it. Accepting does not say that it is complete.';
