import { describe, expect, it } from 'vitest';
import { ADAPTERS } from '../src/integrations/energy/vendors';

// Truth: one local day at 15-min resolution (AST = UTC−4), with a 1-hour data gap.
const DAY = Date.parse('2026-11-18T04:00:00Z');
const truth = Array.from({ length: 96 }, (_, i) => {
  const h = i / 4;
  const gen = h < 6 || h >= 18.25 ? 0 : Math.round(25 * Math.sin((Math.PI * (h - 6)) / 12.25) ** 1.25 * 10_000) / 10_000;
  return { t: DAY + i * 900_000, genKwh: i >= 44 && i < 48 ? null : gen };
});
const truthTotal = truth.reduce((a, p) => a + (p.genKwh ?? 0), 0);

describe('vendor adapters: simulate → normalise round trip', () => {
  for (const a of ADAPTERS) {
    it(`${a.key} reproduces energy, timestamps and gaps`, () => {
      const payload = JSON.parse(JSON.stringify(a.simulate(truth, { tzOffsetH: -4, sourceRef: 'SIM' }))); // must survive JSON transport
      const rows = a.normalise(payload, { tzOffsetH: -4 });
      const total = rows.reduce((s, r) => s + (r.generationKwh ?? 0), 0);
      expect(rows.length).toBeGreaterThanOrEqual(90);
      for (const r of rows) expect(r.intervalStart).toMatch(/:(00|15|30|45):00\.000Z$/);
      expect(rows[0]!.intervalStart >= new Date(DAY).toISOString()).toBe(true);
      // Hourly (Huawei) and integer-Wh vendors lose resolution; totals must still agree within 1 %.
      const missing = rows.filter((r) => r.quality === 'missing').length;
      expect(missing).toBeGreaterThan(0);
      const comparable = truth.filter((p) => rows.some((r) => r.quality !== 'missing' && Date.parse(r.intervalStart) === p.t)).reduce((s, p) => s + (p.genKwh ?? 0), 0);
      expect(Math.abs(total - comparable) / comparable).toBeLessThan(0.01);
      expect(total).toBeLessThanOrEqual(truthTotal + 0.01);
    });
    it(`${a.key} rejects malformed payloads`, () => {
      expect(() => a.normalise(null, { tzOffsetH: -4 })).toThrow();
    });
  }
  it('counter-based adapters never produce negative energy after a meter reset', () => {
    const deye = ADAPTERS.find((x) => x.key === 'deye.cloud')!;
    const p = deye.simulate(truth.slice(30, 40), { tzOffsetH: -4, sourceRef: 'x' }) as any;
    p.dataList[5].itemList[0].value = '0.0'; // reset
    const rows = deye.normalise(p, { tzOffsetH: -4 });
    expect(rows.every((r) => r.generationKwh == null || r.generationKwh >= 0)).toBe(true);
    expect(rows.some((r) => r.quality === 'missing')).toBe(true);
  });
  it('local-time vendors are converted to UTC (SolarEdge 10:00 AST = 14:00Z)', () => {
    const se = ADAPTERS.find((x) => x.key === 'solaredge.monitoring')!;
    const rows = se.normalise({ energy: { timeUnit: 'QUARTER_OF_AN_HOUR', unit: 'Wh', values: [{ date: '2026-11-18 10:00:00', value: 500 }] } }, { tzOffsetH: -4 });
    expect(rows[0]).toEqual({ intervalStart: '2026-11-18T14:00:00.000Z', generationKwh: 0.5, quality: 'good' });
  });
});

it('keeps hourly totals in both Huawei paths at storage precision', async () => {
  const { normaliseHourly } = await import('../src/integrations/energy/huawei');
  const payload = { success: true, data: [{ collectTime: DAY, dataItemMap: { inverter_power: '1.001' } }] };
  const adapter = ADAPTERS.find(a => a.key === 'huawei.fusionsolar')!;
  const totals = [normaliseHourly(payload, 10), adapter.normalise(payload, { tzOffsetH: -4 })].map(rows =>
    rows.reduce((sum, r) => sum + Math.round(r.generationKwh! * 10000), 0));
  expect(totals).toEqual([10010, 10010]);
});
