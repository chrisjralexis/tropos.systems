// Charging adapter contract. A real integration (CitrineOS / managed CPMS /
// own OCPP gateway) implements the same interface; its inbound events are
// pushed through ChargingService.applyEvent just like simulator events.
import type { CommandType } from '@tropos/shared';

export interface ChargerRef { chargerId: string; ocppId: string; connectorNo: number; lastSeenAt: string | null; connectorStatus: string; powerKw: number; mode: 'AC' | 'DC' }

export type ChargingEvent =
  | { type: 'status'; state: 'handshake' | 'charging' | 'suspended'; at: string }
  | { type: 'transaction_started'; meterStartWh: number; at: string }
  | { type: 'meter'; energyWh: number; powerW: number; socPct: number | null; at: string }
  | { type: 'transaction_stopped'; meterStopWh: number; at: string; reason: 'remote' | 'ev' | 'fault' | 'comms_lost' };

export interface CommandResult { state: 'accepted' | 'rejected' | 'timeout'; detail: string; /** Dispatched to the CSMS; the station's response arrives later (callback). */ awaitingStation?: boolean }

export interface ChargingAdapter {
  key: string;
  simulated: boolean;
  remoteStart(ref: ChargerRef, sessionId: string): Promise<CommandResult>;
  remoteStop(ref: ChargerRef, sessionId: string): Promise<CommandResult>;
  command(ref: ChargerRef, command: CommandType, opts?: { commandId?: string }): Promise<CommandResult>;
  /** Simulator only: synthesise events that would have arrived by `now`. */
  pollEvents?(s: { id: string; startedAt: string | null; requestedAt: string; meterStartWh: number | null; lastMeterWh: number | null; state: string; stopRequestedAt?: string | null }, ref: ChargerRef, now: Date): ChargingEvent[];
}
