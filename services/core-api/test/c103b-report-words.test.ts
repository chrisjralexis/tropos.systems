// B55 (C.10.3B): the words of customer reports, as approved by the owner on 22 December 2026, and an alarm's own dates.
import { describe, expect, it } from 'vitest';
import { computePerformance, KPI_METHODS } from '@tropos/shared';
import { reportCsv, reportHtml, RENDERER_VERSION, type ReportInput } from '../src/services/energy-report';
import { commissioningReportHtml, type CommissioningReportInput } from '../src/services/commissioning-report';
import { alarmTimes, dateBasis, day, integration, methodText, month, stamp, words } from '../src/services/report-words';

const TZ = 'America/Grenada';
const kpisOf = (over: Partial<Parameters<typeof computePerformance>[0]> = {}) => computePerformance({
  dcKwp: 100, days: 1, refYieldPerDay: 4.5, timeZone: TZ, intervals: [], inverterCount: 1, batteryUsableKwh: null, inverterFaults: [], faultsWatched: true, alarmSource: 'measured', alarms: [],
  tariffs: { importMinorPerKwh: 100, exportMinorPerKwh: 50, confirmed: false }, emissionFactorKgPerKwh: 0.6, periodEnd: Date.parse('2026-11-02T04:00:00Z'), ...over });
/** 1 generated + 0.2 imported = 1.1 used + 0.1 exported. (It said 1 used; since stage 1 readings that contradict each other give no savings.) */
const interval = (i: number, over = {}) => ({ t: Date.parse('2026-11-01T04:00:00Z') + i * 900_000, gen: 1, cons: 1.1, imp: 0.2, exp: 0.1, bch: null, bdis: null, poa: null, source: 'measured' as const, missing: false, ...over });
const report = (over: Partial<ReportInput> = {}): ReportInput => ({
  kind: 'performance', dataBasis: 'measured', timezone: TZ, showMoney: true, daily: [{ day: '2026-11-01', generationKwh: 96, consumptionKwh: 96, complete: true }], alarms: [], workOrders: [], recommendation: null, generatedAt: '2026-12-22T04:36:00.000Z',
  site: { id: 'esite_x', name: 'Site X', portfolio: 'Harbour Foods', segment: 'industrial', parish: 'St. George', dcKwp: 100, lifecycle: 'operating', commissionedOn: '2023-08-02', period: { from: '2026-11-01T04:00:00.000Z', to: '2026-11-02T04:00:00.000Z' },
    provenance: { generation: 'measured', consumption: 'measured', gridImport: 'measured', gridExport: 'measured' }, dataCompleteness: 1, generationKwh: 96, consumptionKwh: 96, gridImportKwh: 19, gridExportKwh: 10, emissionFactorId: 'ef-gd-1',
    estimatedSavings: { amountMinor: 1568090, currency: 'XCD' }, performanceRatio: null, selfConsumption: null, selfSufficiency: null, expectedKwh: 450, avoidedKgCo2: 58,
    devices: [{ id: 'edev_inv', kind: 'inverter', manufacturer: 'Example', model: 'INV-50', adapter: 'none', integrationStatus: 'no_telemetry' }, { id: 'edev_pv', kind: 'pv_array', manufacturer: 'Example', model: 'P580', adapter: 'none', integrationStatus: 'pending_authorisation' }] } as unknown as ReportInput['site'], ...over });

describe('an alarm in a report (C103B-01)', () => {
  // Raised at 21:00 on 6 November in Grenada, which is 7 November in UTC, and cleared on 12 November.
  const alarm = { severity: 'major', message: 'Inverter offline', raisedAt: '2026-11-07T01:00:00.000Z', clearedAt: '2026-11-12T12:00:00.000Z' };
  it('shows the day it was raised and the day it was cleared, at the facility', () => {
    const html = reportHtml(report({ kind: 'maintenance', alarms: [alarm, { ...alarm, message: 'Low output', clearedAt: null }] }));
    expect(html).toContain('<td>Alarm · Major</td><td>Inverter offline</td><td>Raised 6 Nov 2026, cleared 12 Nov 2026</td>');
    expect(html).toContain('<td>Low output</td><td>Raised 6 Nov 2026, still open</td>');
    expect(html).not.toMatch(/7 Nov 2026|2026-11-07/);
  });
  it('follows the time zone of the facility', () => expect(alarmTimes(alarm, 'UTC')).toBe('Raised 7 Nov 2026, cleared 12 Nov 2026'));
});

