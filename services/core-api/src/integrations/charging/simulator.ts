// Deterministic OCPP-1.6-like simulator. SIMULATION ONLY — never connects to hardware.
// Timeline (wall-clock, scaled by `speed` for energy only):
//   0 s  requested → authorising (RemoteStartTransaction accepted)
//   2 s  handshake (StatusNotification Preparing)
//   5 s  charging (StartTransaction + MeterValues)
import type { ChargingAdapter, ChargerRef, ChargingEvent, CommandResult } from './types';
import { STALE_AFTER_S } from '@tropos/shared';

export const SIM_TIMING = { handshakeAfterMs: 2_000, chargingAfterMs: 5_000 };
/** The simulated vehicle is full after this much. It stays plugged in and draws nothing, as a real one does. Without it a
 *  session left open for a quarter of an hour showed 750 kWh (C.10.6). */
export const SIM_FULL_WH = 60_000;

export function isOffline(ref: ChargerRef, now = new Date()): boolean {
  if (ref.connectorStatus === 'offline' || ref.connectorStatus === 'planned') return true;
  if (!ref.lastSeenAt) return true;
  return now.getTime() - Date.parse(ref.lastSeenAt) > STALE_AFTER_S.chargerStatus * 1000;
}

export function createChargingSimulator(opts: { speed?: number; now?: () => Date } = {}): ChargingAdapter {
  const speed = opts.speed ?? 60; // 1 s wall clock = 1 min of charging energy
  const clock = opts.now ?? (() => new Date());
  return {
    key: 'sim.ocpp16',
    simulated: true,
    async remoteStart(ref): Promise<CommandResult> {
      if (isOffline(ref, clock())) return { state: 'timeout', detail: `${ref.ocppId} did not respond (offline / no heartbeat)` };
      if (ref.connectorStatus === 'faulted') return { state: 'rejected', detail: `Connector ${ref.connectorNo} reports Faulted` };
      if (ref.connectorStatus === 'inuse') return { state: 'rejected', detail: `Connector ${ref.connectorNo} is occupied` };
      return { state: 'accepted', detail: 'RemoteStartTransaction accepted (simulated)' };
    },
    async remoteStop(ref): Promise<CommandResult> {
      if (isOffline(ref, clock())) return { state: 'timeout', detail: 'Charger unreachable — session will be reconciled when it reconnects' };
      return { state: 'accepted', detail: 'RemoteStopTransaction accepted (simulated)' };
    },
    async command(ref, command): Promise<CommandResult> {
      if (isOffline(ref, clock()) && command !== 'change_availability') return { state: 'timeout', detail: `${ref.ocppId} is offline — command not delivered` };
      return { state: 'accepted', detail: `${command} accepted (simulated)` };
    },
    pollEvents(s, ref, now): ChargingEvent[] {
      const ev: ChargingEvent[] = [];
      const t0 = Date.parse(s.requestedAt);
      const el = now.getTime() - t0;
      const at = (ms: number) => new Date(t0 + ms).toISOString();
      if (s.state === 'authorising' && el >= SIM_TIMING.handshakeAfterMs) ev.push({ type: 'status', state: 'handshake', at: at(SIM_TIMING.handshakeAfterMs) });
      if ((s.state === 'authorising' || s.state === 'handshake') && el >= SIM_TIMING.chargingAfterMs) {
        ev.push({ type: 'transaction_started', meterStartWh: 1_000_000 + (t0 % 900_000), at: at(SIM_TIMING.chargingAfterMs) });
        ev.push({ type: 'status', state: 'charging', at: at(SIM_TIMING.chargingAfterMs) });
      }
      const charging = s.state === 'charging' || ev.some((e) => e.type === 'status' && e.state === 'charging');
      if (charging) {
        const startWh = s.meterStartWh ?? 1_000_000 + (t0 % 900_000);
        const startMs = s.startedAt ? Date.parse(s.startedAt) : t0 + SIM_TIMING.chargingAfterMs;
        const endMs = s.stopRequestedAt ? Math.min(now.getTime(), Date.parse(s.stopRequestedAt)) : now.getTime();
        const powerW = Math.round(Math.min(ref.powerKw, ref.mode === 'DC' ? 50 : 7.2) * 1000);
        const wh = Math.min(SIM_FULL_WH, Math.round((powerW * Math.max(0, endMs - startMs) * speed) / 3_600_000));
        ev.push({ type: 'meter', energyWh: startWh + wh, powerW: s.stopRequestedAt || wh === SIM_FULL_WH ? 0 : powerW, socPct: null, at: new Date(endMs).toISOString() });
        if (s.stopRequestedAt) ev.push({ type: 'transaction_stopped', meterStopWh: startWh + wh, at: new Date(endMs).toISOString(), reason: 'remote' });
      }
      return ev;
    },
  };
}
