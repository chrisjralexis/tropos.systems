import { describe, expect, it } from 'vitest';
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import { canonicalRequest, counterIntervals, decodeRegisters, keyFingerprint, Profile, TelemetryBatch, versionAtLeast, WRITE_FUNCTION_CODES } from '../src/index';

describe('counter intervals', () => {
  const at = (m: number) => new Date(Date.UTC(2026, 10, 20, 12, m)).toISOString();
  it('derives energy between real readings, in order, whatever the arrival order', () => {
    const r = counterIntervals([{ observedAt: at(10), value: 1002.5, quality: 'good' }, { observedAt: at(0), value: 1000, quality: 'good' }, { observedAt: at(5), value: 1001, quality: 'good' }]);
    expect(r).toEqual([{ from: at(0), to: at(5), kwh: 1, flag: 'ok' }, { from: at(5), to: at(10), kwh: 1.5, flag: 'ok' }]);
  });
  it('never counts a reset or rollover as generation, never fills a gap, never invents a value', () => {
    const r = counterIntervals([{ observedAt: at(0), value: 99999, quality: 'good' }, { observedAt: at(5), value: 3, quality: 'good' },
      { observedAt: at(10), value: null, quality: 'invalid' }, { observedAt: at(15), value: 5, quality: 'good' }], 60 * 60_000);
    expect(r.map((x) => [x.flag, x.kwh])).toEqual([['reset', null], ['invalid', null], ['invalid', null]]);
    expect(counterIntervals([{ observedAt: at(0), value: 1, quality: 'good' }, { observedAt: new Date(Date.UTC(2026, 10, 20, 18)).toISOString(), value: 9, quality: 'good' }])[0]!.flag).toBe('gap');
    expect(counterIntervals([{ observedAt: at(0), value: 1, quality: 'good' }])).toEqual([]);
  });
});

describe('register decoding', () => {
  it('decodes types, scale and word order; invalid markers become no value', () => {
    expect(decodeRegisters([0x0001, 0x86a0], { type: 'uint32', scale: 0.001, wordOrder: 'big', invalidRaw: [] }).value).toBe(100);
    expect(decodeRegisters([0x86a0, 0x0001], { type: 'uint32', scale: 0.001, wordOrder: 'little', invalidRaw: [] }).value).toBe(100);
    expect(decodeRegisters([0xffff], { type: 'int16', scale: 0.1, wordOrder: 'big', invalidRaw: [] }).value).toBe(-0.1);
    expect(decodeRegisters([0xffff], { type: 'uint16', scale: 1, wordOrder: 'big', invalidRaw: [0xffff] })).toMatchObject({ value: null, quality: 'invalid' });
  });
});

describe('profiles are read-only data', () => {
  it('a profile can only describe read function codes 3 and 4', () => {
    const base = { key: 'synthetic.inverter', version: 1, manufacturer: 'SYNTHETIC', model: 'SIM-1', firmware: null, verification: 'synthetic', sourceDocument: 'synthetic', minPollSeconds: 5,
      parameters: [{ name: 'ac_active_power', unit: 'kW', kind: 'instantaneous', functionCode: 3, register: 0, type: 'int32', scale: 0.001 }] };
    expect(Profile.safeParse(base).success).toBe(true);
    for (const fc of WRITE_FUNCTION_CODES) expect(Profile.safeParse({ ...base, parameters: [{ ...base.parameters[0], functionCode: fc }] }).success).toBe(false);
  });
});

describe('signing and messages', () => {
  it('a signature covers method, path, time, nonce and body; any change breaks it', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const c = canonicalRequest('POST', '/v1/edge/telemetry', '2026-11-20T12:00:00.000Z', 'n1', '{"a":1}');
    const sig = sign(null, Buffer.from(c), privateKey);
    expect(verify(null, Buffer.from(c), publicKey, sig)).toBe(true);
    expect(verify(null, Buffer.from(canonicalRequest('POST', '/v1/edge/telemetry', '2026-11-20T12:00:00.000Z', 'n1', '{"a":2}')), publicKey, sig)).toBe(false);
    expect(keyFingerprint(publicKey.export({ type: 'spki', format: 'der' }))).toMatch(/^([0-9A-F]{4}-){7}[0-9A-F]{4}$/);
  });
  it('batches are bounded; versions compare numerically', () => {
    const obs = { equipment: 'd', parameter: 'ac_active_power', value: 1, unit: 'kW', observedAt: '2026-11-20T12:00:00Z', collectedAt: '2026-11-20T12:00:00Z', profile: 'p@1', quality: 'good' };
    const b = { protocol: 1, agent: { version: '0.1.0' }, configRevision: 1, batch: { id: 'batch_0001', sequence: 1, createdAt: '2026-11-20T12:00:00Z' }, observations: Array(2001).fill(obs) };
    expect(TelemetryBatch.safeParse(b).success).toBe(false);
    expect(versionAtLeast('0.10.0', '0.9.9')).toBe(true);
    expect(versionAtLeast('0.1.0-alpha.1', '0.1.0')).toBe(true);
    expect(versionAtLeast('0.0.9', '0.1.0')).toBe(false);
  });
});