describe('dates and codes', () => {
  it('are written for a reader', () => {
    expect([day('2026-11-01'), day(null), month('2026-09'), stamp('2026-12-22T04:36:10.000Z'), stamp(null)]).toEqual(['1 Nov 2026', '—', 'Sep 2026', '22 Dec 2026, 04:36 UTC', '—']);
    expect(['no_telemetry', 'not_connected', 'pending_authorisation', 'active', 'error', 'revoked', 'simulated'].map(integration)).toEqual(['No data connection', 'Not connected', 'Waiting for authorisation', 'Connected', 'Connection error', 'Access withdrawn', 'Simulated']);
    expect(['in_progress', 'open', 'done', 'pq_voltage', 'pq_harmonics', 'pq_flicker', 'work_ordered', 'pv_array', 'ev_charger', 'industrial', 'thermal_drone'].map(words)).toEqual(['In progress', 'Open', 'Done', 'Voltage quality', 'Harmonics', 'Flicker', 'Work order raised', 'PV array', 'EV charger', 'Industrial', 'Thermal drone']);
  });
  it('an in-service date that only one person stated is never called confirmed by two', () => {
    expect([dateBasis('commissioning_record'), dateBasis('legacy_attested'), dateBasis('legacy_unverified'), dateBasis('legacy_attested', true)]).toEqual(['accepted commissioning record', 'confirmed later by two people', 'date not verified', 'single-person attestation']);
    const html = (basis: CommissioningReportInput['basis']) => commissioningReportHtml({ kind: 'commissioning', clientName: null, generatedAt: '2026-12-22T04:36:00.000Z', basis, record: null, legacy: null, corrections: [], history: [],
      site: { id: 'x', name: 'X', portfolio: 'P', parish: 'St. George', dcKwp: 30, acKw: null, recordKind: 'client', lifecycle: 'operating', commissionedOn: '2021-03-04', commissioningBasis: 'legacy_attested', targetCommissioningOn: null, devices: [] } });
    expect(html('legacy_attested')).toContain('in service from 4 Mar 2021 (confirmed later by two people)');
    expect(html('legacy_single_person')).toContain('in service from 4 Mar 2021 (single-person attestation)');
    expect(html('legacy_single_person')).not.toMatch(/two people|migration/);
  });
});

