// Integration capability register — an ASSESSMENT, not a claim of access.
//
// Every entry is `verify` until REAP has (a) a commercial/developer agreement
// or written permission, (b) tested credentials on a real site and (c) reviewed
// the vendor's terms. Tropos never scrapes portals, reverse-engineers private
// APIs or bypasses manufacturer access controls.
//
// Sources: vendor developer documentation as known at Nov 2026. Re-check
// before each integration spike — vendor programmes change frequently.

export type AccessPath =
  | 'cloud_api_open' //     documented, self-serve credentials
  | 'cloud_api_partner' //  documented, requires application/approval/contract
  | 'cloud_api_unclear' //  no confirmed public programme
  | 'local_modbus_sunspec'
  | 'local_modbus_proprietary'
  | 'local_http_api'
  | 'local_mqtt'
  | 'ocpp'
  | 'oem_api'
  | 'aggregator_api'
  | 'hosted_checkout';

/** The same for a person who owns the equipment. */
export const ACCESS_PATH_WORDS: Record<AccessPath, string> = {
  cloud_api_open: 'the manufacturer’s cloud service', cloud_api_partner: 'the manufacturer’s cloud service (needs their approval)', cloud_api_unclear: 'the manufacturer’s cloud service (not known whether they offer one)',
  local_modbus_sunspec: 'a gateway at the site (Modbus, SunSpec)', local_modbus_proprietary: 'a gateway at the site (Modbus)', local_http_api: 'a gateway at the site (HTTP)', local_mqtt: 'a gateway at the site (MQTT)',
  ocpp: 'the charging protocol OCPP', oem_api: 'the manufacturer’s service', aggregator_api: 'a service that collects several makes', hosted_checkout: 'the payment page of the provider',
};

export interface VendorCapability {
  key: string;
  vendor: string;
  domain: 'inverter' | 'battery' | 'meter' | 'csms' | 'vehicle' | 'payment';
  paths: AccessPath[];
  dataAvailable: string[];
  controlPossible: boolean;
  limitations: string[];
  status: 'verify' | 'agreement_in_place' | 'tested';
  /** Adapter implemented in services/core-api/src/integrations/ */
  adapter: 'simulated' | 'none';
}

