import { describe, expect, it } from 'vitest';
import { assessEligibility, toStoredTelemetry, type TelematicsReading } from '../src/integrations/vehicle/types';

const now = new Date('2026-11-20T15:00:00Z');
const full: TelematicsReading = { vehicleRef: 'v1', observedAt: '2026-11-20T14:58:00Z', socPct: 64, rangeKm: 212, charging: false, pluggedIn: true, odometerKm: 18234.4, available: true, location: { lat: 12.04567, lng: -61.75123 } };

describe('telematics contract', () => {
  it('keeps only consented channels and coarsens location', () => {
    const s = toStoredTelemetry(full, ['soc', 'charge_state'], now)!;
    expect(s).toMatchObject({ soc_pct: 64, charging: false, plugged_in: true, range_km: null, odometer_km: null, lat: null, lng: null });
    const l = toStoredTelemetry(full, ['soc', 'location', 'odometer'], now)!;
    expect(l).toMatchObject({ lat: 12.05, lng: -61.75, odometer_km: 18234.4 });
  });
  it('never fabricates: unreported or impossible values stay null; stale and future readings are refused', () => {
    const s = toStoredTelemetry({ ...full, socPct: null, rangeKm: -5, odometerKm: Number.NaN }, ['soc', 'range', 'odometer'], now)!;
    expect(s).toMatchObject({ soc_pct: null, range_km: null, odometer_km: null });
    expect(toStoredTelemetry({ ...full, socPct: 140 }, ['soc'], now)!.soc_pct).toBeNull();
    expect(toStoredTelemetry({ ...full, observedAt: '2026-11-20T16:00:00Z' }, ['soc'], now)).toBeNull();
    expect(toStoredTelemetry({ ...full, observedAt: '2026-11-01T00:00:00Z' }, ['soc'], now)).toBeNull();
    expect(toStoredTelemetry({ ...full, observedAt: 'yesterday' }, ['soc'], now)).toBeNull();
  });
  it('eligibility triage is conservative', () => {
    expect(assessEligibility({ make: 'Hyundai', model: 'Kona', year: 2022, sourceMarket: 'jp', oemAppWorksInGrenada: false, hasObdPort: true, fleet: false }).outcome).toBe('manual_only');
    expect(assessEligibility({ make: 'BYD', model: 'Atto 3', year: 2024, sourceMarket: 'caribbean_dealer', oemAppWorksInGrenada: true, hasObdPort: true, fleet: false }).outcome).toBe('eligible_oem');
    expect(assessEligibility({ make: 'Nissan', model: 'Leaf', year: 2019, sourceMarket: 'unknown', oemAppWorksInGrenada: null, hasObdPort: true, fleet: true }).outcome).toBe('eligible_obd');
    expect(assessEligibility({ make: 'MG', model: 'ZS EV', year: 2023, sourceMarket: 'unknown', oemAppWorksInGrenada: null, hasObdPort: null, fleet: false }).outcome).toBe('needs_vin_check');
  });
});
