import type { ErrorCode } from '@tropos/shared';

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400, unauthenticated: 401, forbidden: 403, not_found: 404, conflict: 409,
  unprocessable: 422, rate_limited: 429, upstream_unavailable: 503, internal: 500,
  // An external side effect may have happened but was not confirmed: never retry automatically (Phase 6 WS3).
  outcome_unknown: 502,
};

export class ApiError extends Error {
  constructor(public code: ErrorCode, message: string, public details?: unknown) { super(message); }
  get status() { return STATUS[this.code]; }
}

export const notFound = (what = 'resource') => new ApiError('not_found', `${what} not found`);
// Deliberately identical to not_found for cross-tenant ids, so existence is not disclosed.
export const forbidden = (msg = 'not permitted') => new ApiError('forbidden', msg);
