// CSMS-independent OCPP-J normaliser (pure functions, no I/O).
//
// Any CSMS that can mirror the raw OCPP-J frames exchanged with a charger (CitrineOS subscriptions do exactly
// this) can feed Tropos. Message and field names follow the OCPP 1.6J and 2.0.1 JSON schemas, cross-checked
// against the types CitrineOS generates from those schemas (citrineos-core @ 4fd7599, 2026-10-21).
// Tropos never sends frames to a charger from here — this is the inbound, read side.

export type OcppVersion = '1.6' | '2.0.1';
export type Frame =
  | { kind: 'call'; id: string; action: string; payload: any }
  | { kind: 'result'; id: string; payload: any }
  | { kind: 'error'; id: string; code: string; description: string };

/** Parse an OCPP-J frame: [2,id,action,payload] | [3,id,payload] | [4,id,code,description,details]. */
export function parseFrame(raw: string): Frame | null {
  let a: unknown;
  try { a = JSON.parse(raw); } catch { return null; }
  if (!Array.isArray(a) || typeof a[1] !== 'string' || a[1].length === 0 || a[1].length > 36) return null;
  if (a[0] === 2 && typeof a[2] === 'string' && a[3] && typeof a[3] === 'object') return { kind: 'call', id: a[1], action: a[2], payload: a[3] };
  if (a[0] === 3 && a[2] && typeof a[2] === 'object') return { kind: 'result', id: a[1], payload: a[2] };
  if (a[0] === 4 && typeof a[2] === 'string') return { kind: 'error', id: a[1], code: a[2], description: String(a[3] ?? '') };
  return null;
}

export type ConnectorState = 'available' | 'occupied' | 'charging' | 'suspended' | 'finishing' | 'reserved' | 'unavailable' | 'faulted';

export type ChargerEvent =
  | { type: 'boot'; at: string; vendor: string | null; model: string | null; serial: string | null; firmware: string | null }
  | { type: 'heartbeat'; at: string }
  | { type: 'status'; at: string; connectorNo: number; state: ConnectorState; errorCode: string | null; vendorErrorCode: string | null; info: string | null }
  | { type: 'tx_started'; at: string; txId: string | null; pendingCallId?: string; connectorNo: number | null; meterStartWh: number | null; idTag: string | null; offline: boolean; seqNo: number | null }
  | { type: 'tx_meter'; at: string; txId: string; connectorNo: number | null; energyWh: number | null; powerW: number | null; socPct: number | null; offline: boolean; seqNo: number | null }
  | { type: 'tx_ended'; at: string; txId: string; meterStopWh: number | null; reason: string | null; offline: boolean; seqNo: number | null }
  | { type: 'tx_id_assigned'; callId: string; txId: string; accepted: boolean };

const STATUS_16: Record<string, ConnectorState> = { Available: 'available', Preparing: 'occupied', Charging: 'charging', SuspendedEVSE: 'suspended', SuspendedEV: 'suspended', Finishing: 'finishing', Reserved: 'reserved', Unavailable: 'unavailable', Faulted: 'faulted' };
const STATUS_201: Record<string, ConnectorState> = { Available: 'available', Occupied: 'occupied', Reserved: 'reserved', Unavailable: 'unavailable', Faulted: 'faulted' };

type Sampled = { value: string | number; measurand?: string | null; unit?: string | null; unitOfMeasure?: { unit?: string | null; multiplier?: number | null } | null; context?: string | null; phase?: string | null };

/** A register of the meter in Wh, as 1.6 sends it: a whole number. Anything else is no reading. `Number(null)` and `Number('')` are 0, and a missing reading must not be one. */
const register = (v: unknown): number | null => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? (Number.isFinite(Number(v)) ? Math.round(Number(v)) : null) : null);

/** Energy register (Wh), active import power (W) and SoC (%) from OCPP sampled values. Unknown units → null. */
export function readSamples(meterValue: { timestamp: string; sampledValue: Sampled[] }[] | null | undefined) {
  let energyWh: number | null = null, powerW: number | null = null, socPct: number | null = null, at: string | null = null;
  for (const mv of meterValue ?? []) {
    for (const sv of mv.sampledValue ?? []) {
      if (sv.phase) continue; // totals only
      const measurand = sv.measurand ?? 'Energy.Active.Import.Register';
      const unit = sv.unitOfMeasure?.unit ?? sv.unit ?? (measurand === 'SoC' ? 'Percent' : measurand.startsWith('Power') ? 'W' : 'Wh');
      const mult = 10 ** (sv.unitOfMeasure?.multiplier ?? 0);
      if (sv.value == null || String(sv.value).trim() === '') continue; // no value is no reading, and not 0
      const v = Number(sv.value) * mult;
      if (!Number.isFinite(v)) continue;
      if (measurand === 'Energy.Active.Import.Register') {
        const wh = unit === 'Wh' ? v : unit === 'kWh' ? v * 1000 : null;
        if (wh != null) { energyWh = Math.round(wh); at = mv.timestamp; }
      } else if (measurand === 'Power.Active.Import') {
        const w = unit === 'W' ? v : unit === 'kW' ? v * 1000 : null;
        if (w != null) powerW = Math.round(w);
      } else if (measurand === 'SoC' && unit === 'Percent') socPct = Math.max(0, Math.min(100, Math.round(v)));
    }
  }
  return { energyWh, powerW, socPct, at };
}

