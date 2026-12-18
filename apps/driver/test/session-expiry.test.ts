// Phase 6.5: a 401 that the refresh token cannot fix ends the session for the whole app.
import { describe, expect, it } from 'vitest';
import { onSessionExpired, refreshOrExpire } from '../src/data/live';

describe('session expiry', () => {
  it('a rejected refresh notifies listeners; a successful or network-failed one does not', async () => {
    let n = 0; const off = onSessionExpired(() => { n++; });
    expect(await refreshOrExpire(async () => true)).toBe(true);
    expect(n).toBe(0);
    expect(await refreshOrExpire(async () => false)).toBe(false);
    expect(n).toBe(1);
    // A refresh that throws (no network) is neither a renewal nor an expiry: the driver stays signed in offline.
    expect(await refreshOrExpire(async () => { throw new Error('network'); })).toBe(false);
    expect(n).toBe(1);
    off();
    await refreshOrExpire(async () => false);
    expect(n).toBe(1);
  });
});
