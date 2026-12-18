import { describe, expect, it } from 'vitest';
import { formatMoney, priceSession } from '../src/index';

const tariff = {
  id: 'trf_c2_golden', currency: 'XCD' as const, energyPriceMinorPerKwh: 175,
  idleFeeMinorPerMin: 25, idleGraceMin: 10, sessionFeeMinor: 100,
  taxRate: 0.125, effectiveFrom: '2026-01-01T00:00:00Z', effectiveTo: null,
};

describe('C.2 independent synthetic XCD pricing examples, not a tax-compliance claim', () => {
  it('uses Wh differences, whole idle minutes and inclusive tax with independently worked totals', () => {
    // 12.345 × 175 → 2160 cents; (floor(12.7) - 10) × 25 → 50;
    // plus 100 → 2310 gross; round(2310 × 8/9) → 2053 net; remainder 257 tax.
    const p = priceSession(tariff, 120000, 132345, 12.7);
    expect([p.energyKwh, p.energy.amountMinor, p.idle.amountMinor, p.gross.amountMinor, p.net.amountMinor, p.tax.amountMinor])
      .toEqual([12.345, 2160, 50, 2310, 2053, 257]);
    expect(formatMoney(p.gross)).toContain('23.10');
    expect(p.gross.currency).toBe('XCD');
  });
  it('distinguishes an explicitly free tariff from missing data', () => {
    const p = priceSession({ ...tariff, energyPriceMinorPerKwh: 0, sessionFeeMinor: 0 }, 0, 10000, 0);
    expect([p.gross.amountMinor, p.net.amountMinor, p.tax.amountMinor]).toEqual([0, 0, 0]);
  });
  it('rejects reversed or fractional meter counters', () => {
    expect(() => priceSession(tariff, 100, 99)).toThrow();
    expect(() => priceSession(tariff, 0, 1.5)).toThrow();
  });
});
