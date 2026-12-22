// Tropos Edge protocol 1 (ADR-0010; docs/98 §4). One definition of every message between an Edge gateway and Tropos
// Core, so the agent and the server cannot drift apart. Read-only acquisition: nothing here can describe a command,
// a setpoint or a write to equipment.
import { createHash } from 'node:crypto';
import { z } from 'zod';

export const EDGE_PROTOCOL = 1;
export const SUPPORTED_PROTOCOLS = [1, 1] as const; // inclusive range
export const MIN_AGENT_VERSION = '0.1.0';
export const MAX_BATCH_OBSERVATIONS = 2000;
/** Limit of a whole signed request body, in UTF-8 bytes. A batch must respect BOTH this and MAX_BATCH_OBSERVATIONS. */
export const MAX_BATCH_BYTES = 256 * 1024;
/** Room kept for the message around the observations (protocol, agent, batch identity). */
export const BATCH_ENVELOPE_BYTES = 2 * 1024;
export const CLOCK_SKEW_MS = 10 * 60_000;
/** Older than this, an observation is accepted but flagged stale (it was buffered through an outage). */
export const STALE_AFTER_MS = 6 * 3_600_000;
/** Signed requests must be this fresh; their nonce is remembered at least this long. */
export const SIGNATURE_WINDOW_MS = 5 * 60_000;

// ── Equipment profiles: versioned data, never code (ADR-0010 §6) ──
export const PROFILE_VERIFICATION = ['synthetic', 'documentation_reviewed', 'bench_tested', 'field_validated', 'approved_commercial'] as const;
export type ProfileVerification = (typeof PROFILE_VERIFICATION)[number];
export const REGISTER_TYPES = ['uint16', 'int16', 'uint32', 'int32', 'float32'] as const;
/** Modbus function codes the agent may use: read coils, read discrete inputs, read holding, read input registers. */
export const READ_FUNCTION_CODES = [1, 2, 3, 4] as const;
/** Write function codes. Refused by the agent and by profile validation; listed so tests can prove it. */
export const WRITE_FUNCTION_CODES = [5, 6, 15, 16, 22, 23] as const;

export const ProfileParameter = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]{1,63}$/),
  unit: z.string().min(1).max(16),
  /** instantaneous (e.g. kW now) or cumulative (an energy counter). Never aggregated together. */
  kind: z.enum(['instantaneous', 'cumulative', 'state']),
  functionCode: z.union([z.literal(3), z.literal(4)]),
  register: z.number().int().min(0).max(65535),
  type: z.enum(REGISTER_TYPES),
  scale: z.number().finite().positive(),
  wordOrder: z.enum(['big', 'little']).default('big'),
  /** Raw values meaning "not available" (e.g. 0xFFFF). Reported as quality "invalid", never as a number. */
  invalidRaw: z.array(z.number()).default([]),
});
export type ProfileParameter = z.infer<typeof ProfileParameter>;
export const Profile = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_.-]{1,63}$/),
  version: z.number().int().positive(),
  manufacturer: z.string().min(1),
  model: z.string().min(1),
  firmware: z.string().nullable(),
  verification: z.enum(PROFILE_VERIFICATION),
  sourceDocument: z.string().min(1),
  minPollSeconds: z.number().int().min(1),
  parameters: z.array(ProfileParameter).min(1).max(200),
});
export type Profile = z.infer<typeof Profile>;
export const profileRef = (p: { key: string; version: number }) => `${p.key}@${p.version}`;

// ── Configuration pulled by an approved gateway (no command channel exists) ──
export const GatewayConfig = z.object({
  protocol: z.literal(EDGE_PROTOCOL),
  gatewayId: z.string(),
  configRevision: z.number().int().nonnegative(),
  pollSeconds: z.number().int().min(5).max(3600),
  mappings: z.array(z.object({
    equipment: z.string(), profile: z.string(), host: z.string(), port: z.number().int().min(1).max(65535), unitId: z.number().int().min(0).max(255),
  })),
  profiles: z.record(z.string(), Profile),
});
export type GatewayConfig = z.infer<typeof GatewayConfig>;

// ── Telemetry protocol 1 ──
export const QUALITY = ['good', 'invalid', 'uncertain', 'comm_error'] as const;
export const Observation = z.object({
  equipment: z.string().min(1).max(64),
  parameter: z.string().regex(/^[a-z][a-z0-9_]{1,63}$/),
  value: z.number().finite().nullable(),
  unit: z.string().min(1).max(16),
  observedAt: z.iso.datetime({ offset: true }),
  collectedAt: z.iso.datetime({ offset: true }),
  profile: z.string().max(80),
  quality: z.enum(QUALITY),
  raw: z.record(z.string(), z.unknown()).optional(),
});
export type Observation = z.infer<typeof Observation>;
export const TelemetryBatch = z.object({
  protocol: z.number().int(),
  agent: z.object({ version: z.string().max(32), hardware: z.string().max(64).optional(), os: z.string().max(64).optional() }),
  configRevision: z.number().int().nonnegative(),
  batch: z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/), sequence: z.number().int().nonnegative(), createdAt: z.iso.datetime({ offset: true }) }),
  observations: z.array(Observation).max(MAX_BATCH_OBSERVATIONS),
});
export type TelemetryBatch = z.infer<typeof TelemetryBatch>;
const count = z.number().int().nonnegative();
export const TelemetryAck = z.object({
  batchId: z.string(), sequence: count, accepted: count, duplicates: count,
  rejected: z.array(z.object({ index: count, reason: z.string() })), stale: count, replayed: z.boolean().optional(),
});
export type TelemetryAck = z.infer<typeof TelemetryAck>;
/**
 * The gateway deletes its only copy of a batch on the strength of an acknowledgement, so the acknowledgement must
 * account for that batch exactly: same id and sequence, and every observation accepted, duplicate or rejected (once).
 * Anything else (an intermediary's 200, a truncated body, another batch) is not an acknowledgement; the data is kept.
 */
