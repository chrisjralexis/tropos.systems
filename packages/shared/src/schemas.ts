// Request validation schemas shared by API (authoritative) and clients.
import { z } from 'zod';
import { COMMAND_TYPES } from './domain/charging';

export const id = (prefix: string) => z.string().regex(new RegExp(`^${prefix}_[A-Za-z0-9_-]{2,64}$`), `expected ${prefix}_… id`);
export const idempotencyKey = z.string().min(8).max(128).regex(/^[A-Za-z0-9_.:-]+$/);

export const DevLoginRequest = z.object({ email: z.email().max(254) });

export const StartSessionRequest = z.object({
  siteId: z.string().min(2).max(64),
  /** Site-wide connector position (1-based), in the order GET /v1/sites/:id lists chargers and their connectors.
   *  With chargerId it is that charger's own connector number (e.g. from a scanned QR code). */
  connectorNo: z.number().int().min(1).max(64),
  chargerId: z.string().max(64).optional(),
  vehicleId: id('veh').optional(),
  paymentMethod: z.enum(['wallet', 'card_sandbox', 'fleet_account']).default('wallet'),
  /** The tariff version the driver confirmed. When it is no longer the one in force the start is refused
   *  (409 tariff_changed) so the driver sees the new price before charging. */
  expectedTariffVersionId: z.string().max(64).optional(),
  idempotencyKey,
});

export const ChargerCommandRequest = z.object({
  command: z.enum(COMMAND_TYPES),
  connectorNo: z.number().int().min(1).max(16).optional(),
  idempotencyKey,
  reason: z.string().max(280).optional(),
});

export const RefundRequest = z.object({
  amountMinor: z.number().int().positive().max(10_000_000),
  reason: z.string().min(3).max(500),
  idempotencyKey,
});

export const ConsentGrantRequest = z.object({
  vehicleId: id('veh'),
  provider: z.string().min(2).max(64),
  scopes: z.array(z.enum(['soc', 'range', 'charge_state', 'location', 'odometer', 'trips'])).min(1).max(6),
});

/** A vehicle the driver adds themselves. Efficiency is optional: unknown is stored as unknown, never guessed. */
export const VehicleCreateRequest = z.object({
  make: z.string().trim().min(1).max(40),
  model: z.string().trim().min(1).max(60),
  plate: z.string().trim().min(1).max(16).regex(/^[A-Za-z0-9 -]+$/, 'letters, digits, spaces and hyphens only'),
  batteryKwh: z.number().min(5).max(250),
  inlet: z.enum(['CCS2', 'CCS1', 'Type 2', 'CHAdeMO', 'CHAdeMO+Type2', 'GBT', 'NACS']),
  kmPerKwh: z.number().min(2).max(12).optional(),
});

export const ReportQuery = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
});

export const EnergyQuery = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
});

export const SupportCaseRequest = z.object({
  category: z.enum(['charger_fault', 'billing', 'app', 'access', 'other']),
  siteId: z.string().max(64).optional(),
  sessionId: id('ses').optional(),
  description: z.string().min(5).max(2000),
});

export type StartSessionRequest = z.infer<typeof StartSessionRequest>;
export type VehicleCreateRequest = z.infer<typeof VehicleCreateRequest>;
export type ChargerCommandRequest = z.infer<typeof ChargerCommandRequest>;
export type RefundRequest = z.infer<typeof RefundRequest>;
export type ConsentGrantRequest = z.infer<typeof ConsentGrantRequest>;
export type SupportCaseRequest = z.infer<typeof SupportCaseRequest>;
