import { describe, expect, it } from 'vitest';
import {
  can, canTransition, convertForDisplay, formatMoney, freshness, isCompatible, money, performanceRatio, priceSession, PERMISSIONS, ROLES, ROLE_PERMISSIONS,
  solarDays, solarUse, splitInclusiveTax, sumIntervals, tariffFromDecimal, toMinor, underperformance, VENDORS, avoidedTransportKg, emissionFactor, haversineKm,
} from '../src';
import { CHARGING_SITES, TENANTS, USERS, VEHICLES, ENERGY_SITES } from '../src/fixtures';
import { GRENADA_PARISHES } from '../src/geo';

describe('money', () => {
  it('rounds to minor units half-up without float drift', () => {
    expect(toMinor(1.005)).toBe(101);
    expect(toMinor(71.04)).toBe(7104);
    expect(toMinor(-2.5)).toBe(-250);
    expect(() => money(1.5)).toThrow();
  });
  it('splits VAT-inclusive totals exactly', () => {
    for (let g = 1; g < 5000; g += 37) {
      const s = splitInclusiveTax(money(g), 0.15);
      expect(s.net.amountMinor + s.tax.amountMinor).toBe(g);
    }
    expect(splitInclusiveTax(money(7104), 0.15).tax.amountMinor).toBe(927);
  });
  it('display conversion never changes settlement currency', () => {
    expect(convertForDisplay(money(270), 'USD')).toEqual(money(100, 'USD'));
    expect(formatMoney(money(7104))).toBe('EC$ 71.04');
    expect(formatMoney(money(5672237))).toBe('EC$ 56,722.37');
    expect(formatMoney(money(-150))).toBe('−EC$ 1.50');
  });
});

describe('pricing', () => {
  const t = tariffFromDecimal('trf', 1.85, 0.5);
  it('prices from integer meter readings', () => {
    const p = priceSession(t, 1_000_000, 1_038_400);
    expect(p.energyKwh).toBeCloseTo(38.4);
    expect(p.gross.amountMinor).toBe(7104); // matches Driver history TX-90412: 38.4 kWh → EC$ 71.04
    expect(p.net.amountMinor + p.tax.amountMinor).toBe(p.gross.amountMinor);
  });
  it('applies idle fee only after grace', () => {
    expect(priceSession(t, 0, 10_000, 10).idle.amountMinor).toBe(0);
    expect(priceSession(t, 0, 10_000, 14).idle.amountMinor).toBe(200);
  });
  it('rejects bad meter data', () => {
    expect(() => priceSession(t, 10, 5)).toThrow();
    expect(() => priceSession(t, 0.5, 5)).toThrow();
  });
});

describe('state machines', () => {
  it('session lifecycle', () => {
    expect(canTransition('requested', 'authorising')).toBe(true);
    expect(canTransition('authorising', 'handshake')).toBe(true);
    expect(canTransition('handshake', 'charging')).toBe(true);
    expect(canTransition('charging', 'completed')).toBe(false); // must pass through finishing
    expect(canTransition('completed', 'charging')).toBe(false);
    expect(canTransition('failed', 'authorising')).toBe(false);
  });
  it('connector compatibility', () => {
    expect(isCompatible('CCS2', 'CCS2')).toBe(true);
    expect(isCompatible('CCS2', 'Type 2')).toBe(true);
    expect(isCompatible('CCS2', 'CHAdeMO')).toBe(false);
    expect(isCompatible('CHAdeMO+Type2', 'CHAdeMO')).toBe(true);
  });
});

describe('provenance', () => {
  const now = new Date('2026-11-20T12:00:00Z');
  it('classifies freshness', () => {
    expect(freshness(null, 60, now)).toBe('unavailable');
    expect(freshness('2026-11-20T11:59:30Z', 60, now)).toBe('live');
    expect(freshness('2026-11-20T11:00:00Z', 60, now)).toBe('stale');
    expect(freshness('garbage', 60, now)).toBe('unavailable');
  });
});