export function verifyAck(body: unknown, sent: { id: string; sequence: number; count: number }): { ok: true; ack: TelemetryAck } | { ok: false; reason: string } {
  const p = TelemetryAck.safeParse(body);
  if (!p.success) return { ok: false, reason: 'not a telemetry acknowledgement' };
  const a = p.data;
  if (a.batchId !== sent.id || a.sequence !== sent.sequence) return { ok: false, reason: 'acknowledgement names another batch' };
  if (new Set(a.rejected.map((r) => r.index)).size !== a.rejected.length || a.rejected.some((r) => r.index >= sent.count)) return { ok: false, reason: 'acknowledgement rejects observations that were not sent' };
  if (a.accepted + a.duplicates + a.rejected.length !== sent.count || a.stale > a.accepted) return { ok: false, reason: 'acknowledgement does not account for every observation' };
  return { ok: true, ack: a };
}

const REPORT_ID = /^[A-Za-z0-9_-]{16,64}$/;
export const Health = z.object({
  protocol: z.number().int(),
  agent: z.object({ version: z.string().max(32) }),
  configRevision: z.number().int().nonnegative(),
  queueDepth: z.number().int().nonnegative(),
  oldestUnacknowledgedAt: z.iso.datetime({ offset: true }).nullable(),
  diskFreeBytes: z.number().int().nonnegative().nullable(),
  /** Observations evicted because local storage was full (counted, never silent), since the last report. */
  dataLoss: z.array(z.object({
    /** Stable id of this loss record on the gateway: a report repeated after a lost response is recorded once. */
    id: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
    from: z.iso.datetime({ offset: true }), to: z.iso.datetime({ offset: true }), observations: z.number().int().positive(), reason: z.enum(['queue_full', 'disk_full', 'corrupt']) })).max(100),
  /** Observations Tropos Core refused as a request; kept on the gateway, not sent again until it restarts. */
  refusedObservations: z.number().int().nonnegative().optional(),
  /** The gateway's local queue file was damaged and replaced. `recovered` readings were saved; how many were lost is unknown. */
  queueDamage: z.object({ at: z.iso.datetime({ offset: true }), recovered: z.number().int().nonnegative() }).optional(),
  polls: z.array(z.object({ equipment: z.string(), ok: z.boolean(), at: z.iso.datetime({ offset: true }), error: z.string().max(200).optional() })).max(500),
  /** New for every report. Its return in the receipt shows that the answer belongs to this report (C.10.2). */
  reportId: z.string().regex(REPORT_ID).optional(),
});
export type Health = z.infer<typeof Health>;

/** Tropos Core's receipt for one health report: every incident in it, each stored now or known already (C.10.2). */
const Kept = z.enum(['recorded', 'already_recorded']);
export const HealthReceipt = z.object({
  gatewayId: z.string(), reportId: z.string(),
  dataLoss: z.array(z.object({ id: z.string(), state: Kept })).max(100),
  queueDamage: z.object({ at: z.string(), state: Kept }).nullable(),
});
export type HealthReceipt = z.infer<typeof HealthReceipt>;
export const HealthAck = z.object({ received: z.literal(true), dataLossRecorded: z.number().int().nonnegative(), receipt: HealthReceipt });

/**
 * The gateway forgets an incident (lost readings, a damaged queue) on the strength of this answer, so the answer must
 * name this gateway, this report and exactly the incidents sent, each once. Anything else, such as an intermediary's
 * 200, a truncated body, or the answer to another report, is not an acknowledgement: everything stays and is sent again.
 */
export function verifyHealthAck(body: unknown, sent: { gatewayId: string; reportId: string; lossIds: string[]; damageAt: string | null }): { ok: true; receipt: HealthReceipt } | { ok: false; reason: string } {
  const p = HealthAck.safeParse(body);
  if (!p.success) return { ok: false, reason: 'not a health receipt' };
  const r = p.data.receipt, ids = new Set(r.dataLoss.map((l) => l.id));
  if (r.gatewayId !== sent.gatewayId || r.reportId !== sent.reportId) return { ok: false, reason: 'receipt names another gateway or report' };
  if (ids.size !== r.dataLoss.length || ids.size !== sent.lossIds.length || !sent.lossIds.every((id) => ids.has(id))) return { ok: false, reason: 'receipt does not account for every incident' };
  if ((r.queueDamage?.at ?? null) !== sent.damageAt) return { ok: false, reason: 'receipt does not account for the damaged queue' };
  if (r.dataLoss.filter((l) => l.state === 'recorded').length !== p.data.dataLossRecorded) return { ok: false, reason: 'receipt contradicts itself' };
  return { ok: true, receipt: r };
}

