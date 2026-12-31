// Field work in Energy: what the dispatch, review, exception and delegation panels share.
import type { DelegationActivity } from '@tropos/shared';
import type { Tone } from '@tropos/ui-web';
import { failureText, TroposApiError } from '@tropos/api-client';
import { REPEAT_IT, UNANSWERED } from './unanswered';

export type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
export type Toast = (m: string, tone?: string) => void;
export type Tenant = { id: string; name: string; role: string };
export type People = Record<string, string>;
export type Visit = { id: string; tenantId: string; organisation: string | null; energySiteId: string; siteName: string | null; workOrderId: string; workOrder: { title: string | null; state: string | null }; providerTenantId: string | null; provider: string | null;
  delegationInForce: boolean | null; activity: DelegationActivity; title: string; instructions: string | null; state: string; assigneeUserId: string | null; scheduledStart: string | null; submittedAt: string | null; reviewNote: string | null; version: number;
  can: { work: boolean; dispatch: boolean; cancel: boolean; review: boolean } };

export const words = (s: string) => s.replace(/_/g, ' ');
export const Words = (s: string) => words(s).replace(/^./, (c) => c.toUpperCase());
export const STATE_TONE: Record<string, Tone> = { planned: 'neutral', assigned: 'info', accepted: 'info', in_progress: 'brand', paused: 'warn', submitted: 'pending', changes_requested: 'warn', verified: 'ok', closed: 'neutral', cancelled: 'neutral',
  proposed: 'pending', active: 'ok', scheduled: 'info', expired: 'neutral', declined: 'neutral', revoked: 'danger' };
/** A colleague's name; for another organisation's person, the organisation they work for (the API gives no name). */
export const personOf = (v: Pick<Visit, 'assigneeUserId' | 'provider'>, people: People) => (v.assigneeUserId ? people[v.assigneeUserId] ?? (v.provider ? `${v.provider} staff` : 'A person outside your organisation') : null);

/** What Tropos Core refused is said in its own words; that it is away is said as everywhere else (stage 5). */
export const refused = (status: number, body: any): Error => (status < 500 && body?.error?.message ? new Error(body.error.message) : new Error(failureText(new TroposApiError(status, body?.error?.code ?? 'internal', `Not accepted (${status}).`, body?.error?.correlationId))));

export async function api<T>(fetcher: Fetcher, method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const r = await fetcher(path, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw refused(r.status, j);
  return j as T;
}
export const failure = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** The same for a form that is sent with `oncePerForm`. */
export const failureOfForm = (e: unknown) => (failure(e) === UNANSWERED ? REPEAT_IT : failure(e));