export const VENDORS: readonly VendorCapability[] = [
  // ── Inverters / storage ─────────────────────────────────────────────
  { key: 'huawei.fusionsolar', vendor: 'Huawei FusionSolar', domain: 'inverter', paths: ['cloud_api_partner', 'local_modbus_proprietary'],
    dataAvailable: ['plant & device KPIs', 'real-time power', 'alarms'], controlPossible: false,
    limitations: ['Northbound API account created via installer/Huawei', 'strict per-account call-rate limits', 'Modbus TCP via SmartLogger/SDongle must be enabled on site'],
    status: 'verify', adapter: 'simulated' },
  { key: 'fronius.solarweb', vendor: 'Fronius', domain: 'inverter', paths: ['local_http_api', 'local_modbus_sunspec', 'cloud_api_partner'],
    dataAvailable: ['power flow', 'energy counters', 'battery SoC (GEN24)', 'events'], controlPossible: false,
    limitations: ['Local Solar API needs LAN/gateway access', 'Solar.web Query API is a paid/partner product'],
    status: 'verify', adapter: 'simulated' },
  { key: 'sma.ennexos', vendor: 'SMA', domain: 'inverter', paths: ['cloud_api_partner', 'local_modbus_sunspec'],
    dataAvailable: ['measurements', 'yield', 'device status'], controlPossible: false,
    limitations: ['SMA developer programme registration + OAuth consent per plant'],
    status: 'verify', adapter: 'simulated' },
  { key: 'solis.cloud', vendor: 'Solis', domain: 'inverter', paths: ['cloud_api_partner', 'local_modbus_proprietary'],
    dataAvailable: ['station & inverter data', 'alarms'], controlPossible: false,
    limitations: ['API keys issued on request via Solis support'], status: 'verify', adapter: 'none' },
  { key: 'sungrow.isolarcloud', vendor: 'Sungrow', domain: 'inverter', paths: ['cloud_api_partner', 'local_modbus_proprietary'],
    dataAvailable: ['plant data', 'device points', 'faults'], controlPossible: false,
    limitations: ['iSolarCloud developer approval required', 'WiNet-S local Modbus coverage varies by model'], status: 'verify', adapter: 'simulated' },
  { key: 'enphase.enlighten', vendor: 'Enphase', domain: 'inverter', paths: ['cloud_api_partner', 'local_http_api'],
    dataAvailable: ['system production/consumption', 'microinverter telemetry', 'battery'], controlPossible: false,
    limitations: ['Enlighten API v4 plan tiers and limits', 'local IQ Gateway API needs owner token'], status: 'verify', adapter: 'none' },
  { key: 'solaredge.monitoring', vendor: 'SolarEdge', domain: 'inverter', paths: ['cloud_api_open', 'local_modbus_sunspec'],
    dataAvailable: ['site energy/power', 'inventory', 'power flow'], controlPossible: false,
    limitations: ['Per-account/site API key; low daily request quota', 'local Modbus must be enabled by installer'], status: 'verify', adapter: 'none' },
  { key: 'goodwe.sems', vendor: 'GoodWe', domain: 'inverter', paths: ['cloud_api_unclear', 'local_modbus_proprietary'],
    dataAvailable: ['plant data (if partner access granted)'], controlPossible: false,
    limitations: ['No confirmed public SEMS API programme — request partner access'], status: 'verify', adapter: 'none' },
  { key: 'deye.cloud', vendor: 'Deye / Sunsynk', domain: 'inverter', paths: ['cloud_api_partner', 'cloud_api_unclear', 'local_modbus_proprietary'],
    dataAvailable: ['hybrid inverter power flow', 'battery SoC'], controlPossible: false,
    limitations: ['Deye Cloud OpenAPI requires developer application', 'Sunsynk Connect public API not confirmed', 'RS485 Modbus RTU needs a local gateway'],
    status: 'verify', adapter: 'simulated' },
  { key: 'victron.vrm', vendor: 'Victron Energy', domain: 'battery', paths: ['cloud_api_open', 'local_modbus_proprietary', 'local_mqtt'],
    dataAvailable: ['installation stats', 'battery SoC', 'PV/grid/load flows', 'alarms'], controlPossible: false,
    limitations: ['Per-installation access token; ESS control must stay disabled'], status: 'verify', adapter: 'simulated' },
  { key: 'sigenergy.mysigen', vendor: 'Sigenergy', domain: 'inverter', paths: ['cloud_api_unclear', 'local_modbus_proprietary'],
    dataAvailable: ['to be confirmed'], controlPossible: false, limitations: ['API programme not confirmed'], status: 'verify', adapter: 'none' },
  { key: 'modbus.sunspec', vendor: 'SunSpec-compliant devices', domain: 'meter', paths: ['local_modbus_sunspec'],
    dataAvailable: ['models 1/101-103/201-204/124 where implemented'], controlPossible: false,
    limitations: ['Requires on-site edge gateway; write registers never used'], status: 'verify', adapter: 'simulated' },
  // ── Charging ────────────────────────────────────────────────────────
  { key: 'csms.citrineos', vendor: 'LF Energy CitrineOS (Apache-2.0)', domain: 'csms', paths: ['ocpp'],
    dataAvailable: ['OCPP 2.0.1 & 1.6 transactions, status, meter values'], controlPossible: true,
    limitations: ['Self-host & operate; validate with the actual charger models'], status: 'verify', adapter: 'none' },
  { key: 'csms.steve', vendor: 'SteVe (open source)', domain: 'csms', paths: ['ocpp'],
    dataAvailable: ['OCPP 1.6 transactions'], controlPossible: true,
    limitations: ['Confirm licence (GPL family) before modification/distribution'], status: 'verify', adapter: 'none' },
  { key: 'csms.managed', vendor: 'Managed CPMS (shortlist TBD)', domain: 'csms', paths: ['ocpp'],
    dataAvailable: ['vendor API: sessions, chargers, tariffs'], controlPossible: true,
    limitations: ['Per-charger fees; data ownership & export terms must be contracted'], status: 'verify', adapter: 'none' },
  { key: 'sim.ocpp16', vendor: 'Tropos charging simulator', domain: 'csms', paths: ['ocpp'],
    dataAvailable: ['deterministic simulated status, transactions, meter values'], controlPossible: true,
    limitations: ['SIMULATION ONLY — never connected to hardware'], status: 'tested', adapter: 'simulated' },
  // ── Vehicles ────────────────────────────────────────────────────────
  { key: 'vehicle.oem_aggregator', vendor: 'OEM aggregator (e.g. Smartcar / Enode — shortlist)', domain: 'vehicle', paths: ['aggregator_api'],
    dataAvailable: ['SoC, range, charge state, location (scoped consent)'], controlPossible: false,
    limitations: ['OEM connected services are region-locked; many vehicles imported to Grenada may not be eligible', 'per-vehicle fees'],
    status: 'verify', adapter: 'simulated' },
  { key: 'vehicle.fleet_telematics', vendor: 'Fleet telematics (e.g. Geotab / Teltonika OBD — shortlist)', domain: 'vehicle', paths: ['aggregator_api'],
    dataAvailable: ['trips, location, odometer; EV SoC varies by make'], controlPossible: false,
    limitations: ['Hardware install; EV SoC PIDs not universal'], status: 'verify', adapter: 'none' },
  // ── Payments ────────────────────────────────────────────────────────
  { key: 'pay.wipay', vendor: 'WiPay (Caribbean)', domain: 'payment', paths: ['hosted_checkout'],
    dataAvailable: ['card payments, refunds'], controlPossible: false,
    limitations: ['Confirm Grenada merchant onboarding, XCD settlement, tokenisation for saved cards, refund API'], status: 'verify', adapter: 'none' },
  { key: 'pay.fac_powertranz', vendor: 'First Atlantic Commerce / PowerTranz', domain: 'payment', paths: ['hosted_checkout'],
    dataAvailable: ['card auth/capture, 3-D Secure, tokenisation'], controlPossible: false,
    limitations: ['Requires a Grenada acquiring bank relationship; confirm coverage'], status: 'verify', adapter: 'none' },
  { key: 'pay.local_acquirer', vendor: 'Local bank merchant services (Republic, CIBC FirstCaribbean, ACB, GCNB…)', domain: 'payment', paths: ['hosted_checkout'],
    dataAvailable: ['card acquiring'], controlPossible: false, limitations: ['Gateway partner and e-commerce terms vary'], status: 'verify', adapter: 'none' },
  { key: 'pay.stripe', vendor: 'Stripe', domain: 'payment', paths: ['hosted_checkout'],
    dataAvailable: ['—'], controlPossible: false,
    limitations: ['Sources conflict on Grenada merchant availability — confirm on Stripe\'s official country list before relying on it'], status: 'verify', adapter: 'none' },
  { key: 'pay.sandbox', vendor: 'Tropos payment sandbox', domain: 'payment', paths: ['hosted_checkout'],
    dataAvailable: ['simulated authorise/capture/refund/decline'], controlPossible: false, limitations: ['SIMULATION ONLY'], status: 'tested', adapter: 'simulated' },
];

export function vendor(key: string): VendorCapability | undefined {
  return VENDORS.find((v) => v.key === key);
}
