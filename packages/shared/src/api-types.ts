// Wire DTOs returned by the Core API (v1). Keep in sync with docs/api/openapi.yaml.
import type { DataPoint, Freshness, ValueSource } from './provenance';
import type { Money } from './units';
import type { SessionState, CommandState, CommandType, PriceBreakdown } from './domain/charging';
import type { SolarEvidence } from './domain/solar-use';
import type { Role } from './rbac';

export interface ApiError { error: { code: ErrorCode; message: string; correlationId: string; details?: unknown } }
export type ErrorCode = 'bad_request' | 'unauthenticated' | 'forbidden' | 'not_found' | 'conflict' | 'rate_limited' | 'unprocessable' | 'upstream_unavailable' | 'outcome_unknown' | 'recovery_mode' | 'internal';

export interface Me {
  user: { id: string; email: string; displayName: string };
  memberships: { tenantId: string; tenantName: string; role: Role; siteIds: string[] | null; /** Phase 6.6: IANA time zone of the organisation */ timezone?: string }[];
  permissions: string[];
}

export interface ConnectorDto {
  connectorNo: number;
  standard: string;
  powerKw: number;
  mode: 'AC' | 'DC';
  status: 'available' | 'inuse' | 'faulted' | 'offline' | 'planned';
  statusObservedAt: string | null;
  freshness: Freshness;
  note: string | null;
}

export interface SiteDto {
  id: string;
  network: string;
  operatorTenantId: string;
  name: string;
  address: string;
  parish: string;
  lat: number;
  lng: number;
  access: 'public' | 'restricted';
  lifecycle: 'live' | 'planned';
  hours: string;
  priceDisplay: Money | null;
  idleFeeDisplay: Money | null;
  /** The tariff version in force now (null = not priced). Its id is sent back when starting so a price change is caught. */
  tariff?: TariffSummary | null;
  /** Territory code and IANA time zone from the territory configuration. */
  territory?: string | null;
  timeZone?: string | null;
  amenities: string[];
  why: string | null;
  accessNote: string | null;
  chargers: { id: string; ocppId: string; protocol: string; lastSeenAt: string | null; lifecycle?: 'live' | 'planned'; connectors: ConnectorDto[] }[];
  dataSource: ValueSource;
}

/** A tariff version as the driver sees it before and during charging. taxRate is the inclusive rate (0.15 = 15 %). */
export interface TariffSummary { id: string; currency: string; energyPriceMinorPerKwh: number; idleFeeMinorPerMin: number; idleGraceMin: number; sessionFeeMinor: number; taxRate: number }

export interface SessionDto {
  id: string;
  siteId: string;
  chargerId: string;
  connectorNo: number;
  vehicleId: string | null;
  state: SessionState;
  startedAt: string | null;
  endedAt: string | null;
  energyKwh: DataPoint<number>;
  powerKw: DataPoint<number>;
  price: PriceBreakdown | null;
  simulated: boolean;
}

export interface CommandDto { id: string; chargerId: string; command: CommandType; state: CommandState; createdAt: string; updatedAt: string; detail: string | null }

export interface VehicleDto {
  id: string; make: string; model: string; plate: string; batteryKwh: number; inlet: string; /** null = not known (driver-added vehicle). */ kmPerKwh: number | null;
  soc: DataPoint<number>;
  range: DataPoint<number>;
  telematics: { linked: boolean; provider: string | null; consentId: string | null; scopes: string[] };
  ownership?: 'personal' | 'fleet';
  /** Current fleet assignment (set by the fleet manager in Operations). */
  assignment?: { userId: string; departureAt: string | null; requiredSocPct: number | null; note: string | null } | null;
}

