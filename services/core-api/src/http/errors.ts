// The errors Core answers with: one code, one status, one sentence for a person.
import type { ErrorCode } from '@tropos/shared';

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400, unauthenticated: 401, forbidden: 403, not_found: 404, conflict: 409,
  unprocessable: 422, rate_limited: 429, upstream_unavailable: 503, internal: 500,
  // An external side effect may have happened but was not confirmed: never retry automatically (Phase 6 WS3).
  outcome_unknown: 502,
  // Restored from a backup and not yet accepted (docs/58 §3).
  recovery_mode: 503,
};

export class ApiError extends Error {
  constructor(public code: ErrorCode, message: string, public details?: unknown) { super(message); }
  get status() { return STATUS[this.code]; }
}

/** C.10.8: a part that Core needs does not answer. A person gets 503, which part it is and how long to wait, instead of "internal error". */
export class PartAway extends Error {
  constructor(public part: 'database' | 'storage', reason: string, cause?: unknown) { super(`${part} does not answer: ${reason}`, { cause }); this.name = 'PartAway'; }
  get forPeople() {
    return this.part === 'database' ? 'Tropos cannot reach its database at the moment. Try again in a minute. If you were saving something, look first whether it arrived.'
      : 'Tropos cannot reach its file storage at the moment. The file was not stored or opened; nothing else is affected. Try again in a few minutes.';
  }
}

/**
 * C.10.8A: a value that passed the checks of an endpoint and that the database cannot take: the year 0, a capacity that rounds to zero, equipment
 * that does not exist (or an empty choice from a form). Nothing was stored, and the person can correct it, so it is not "internal error". The error
 * is reported all the same: it shows which endpoint should have said it better.
 */
export function refusedByDatabase(code: string | undefined): string | null {
  if (code === '23503') return 'the request refers to something that does not exist, or no longer: choose the equipment, person or record again. Nothing was stored';
  if (['22003', '22007', '22008', '22009', '22P02', '23514'].includes(code ?? '')) return 'a date or a number in the request is outside what can be stored. Nothing was stored';
  return null;
}

export const notFound = (what = 'resource') => new ApiError('not_found', `${what} not found`);
// Deliberately identical to not_found for cross-tenant ids, so existence is not disclosed.
export const forbidden = (msg = 'not permitted') => new ApiError('forbidden', msg);
