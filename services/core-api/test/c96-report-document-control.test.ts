// C.9.6 §9 (C.9.6.2 wording): every ad-hoc report preview states that it is not a controlled report (not reviewed,
// approved or issued) and
// never carries a signature or certification. Kinds: performance, annual, maintenance, inspection.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('report document control (C.9.6)', () => {
  it.each(['performance', 'annual', 'maintenance', 'inspection'])('%s report preview is labelled uncontrolled, with no signature', async (kind) => {
    const app = (await import('../src/http/app')).createApp(h.deps, h.svc);
    const r = await app.request(`/v1/energy/sites/esite_harbour_cold/report?format=html&kind=${kind}`, { headers: { authorization: `Bearer ${await h.token(U.energyMgr)}` } });
    expect(r.status).toBe(200);
    const html = await r.text();
    expect(html).toContain('Document control');
    expect(html).toMatch(/Preview — generated from current data; not a controlled report, not reviewed, approved or issued/);
    expect(html).toMatch(/adds no signature/);
    expect(html).not.toMatch(/signed by|digitally signed|certified by/i);
  });
});
