// Signed HTTPS client for Tropos Core (outbound only). Every request carries the gateway id, a timestamp, a single-use
// nonce and an Ed25519 signature over method, path, time, nonce and body hash (packages/edge-protocol).
import { randomBytes } from 'node:crypto';
import { canonicalRequest, SIGNATURE_HEADERS as H } from '@tropos/edge-protocol';
import { signBytes, type Identity } from './identity';

export class HttpStatusError extends Error { constructor(public status: number, public body: unknown) { super(`HTTP ${status}`); } }
export class NetworkError extends Error {}

export async function signedFetch<T>(id: Identity, method: 'GET' | 'POST', p: string, payload?: unknown, timeoutMs = 20_000): Promise<T> {
  if (!id.api || !id.gatewayId) throw new Error('the gateway is not enrolled');
  const raw = payload === undefined ? '' : JSON.stringify(payload);
  const ts = new Date().toISOString(), nonce = randomBytes(16).toString('hex');
  const url = new URL(p, id.api);
  const path = url.pathname;
  let r: Response;
  try {
    r = await fetch(url, { method, redirect: 'error', signal: AbortSignal.timeout(timeoutMs), headers: { 'content-type': 'application/json', [H.gateway]: id.gatewayId, [H.timestamp]: ts, [H.nonce]: nonce,
      [H.signature]: signBytes(id, canonicalRequest(method, path, ts, nonce, raw)) }, body: method === 'GET' ? undefined : raw });
  } catch (e) { throw new NetworkError(e instanceof Error ? e.message : String(e)); }
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new HttpStatusError(r.status, body);
  return body as T;
}