describe('energy metrics', () => {
  const t = sumIntervals([
    { start: 'a', generationKwh: 10, consumptionKwh: 8, gridImportKwh: 1, gridExportKwh: 3, batteryChargeKwh: 0, batteryDischargeKwh: 0, poaIrradiationKwhM2: 1 },
    { start: 'b', generationKwh: 0, consumptionKwh: 4, gridImportKwh: 4, gridExportKwh: 0, batteryChargeKwh: 0, batteryDischargeKwh: 0, poaIrradiationKwhM2: 0 },
  ]);
  /** Quarter hours of [generation, consumption, import, export], all of them that are expected. */
  const use = (q: [number, number, number, number][]) => solarUse(solarDays(q.map(([gen, cons, imp, exp]) => ({ day: 'd', night: false, gen, cons, imp, exp, bch: null, bdis: null })), false), { battery: false, expected: { quarters: q.length, daylight: q.length } });
  it('self-consumption and the solar share of the consumption', () => {
    expect([t.generationKwh, t.consumptionKwh, t.gridImportKwh, t.gridExportKwh]).toEqual([10, 12, 5, 3]);
    const u = use([[10, 8, 1, 3], [0, 4, 4, 0]]); // the two intervals above
    expect(u.selfConsumption).toMatchObject({ value: expect.closeTo(0.7, 9) }); expect(u.solarShare).toMatchObject({ value: expect.closeTo(7 / 12, 9) });
  });
  it('PR is null without irradiance — never estimated', () => {
    expect(performanceRatio(100, 10, null)).toBeNull();
    expect(performanceRatio(80, 10, 10)).toBeCloseTo(0.8);
    const noIrr = sumIntervals([{ start: 'a', generationKwh: 1, consumptionKwh: 1, gridImportKwh: 0, gridExportKwh: 0, batteryChargeKwh: null, batteryDischargeKwh: null, poaIrradiationKwhM2: null }]);
    expect(noIrr.poaIrradiationKwhM2).toBeNull();
  });
  it('zero denominators return null', () => {
    expect(use([]).selfConsumption).toMatchObject({ reason: 'no_readings' }); expect(use([[0, 4, 4, 0]]).selfConsumption).toMatchObject({ reason: 'no_generation' });
  });
  it('underperformance prefers irradiance-adjusted basis', () => {
    expect(underperformance(70, 100, 0.6)?.severity).toBe('investigate');
    expect(underperformance(85, 100, null)?.basis).toBe('expected-yield');
    expect(underperformance(85, 100, null)?.severity).toBe('watch');
  });
  it('avoided emissions are non-negative and cite a factor', () => {
    const f = emissionFactor('gd-grid-cm-2014');
    expect(() => emissionFactor('lc-grid-unknown')).toThrow(/unknown/); // no default: a territory without a factor has none (stage 5)
    expect(f.status).toBe('verify');
    expect(avoidedTransportKg(100, 6, 8, f)).toBeGreaterThan(0);
    expect(avoidedTransportKg(100, 0.1, 1, f)).toBe(0);
  });
});

describe('RBAC', () => {
  it('every role permission is a known permission', () => {
    for (const r of ROLES) for (const p of ROLE_PERMISSIONS[r]) expect(PERMISSIONS).toContain(p);
  });
  it('energy control is granted to no one', () => {
    for (const r of ROLES) expect(can(r, 'energy.control')).toBe(false);
  });
  it('aggregate roles have no access to personal records', () => {
    for (const r of ['gov_analyst', 'utility_analyst'] as const) {
      for (const p of ['sessions.read', 'vehicles.read', 'telemetry.vehicle.read', 'audit.read'] as const) expect(can(r, p)).toBe(false);
    }
  });
});

describe('fixtures integrity', () => {
  it('22 charging sites with unique ids and coordinates inside the Grenada state', () => {
    expect(CHARGING_SITES.length).toBe(22);
    expect(new Set(CHARGING_SITES.map((s) => s.id)).size).toBe(22);
    for (const s of CHARGING_SITES) {
      expect(s.lat).toBeGreaterThan(11.95); expect(s.lat).toBeLessThan(12.56);
      expect(s.lng).toBeGreaterThan(-61.82); expect(s.lng).toBeLessThan(-61.35);
      expect(s.connectors.length).toBeGreaterThan(0);
    }
  });
  it('parish values are canonical (reporting groups by parish)', () => {
    for (const s of [...CHARGING_SITES, ...ENERGY_SITES]) expect(GRENADA_PARISHES as readonly string[]).toContain(s.parish);
  });
  it('all synthetic emails use the reserved example.invalid domain', () => {
    for (const u of USERS) expect(u.email.endsWith('@example.invalid')).toBe(true);
  });
  it('memberships and vehicles reference existing tenants', () => {
    const ids = new Set(TENANTS.map((t) => t.id));
    for (const u of USERS) for (const m of u.memberships) expect(ids.has(m.tenantId)).toBe(true);
    for (const v of VEHICLES) expect(ids.has(v.tenantId)).toBe(true);
    for (const e of ENERGY_SITES) expect(ids.has(e.tenantId)).toBe(true);
  });
  it('every fixture device adapter is in the vendor register (or none)', () => {
    const keys = new Set(VENDORS.map((v) => v.key));
    for (const e of ENERGY_SITES) for (const d of e.devices) expect(d.adapter === 'none' || keys.has(d.adapter)).toBe(true);
  });
  it('haversine sanity: Grand Anse → MBIA ≈ 3.4 km', () => {
    expect(haversineKm({ lat: 12.022, lng: -61.7606 }, { lat: 12.0042, lng: -61.7854 })).toBeCloseTo(3.33, 1);
  });
});
