// Phase 6.6: how the client reports failed requests. A corrupted body is an "invalid response", never "cannot reach"
// and never an empty result; Retry-After is kept; failureText gives one plain description per failure kind.
import { describe, expect, it } from 'vitest';
import { createTroposClient, failureText, TroposApiError } from '../src/index';

const client = (res: () => Response | Promise<Response>) => createTroposClient({ baseUrl: 'https://api.example.invalid', fetch: (async () => res()) as typeof fetch });
const fail = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e as TroposApiError; } throw new Error('expected a failure'); };
const err = (status: number, code: string, headers: Record<string, string> = {}) => () => new Response(JSON.stringify({ error: { code, message: `server says ${code}`, correlationId: 'corr-1234567890' } }), { status, headers: { 'content-type': 'application/json', ...headers } });

describe('Phase 6.6: client failure reporting', () => {
  it('a truncated JSON body is an invalid_response error with the status, not a SyntaxError', async () => {
    const e = await fail(client(() => new Response('{"data": [ {"id": ', { status: 200, headers: { 'content-type': 'application/json' } })).request('GET', '/v1/x'));
    expect(e).toBeInstanceOf(TroposApiError);
    expect(e.code).toBe('invalid_response');
    expect(e.status).toBe(200);
    expect(failureText(e)).toMatch(/could not be read/);
    expect(failureText(e)).not.toMatch(/could not be reached/);
  });

  it('keeps Retry-After from a 429 and tells the person how long to wait', async () => {
    const e = await fail(client(err(429, 'rate_limited', { 'retry-after': '30' })).request('GET', '/v1/x'));
    expect(e.retryAfterSeconds).toBe(30);
    expect(failureText(e)).toBe('Too many requests. Wait 30 seconds, then try again.');
  });

  it('an HTML error page from a proxy is reported by status, not shown as markup', async () => {
    const e = await fail(client(() => new Response('<html>Bad gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } })).request('GET', '/v1/x'));
    expect(e.status).toBe(502);
    expect(failureText(e)).toMatch(/^Tropos Core is temporarily unavailable\./);
    expect(failureText(e)).not.toMatch(/html/i);
  });

  it('one description per kind, with the support reference where the server gave one', async () => {
    const t = async (s: number, c: string) => failureText(await fail(client(err(s, c)).request('GET', '/v1/x')));
    expect(await t(403, 'forbidden')).toBe('Your account does not have access to this (ref corr-123).');
    expect(await t(404, 'not_found')).toBe('Not found, or not shared with your account (ref corr-123).');
    expect(await t(409, 'conflict')).toMatch(/^This changed while you were working/);
    expect(await t(500, 'internal')).toBe('Tropos Core is temporarily unavailable. Wait a moment, then try again. (ref corr-123)');
    expect(await t(503, 'capability_disabled')).toBe('This function is not enabled in this deployment.'); // not "try again"
    expect(await t(400, 'invalid_request')).toBe('server says invalid_request (ref corr-123)'); // validation messages are specific; shown as sent
    expect(failureText(await fail(client(() => { throw new TypeError('offline'); }).request('GET', '/v1/x')))).toMatch(/could not be reached/);
    expect(failureText(new Error('bug'))).toMatch(/Reload/);
  });
});
