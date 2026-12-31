import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { siteMoney } from '../src/modules/reports';

let h: Awaited<ReturnType<typeof harness>>;
let fetchApp: (p: string, i?: RequestInit) => Promise<Response>;
beforeAll(async () => {
  h = await harness();
  const { createApp } = await import('../src/http/app');
  const app = createApp(h.deps, h.svc);
  fetchApp = async (p, i) => app.request(p, i);
});
afterAll(async () => { await h.close(); });
const get = async (as: string, path: string) => {
  const t = await h.token(as);
  const r = await fetchApp(path, { headers: { authorization: `Bearer ${t}` } });
  return { status: r.status, text: await r.text() };
};

describe('regional money (no hard-coded currency)', () => {
  it('statement rows take the currency of their sessions or territory and never sum mixed currencies', () => {
    expect(siteMoney({ gross: 1000, net: 870, ncur: 1, cur: 'BBD', tcur: 'XCD' }, ['gross', 'net'])).toEqual({ currency: 'BBD', mixedCurrency: false, gross: { amountMinor: 1000, currency: 'BBD' }, net: { amountMinor: 870, currency: 'BBD' } });
    expect(siteMoney({ gross: 0, ncur: 0, cur: null, tcur: 'TTD' }, ['gross'])).toEqual({ currency: 'TTD', mixedCurrency: false, gross: { amountMinor: 0, currency: 'TTD' } });
    expect(siteMoney({ gross: 5000, ncur: 2, cur: 'BBD', tcur: 'XCD' }, ['gross'])).toEqual({ currency: null, mixedCurrency: true, gross: null });
  });

  it('a new wallet takes the deployment\'s configured currency, not a literal', async () => {
    await h.deps.db.sys((q) => q.query(`UPDATE tenants SET currency='BBD' WHERE id='ten_public'`));
    try {
      const t = await h.token(U.synth1);
      const r = await fetchApp('/v1/wallet', { headers: { authorization: `Bearer ${t}` } });
      const w = await r.json() as any;
      // An existing wallet keeps its currency; only a wallet that does not exist yet follows the tenant.
      expect(['BBD', 'XCD']).toContain(w.balance.currency);
      if (w.balance.amountMinor === 0 && w.ledger.length === 0) expect(w.balance.currency).toBe('BBD');
    } finally {
      await h.deps.db.sys((q) => q.query(`UPDATE tenants SET currency='XCD' WHERE id='ten_public'`));
    }
  });

  it('the host statement CSV labels the currency column instead of assuming EC$', async () => {
    const r = await get(U.host, '/v1/reports/host-statement?format=csv');
    expect(r.status).toBe(200);
    const head = r.text.replace('﻿', '').split('\r\n')[0];
    expect(head).toBe('site_id,site,agreement,sessions,energy_kwh,currency,gross,net,vat,host_share_pct,host_share,amounts_complete');
    expect(head).not.toMatch(/xcd/i);
  });

  it('workflow 11: the site territory configuration drives the currency of its statement', async () => {
    const host = await get(U.host, '/v1/reports/host-statement?from=2020-01-01&to=2020-02-01');
    expect(host.status).toBe(200);
    const site = JSON.parse(host.text).sites[0];
    expect(site.currency).toBe('XCD');
    await h.deps.db.sys(async (q) => {
      await q.query(`INSERT INTO territories (code, name, currency, timezone, vat_rate_bps, emission_factor_id, status) VALUES ('ZZ','Test territory (fictional)','BBD','America/Barbados',0,'none','planned') ON CONFLICT DO NOTHING`);
      await q.query(`UPDATE sites SET territory='ZZ' WHERE id=$1`, [site.siteId]);
    });
    try {
      const after = JSON.parse((await get(U.host, '/v1/reports/host-statement?from=2020-01-01&to=2020-02-01')).text).sites.find((x: any) => x.siteId === site.siteId);
      expect(after.currency).toBe('BBD');
      expect(after.gross).toEqual({ amountMinor: 0, currency: 'BBD' });
    } finally {
      await h.deps.db.sys((q) => q.query(`UPDATE sites SET territory='GD' WHERE id=$1`, [site.siteId]));
    }
  });
});