export function versionAtLeast(v: string, min: string): boolean {
  const p = (s: string) => s.split(/[-+]/)[0]!.split('.').map((x) => Number(x) || 0);
  const a = p(v), b = p(min);
  for (let i = 0; i < 3; i++) { if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0); }
  return true;
}

// ── Request signing (Ed25519) ──
// Each gateway request carries its gateway id, a timestamp, a single-use nonce and an Ed25519 signature over the
// canonical string below. The server verifies against the APPROVED public key of that gateway, rejects anything outside
// the time window, and remembers nonces, so a captured request cannot be replayed.
export const SIGNATURE_HEADERS = { gateway: 'x-tropos-gateway', timestamp: 'x-tropos-timestamp', nonce: 'x-tropos-nonce', signature: 'x-tropos-signature' } as const;
export const sha256Hex = (b: string | Uint8Array) => createHash('sha256').update(b).digest('hex');
export function canonicalRequest(method: string, path: string, timestamp: string, nonce: string, body: string | Uint8Array): string {
  return ['TROPOS-EDGE-1', method.toUpperCase(), path, timestamp, nonce, sha256Hex(body)].join('\n');
}
/** Fingerprint shown on the gateway and in Energy so an administrator can compare before approving. */
export function keyFingerprint(spkiDer: Uint8Array): string {
  const h = sha256Hex(spkiDer).toUpperCase();
  return h.slice(0, 32).match(/.{4}/g)!.join('-');
}

// ── Cumulative counters → interval energy (ADR-0010 §3, §8) ──
export type CounterReading = { observedAt: string; value: number | null; quality: string };
export type CounterInterval = { from: string; to: string; kwh: number | null; flag: 'ok' | 'reset' | 'gap' | 'invalid' };
/**
 * Energy between consecutive counter readings. A decrease is a reset or rollover: flagged, never counted as generation.
 * A gap longer than `maxGapMs` is reported, not filled. Invalid readings produce no value. Nothing is fabricated: an
 * interval exists only between two real readings.
 */
export function counterIntervals(readings: CounterReading[], maxGapMs = 2 * 3_600_000): CounterInterval[] {
  const r = readings.filter((x) => x.quality !== 'comm_error').slice().sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
  const out: CounterInterval[] = [];
  for (let i = 1; i < r.length; i++) {
    const a = r[i - 1]!, b = r[i]!;
    if (a.observedAt === b.observedAt) continue;
    if (a.value == null || b.value == null || a.quality === 'invalid' || b.quality === 'invalid') { out.push({ from: a.observedAt, to: b.observedAt, kwh: null, flag: 'invalid' }); continue; }
    if (Date.parse(b.observedAt) - Date.parse(a.observedAt) > maxGapMs) { out.push({ from: a.observedAt, to: b.observedAt, kwh: null, flag: 'gap' }); continue; }
    const d = b.value - a.value;
    out.push(d < 0 ? { from: a.observedAt, to: b.observedAt, kwh: null, flag: 'reset' } : { from: a.observedAt, to: b.observedAt, kwh: Math.round(d * 1e4) / 1e4, flag: 'ok' });
  }
  return out;
}

// ── Register decoding (used by the agent; pure so it is testable without equipment) ──
export function decodeRegisters(words: number[], p: Pick<ProfileParameter, 'type' | 'scale' | 'wordOrder' | 'invalidRaw'>): { value: number | null; raw: number; quality: 'good' | 'invalid' } {
  const two = p.type === 'uint16' || p.type === 'int16' ? 1 : 2;
  if (words.length < two) throw new Error('not enough registers');
  const w = two === 2 && p.wordOrder === 'little' ? [words[1]!, words[0]!] : words.slice(0, two);
  const buf = Buffer.alloc(two * 2);
  w.forEach((x, i) => buf.writeUInt16BE(x & 0xffff, i * 2));
  const raw = p.type === 'uint16' ? buf.readUInt16BE(0) : p.type === 'int16' ? buf.readInt16BE(0) : p.type === 'uint32' ? buf.readUInt32BE(0) : p.type === 'int32' ? buf.readInt32BE(0) : buf.readFloatBE(0);
  if (p.invalidRaw.includes(raw) || !Number.isFinite(raw)) return { value: null, raw, quality: 'invalid' };
  return { value: Math.round(raw * p.scale * 1e6) / 1e6, raw, quality: 'good' };
}
export const registerCount = (type: (typeof REGISTER_TYPES)[number]) => (type === 'uint16' || type === 'int16' ? 1 : 2);
export * from './diagnostics';
