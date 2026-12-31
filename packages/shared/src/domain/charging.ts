// Charging session + charger command lifecycles and tariff pricing.
// The state machines here are the contract between Driver, Operations,
// the API and any charging adapter (simulator today, OCPP CSMS later).

import { money, splitInclusiveTax, toMinor, type CurrencyCode, type Money } from '../units';

/**
 * Session lifecycle. Mirrors the Driver prototype's auth → handshake →
 * charging → done phases and OCPP 1.6 RemoteStart/StartTransaction semantics.
 */
export const SESSION_STATES = [
  'requested', //   driver asked to start (Tropos accepted the request)
  'authorising', // payment/entitlement + charger RemoteStart accepted?
  'handshake', //   connector plugged, EV ↔ EVSE negotiation (OCPP: Preparing)
  'charging', //    energy flowing (OCPP: Charging / StartTransaction received)
  'suspended', //   EV or EVSE paused (OCPP: SuspendedEV / SuspendedEVSE)
  'finishing', //   stop requested / StopTransaction pending
  'completed', //   meter stop recorded, priced
  'failed', //      never started (rejected, timeout, declined payment)
  'interrupted', // ended abnormally after energy flowed (comms loss, fault)
] as const;
export type SessionState = (typeof SESSION_STATES)[number];

const SESSION_TRANSITIONS: Record<SessionState, readonly SessionState[]> = {
  requested: ['authorising', 'failed'],
  authorising: ['handshake', 'failed', 'interrupted'], // interrupted: the charger ended a charge whose first meter reading never came
  handshake: ['charging', 'failed', 'interrupted'],
  charging: ['suspended', 'finishing', 'interrupted'],
  suspended: ['charging', 'finishing', 'interrupted'],
  finishing: ['completed', 'interrupted'],
  completed: [],
  failed: [],
  interrupted: ['finishing', 'completed'], // late StopTransaction / offline TransactionEvent Ended, or operator reconciliation
};

export function canTransition(from: SessionState, to: SessionState): boolean {
  return SESSION_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: SessionState, to: SessionState): void {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
}

export class InvalidTransitionError extends Error {
  constructor(public from: string, public to: string) {
    super(`invalid transition ${from} → ${to}`);
  }
}

export const TERMINAL_SESSION_STATES: readonly SessionState[] = ['completed', 'failed'];

/**
 * Remote command lifecycle. Success is NEVER inferred: a command is only
 * `completed` when the charger (via adapter) confirms the resulting state.
 */
export const COMMAND_STATES = ['submitted', 'accepted', 'rejected', 'timeout', 'completed', 'failed'] as const;
export type CommandState = (typeof COMMAND_STATES)[number];
export const COMMAND_TYPES = ['remote_start', 'remote_stop', 'soft_reset', 'hard_reset', 'unlock_connector', 'change_availability'] as const;
export type CommandType = (typeof COMMAND_TYPES)[number];

const COMMAND_TRANSITIONS: Record<CommandState, readonly CommandState[]> = {
  submitted: ['accepted', 'rejected', 'timeout'],
  accepted: ['completed', 'failed', 'timeout'],
  rejected: [],
  timeout: [],
  completed: [],
  failed: [],
};
export function canTransitionCommand(from: CommandState, to: CommandState): boolean {
  return COMMAND_TRANSITIONS[from].includes(to);
}

/** A tariff version is immutable once any session references it. */
export interface TariffVersion {
  id: string;
  currency: CurrencyCode;
  /** VAT-inclusive energy price per kWh, minor units. */
  energyPriceMinorPerKwh: number;
  /** VAT-inclusive idle fee per minute after grace, minor units. */
  idleFeeMinorPerMin: number;
  idleGraceMin: number;
  /** Optional flat session fee, VAT-inclusive, minor units. */
  sessionFeeMinor: number;
  taxRate: number; // 0.15 for Grenada VAT
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface PriceBreakdown {
  energyKwh: number;
  energy: Money;
  idle: Money;
  sessionFee: Money;
  gross: Money;
  net: Money;
  tax: Money;
  tariffVersionId: string;
  methodology: 'tropos.pricing.v1';
}

/**
 * Price a session. kWh comes from meter_stop − meter_start (Wh integers) so
 * there is a single traceable source. All arithmetic in integer minor units.
 */
export function priceSession(t: TariffVersion, meterStartWh: number, meterStopWh: number, idleMinutes = 0): PriceBreakdown {
  if (!Number.isInteger(meterStartWh) || !Number.isInteger(meterStopWh)) throw new RangeError('meter values must be integer Wh');
  if (meterStopWh < meterStartWh) throw new RangeError('meter_stop < meter_start');
  const wh = meterStopWh - meterStartWh;
  const energyMinor = Math.round((wh * t.energyPriceMinorPerKwh) / 1000);
  const billableIdle = Math.max(0, Math.floor(idleMinutes) - t.idleGraceMin);
  const idleMinor = billableIdle * t.idleFeeMinorPerMin;
  const grossMinor = energyMinor + idleMinor + t.sessionFeeMinor;
  const split = splitInclusiveTax(money(grossMinor, t.currency), t.taxRate);
  return {
    energyKwh: wh / 1000,
    energy: money(energyMinor, t.currency),
    idle: money(idleMinor, t.currency),
    sessionFee: money(t.sessionFeeMinor, t.currency),
    gross: split.gross,
    net: split.net,
    tax: split.tax,
    tariffVersionId: t.id,
    methodology: 'tropos.pricing.v1',
  };
}

/** Build a tariff from the decimal EC$/kWh figures used in the prototypes. */
export function tariffFromDecimal(id: string, pricePerKwh: number, idlePerMin: number, opts: Partial<TariffVersion> = {}): TariffVersion {
  return {
    id,
    currency: 'XCD',
    energyPriceMinorPerKwh: toMinor(pricePerKwh),
    idleFeeMinorPerMin: toMinor(idlePerMin),
    idleGraceMin: 10,
    sessionFeeMinor: 0,
    taxRate: 0.15,
    effectiveFrom: '2026-01-01T00:00:00Z',
    effectiveTo: null,
    ...opts,
  };
}

/** Cost per km for a vehicle, given energy cost and efficiency (km/kWh). Calculated value. */
export function costPerKm(cost: Money, kwh: number, kmPerKwh: number): Money | null {
  if (kwh <= 0 || kmPerKwh <= 0) return null;
  return money(Math.round(cost.amountMinor / (kwh * kmPerKwh)), cost.currency);
}

/** Connector compatibility: does a vehicle inlet accept a connector standard? */
export const INLET_ACCEPTS: Record<string, readonly string[]> = {
  CCS2: ['CCS2', 'Type 2'],
  CCS1: ['CCS1', 'J1772'],
  'Type 2': ['Type 2'],
  CHAdeMO: ['CHAdeMO'],
  'CHAdeMO+Type2': ['CHAdeMO', 'Type 2'],
  GBT: ['GB/T'],
  NACS: ['NACS'],
};
export function isCompatible(vehicleInlet: string, connectorType: string): boolean {
  return (INLET_ACCEPTS[vehicleInlet] ?? [vehicleInlet]).includes(connectorType);
}