/** Normalise one frame. `pendingAction` is the action of the earlier Call with this id (needed for 1.6 StartTransaction results). */
export function normalise(version: OcppVersion, f: Frame, pendingAction?: string | null): ChargerEvent[] {
  if (f.kind === 'result') {
    if (version === '1.6' && pendingAction === 'StartTransaction' && f.payload.transactionId != null) {
      return [{ type: 'tx_id_assigned', callId: f.id, txId: String(f.payload.transactionId), accepted: f.payload.idTagInfo?.status === 'Accepted' }];
    }
    return [];
  }
  if (f.kind !== 'call') return [];
  const p = f.payload;
  switch (f.action) {
    case 'BootNotification':
      return version === '1.6'
        ? [{ type: 'boot', at: '', vendor: p.chargePointVendor ?? null, model: p.chargePointModel ?? null, serial: p.chargePointSerialNumber ?? p.chargeBoxSerialNumber ?? null, firmware: p.firmwareVersion ?? null }]
        : [{ type: 'boot', at: '', vendor: p.chargingStation?.vendorName ?? null, model: p.chargingStation?.model ?? null, serial: p.chargingStation?.serialNumber ?? null, firmware: p.chargingStation?.firmwareVersion ?? null }];
    case 'Heartbeat':
      return [{ type: 'heartbeat', at: '' }];
    case 'StatusNotification': {
      if (version === '1.6') {
        const st = STATUS_16[p.status as string];
        if (!st || p.connectorId === 0) return []; // connector 0 = whole charge point
        return [{ type: 'status', at: p.timestamp ?? '', connectorNo: Number(p.connectorId), state: st, errorCode: p.errorCode && p.errorCode !== 'NoError' ? p.errorCode : null, vendorErrorCode: p.vendorErrorCode ?? null, info: p.info ?? null }];
      }
      const st = STATUS_201[p.connectorStatus as string];
      return st ? [{ type: 'status', at: p.timestamp, connectorNo: Number(p.evseId), state: st, errorCode: null, vendorErrorCode: null, info: null }] : [];
    }
    case 'StartTransaction': // 1.6 — transaction id arrives in the CSMS's CallResult
      return [{ type: 'tx_started', at: p.timestamp, txId: null, pendingCallId: f.id, connectorNo: Number(p.connectorId), meterStartWh: register(p.meterStart), idTag: p.idTag ?? null, offline: false, seqNo: null }];
    case 'MeterValues': { // 1.6 (2.0.1 MeterValues are outside transactions)
      if (version !== '1.6' || p.transactionId == null) return [];
      const s = readSamples(p.meterValue);
      return [{ type: 'tx_meter', at: s.at ?? p.meterValue?.[0]?.timestamp ?? '', txId: String(p.transactionId), connectorNo: Number(p.connectorId), energyWh: s.energyWh, powerW: s.powerW, socPct: s.socPct, offline: false, seqNo: null }];
    }
    case 'StopTransaction':
      return [{ type: 'tx_ended', at: p.timestamp, txId: String(p.transactionId), meterStopWh: register(p.meterStop), reason: p.reason ?? null, offline: false, seqNo: null }];
    case 'TransactionEvent': { // 2.0.1
      const txId = String(p.transactionInfo?.transactionId ?? '');
      if (!txId) return [];
      const s = readSamples(p.meterValue);
      const offline = p.offline === true, seqNo = Number.isInteger(p.seqNo) ? p.seqNo : null;
      if (p.eventType === 'Started') {
        const out: ChargerEvent[] = [{ type: 'tx_started', at: p.timestamp, txId, connectorNo: p.evse?.id ?? null, meterStartWh: s.energyWh, idTag: p.idToken?.idToken ?? null, offline, seqNo }];
        return out;
      }
      if (p.eventType === 'Updated') return [{ type: 'tx_meter', at: p.timestamp, txId, connectorNo: p.evse?.id ?? null, energyWh: s.energyWh, powerW: s.powerW, socPct: s.socPct, offline, seqNo }];
      if (p.eventType === 'Ended') return [{ type: 'tx_ended', at: p.timestamp, txId, meterStopWh: s.energyWh, reason: p.transactionInfo?.stoppedReason ?? null, offline, seqNo }];
      return [];
    }
    default:
      return [];
  }
}

/** Deterministic OCPP id token for a Tropos session (fits 1.6 idTag CiString20). Mirrors the DB generated column. */
export async function sessionIdTag(sessionId: string): Promise<string> {
  const { createHash } = await import('node:crypto');
  return 'TR' + createHash('sha256').update(sessionId).digest('hex').slice(0, 18).toUpperCase();
}