export interface EnergySiteSummaryDto {
  id: string; tenantId: string; name: string; portfolio: string; segment: string; dcKwp: number; parish: string;
  chargingSiteId: string | null;
  /** What the facility was at the end of the period. 'planned' until commissioned (commissionedOn on or before the period end); planned sites have
   *  no telemetry. commissionedOn may be a target date. 'closed' (B25): out of service since the end of closedOn. It keeps its history; what it
   *  generated before stays in the totals of that time. */
  lifecycle: 'operating' | 'planned' | 'closed'; commissionedOn: string | null; closedOn?: string | null;
  /** synthetic = fictional demo asset; project = real REAP project record; client = real client asset (Phase 6). */
  recordKind: 'client' | 'project' | 'synthetic'; acKw: number | null; locationPrecision: 'surveyed' | 'approximate';
  period: { from: string; to: string };
  /** null = no data for that channel in the period (never 0). Each channel is independent. */
  generationKwh: number | null; consumptionKwh: number | null; gridImportKwh: number | null; gridExportKwh: number | null;
  /** Weakest provenance among the intervals behind each total (docs/53 §1). */
  provenance: Record<'generation' | 'consumption' | 'gridImport' | 'gridExport', 'measured' | 'reported' | 'calculated' | 'estimated' | 'simulated' | 'unavailable'>;
  /** Site time zone (IANA). */
  timezone: string;
  selfConsumption: number | null; selfSufficiency: number | null; specificYield: number | null; performanceRatio: number | null;
  expectedKwh: number; underperformance: { ratio: number; severity: string; basis: string } | null;
  /** The last seven whole days that were read, when they are below the mark of the output check (docs/119 §4). A period of a month can look good while the
   *  last week does not. null: not below, or nobody can tell. Present on the list of facilities and on the page of one. */
  recentLow?: { ratio: number; basis: string; severity: 'watch' | 'investigate'; firstDay: string; lastDay: string } | null;
  avoidedKgCo2: number | null; emissionFactorId: string | null;
  /** Savings from the solar energy alone. null when the readings cannot prove them (figureNotes says why), when no tariff is recorded, and when the
   *  caller's role may not see financial figures (e.g. O&M technician). */
  estimatedSavings: Money | null;
  /** false: nobody has compared the rates with a bill, and every amount made with them is said to rest on placeholders. */
  tariffsConfirmed: boolean;
  /** The rates were compared with a bill, and hold only for a part of this period: then `tariffsConfirmed` is false for it. */
  tariffNote?: string | null;
  /** What the bill of the whole installation changed by, solar and battery together; negative when it went up. Only for a facility with a battery. */
  systemSavings: Money | null;
  /** For a person: why a figure is null, or what part of the energy it rests on. null: nothing to say. (Stage 1, domain/solar-use.ts.) */
  figureNotes: { generation: string | null; gridImport: string | null; gridExport: string | null; selfConsumption: string | null; selfSufficiency: string | null; estimatedSavings: string | null; systemSavings: string | null };
  /** Figures above that cover a part of the period only. They are not a figure of the whole period and are in no sum. */
  partialFigures: ('selfConsumption' | 'selfSufficiency' | 'estimatedSavings' | 'systemSavings')[];
  /** Which readings the figures of solar use rest on, each with its denominator. null for a facility that was not in service. */
  solarEvidence: (SolarEvidence & { battery: boolean }) | null;
  /** Share of the readings expected while the facility was in service; null when it was not in service in the period. */
  dataCompleteness: number | null;
  /** The same share, of the readings between 06:00 and 18:00 only (C.10.9): tells a source without nights from a broken connection. */
  daylightCompleteness?: number | null;
  /** C.9.6.3: latest received interval (any period), how fresh it is, and its generation value (null = channel not reported; 0 = measured zero). */
  latestIntervalAt?: string | null; telemetryFreshness?: 'live' | 'stale' | 'unavailable'; latestGenerationKwh?: number | null; latestProvenance?: string | null;
  /** The latest reading came with an imported file: nothing connects this facility to Tropos, so nothing can be said about this moment (C.10.8). */
  dataByFile?: boolean;
  openAlarms: number;
  devices: { id: string; kind: string; manufacturer: string; model: string; adapter: string; integrationStatus: string }[];
  source: ValueSource;
}