describe('how an indicator is explained', () => {
  const text = (k: ReturnType<typeof kpisOf>) => Object.fromEntries(k.map((x) => [x.id, methodText(x, k)]));
  it('uses the approved sentences', () => {
    const t = text(kpisOf({ intervals: Array.from({ length: 45 }, (_, i) => interval(i + 24)), alarms: [{ severity: 'major', raisedAt: 0, clearedAt: 144 * 3_600_000 }] }));
    expect(t.generation).toBe('Sum of the complete 15-minute readings. Based on 47% of the period; missing readings are not counted as zero.');
    expect(t.performance_ratio).toBe('Not shown: needs measured plane-of-array irradiance for the whole period.');
    expect(t.estimated_savings).toBe('Solar energy used on site × import tariff, plus exported energy × export credit. Covers 45 of the 48 quarter hours between 06:00 and 18:00. What is missing is not in this figure. Site tariffs are placeholders until confirmed.');
    expect(t.fault_history).toBe('Alarms raised: 0 critical, 1 major, 0 minor, 0 information. Average time to clear: 144 hours.');
    expect(t.battery_cycles).toBe('Not shown: no battery data was received.');
    expect(t.plant_availability).toMatch(/irradiance threshold\. Needs reporting for at least 95% of daylight intervals \(has 94%\)\.$/);
  });
  it('confirmed tariffs carry no remark, and cents are never mentioned beside an amount in dollars', () => {
    expect(text(kpisOf({ intervals: Array.from({ length: 48 }, (_, i) => interval(i + 24)), tariffs: { importMinorPerKwh: 1, exportMinorPerKwh: 1, confirmed: true } })).estimated_savings).toBe('Solar energy used on site × import tariff, plus exported energy × export credit.');
  });
  it('says which battery fact is missing, and only when it is known', () => {
    const cycles = (over: object, cap: number | null) => text(kpisOf({ intervals: Array.from({ length: 96 }, (_, i) => interval(i, over)), batteryUsableKwh: cap })).battery_cycles;
    expect(cycles({ bch: 1, bdis: 1 }, null)).toBe('Not shown: battery capacity is not recorded.');
    expect(cycles({ bch: 1 }, 10)).toBe('Not shown: no battery discharge data was received, or the battery capacity is not recorded.');
    expect(cycles({ bch: 1, bdis: 1 }, 10)).toBe('Energy discharged divided by usable capacity.');
  });
  it('has a sentence for every indicator and every note: no codes, no lower-case start, no missing full stop', () => {
    const full = (o: object) => Array.from({ length: 96 }, (_, i) => interval(i, o));
    const cases = [kpisOf(), kpisOf({ inverterCount: 0 }), kpisOf({ refYieldPerDay: 0, intervals: full({ exp: null }) }), kpisOf({ intervals: full({ poa: 0.02, bch: 1, bdis: 1 }), batteryUsableKwh: 5 }), kpisOf({ intervals: full({ bdis: 1 }) }), kpisOf({ intervals: [interval(0)] }), kpisOf({ intervals: [interval(50, { gen: null })] })];
    for (const k of cases) { expect(k.map((x) => x.id)).toEqual(expect.arrayContaining(KPI_METHODS.map((m) => m.id).filter((id) => id !== 'system_savings' || k.some((x) => x.id === 'battery_round_trip' && x.note !== 'no battery data')))); // the second amount only with a battery
      for (const [id, t] of Object.entries(text(k))) { expect(t, id).toMatch(/^[A-Z(].*\.$/s); expect(t, id).not.toMatch(/[a-z]_[a-z]|minor currency|\d %|Σ|\. [a-z]/); } }
  });
});

describe('a whole report', () => {
  it('has no stored code, no 2026-11-01 and no equipment id; the CSV keeps all of them', () => {
    const r = report({ kpis: kpisOf({ intervals: Array.from({ length: 96 }, (_, i) => interval(i)) }), kind: 'annual', monthly: [{ month: '2026-11', generationKwh: 96, completeness: 1 }],
      workOrders: [{ kind: 'power_quality', title: 'Check', state: 'in_progress', dueOn: '2026-11-20', findings: null }],
      warranty: [{ deviceId: 'edev_inv', status: 'submitted', manufacturerRef: null, faultDescription: 'Fan noise' }],
      inspections: [{ id: 'i', kind: 'thermal_drone', title: 'Roof survey', performedOn: '2026-11-03', standard: null, status: 'closed', validityNote: null, irradianceWm2: null,
        findings: [{ defectClass: 'pq_voltage', severity: 'major', equipmentRef: 'INV-1', location: null, observation: 'High', deltaTC: null, recommendation: 'Check', status: 'work_ordered', workOrderId: null, evidence: false }] }] });
    const text = reportHtml(r).replace(/<style>.*?<\/style>/s, '').replace(/<[^>]+>/g, ' ');
    expect(text).not.toMatch(/\b20\d\d-\d\d|edev_|[a-z]+_[a-z]+|pq voltage/);
    for (const s of ['Reporting period 1 Nov 2026 to 1 Nov 2026 inclusive', 'generated 22 Dec 2026, 00:36 (UTC−4)', 'commissioned 2 Aug 2023', 'Industrial', 'Nov 2026', 'PV array', 'No data connection', 'Waiting for authorisation', 'In progress · due 20 Nov 2026', 'Inverter · Example INV-50', 'Thermal drone · 3 Nov 2026 · Closed', 'Voltage quality at INV-1', 'Work order raised'])
      expect(text, s).toContain(s);
    expect(text).toMatch(/not available\s+means there was not enough data, and nothing was substituted/);
    const csv = reportCsv(r);
    expect(csv).toContain('2026-11-01,96.000,96.000,yes'); expect(csv).toContain('minor currency units; site tariffs are placeholders until confirmed'); expect(csv).toContain('period_first_day,2026-11-01');
  });
  it('comes from a new renderer version: a report approved in the earlier wording goes back for review', () => expect(RENDERER_VERSION).toBe('tropos.energy.report/3.2'));
});
