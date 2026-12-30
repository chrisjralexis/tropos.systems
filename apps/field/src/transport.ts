// The network side of the offline store. Every request ends: on a weak phone signal a request can stay open for ever, and
// it would hold the one sync this device may run at a time. A request that did not finish decided nothing, so the work
// stays queued and is sent again under the same id (the server applies each id once).
import { TroposApiError } from '@tropos/api-client';
import { InvalidAnswer, Offline, Refused, SignInNeeded, type Transport } from './offline';

export const SYNC_TIMEOUT_MS = 45_000;
/** Time for a file: a minute, plus what it takes at 20 KB/s (a poor mobile connection). 15 MB is about 14 minutes. */
export const uploadTimeoutMs = (bytes: number) => 60_000 + Math.ceil(bytes / 20);

export function createTransport(o: { api: string; bearer: () => Promise<string | null>; fetch?: typeof fetch; timeoutSignal?: (ms: number) => AbortSignal }): Transport {
  const send = o.fetch ?? ((...a) => fetch(...a)), limit = o.timeoutSignal ?? ((ms) => AbortSignal.timeout(ms));
  /** Status and body together: an answer that stops half way is no answer. */
  const request = async (url: string, ms: number, init: RequestInit) => {
    let r: Response, body: any = null;
    try {
      const signal = limit(ms);
      r = await send(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${await o.bearer()}` }, signal });
      const text = await r.text();
      try { body = JSON.parse(text); } catch { /* not JSON: judged by the caller */ }
    } catch { throw new Offline('offline'); }
    // Answers that decide nothing about the work itself: it stays queued on this device.
    if (r.status === 401) throw new SignInNeeded('sign in again');
    if (r.status >= 500 || r.status === 429 || r.status === 408 || r.status === 425) throw new Offline(`Tropos Core is busy (${r.status})`);
    return { ok: r.ok, status: r.status, body };
  };
  return {
    async sync(operations) {
      const r = await request(`${o.api}/v1/field/sync`, SYNC_TIMEOUT_MS, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ protocol: 1, operations }) });
      // With its status, so that the page says what happened (a role that has ended) and not that something in it went wrong.
      if (!r.ok) throw new TroposApiError(r.status, r.body?.error?.code ?? 'bad_request', r.body?.error?.message ?? `sync refused (${r.status})`, r.body?.error?.correlationId);
      if (r.body?.protocol !== 1) throw new InvalidAnswer('Tropos Core did not confirm the changes. Nothing was removed from this device.');
      return r.body.results;
    },
    async upload(op) {
      const kind = op.contentType === 'application/pdf' ? 'inspection_report' : 'photo';
      const r = await request(`${o.api}/v1/documents/upload?ownerType=service_visit&ownerId=${encodeURIComponent(op.visitId)}&kind=${kind}`, uploadTimeoutMs(op.file.size), { method: 'POST',
        headers: { 'content-type': op.contentType, 'x-filename': encodeURIComponent(op.filename), 'idempotency-key': op.opId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 128) }, body: op.file });
      if (!r.ok) throw new Refused(r.body?.error?.message ?? `upload refused (${r.status})`, r.status);
      return { id: r.body?.id };
    },
  };
}
