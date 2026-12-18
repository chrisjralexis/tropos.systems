// Subsystem capabilities and deployment profiles.
//
// Each subsystem runs in one mode: off (not offered; the API refuses it), simulated (synthetic adapter —
// never in production) or live (real implementation). A deployment profile sets defaults; CAP_<NAME>
// environment variables override them. Validation (core-api config) refuses unsafe combinations, so a
// production deployment never silently falls back to simulation.

export const CAPABILITIES = [
  'energy_monitoring', 'energy_services', 'fleet', 'charging', 'payments', 'wallets',
  'telematics', 'subscriptions', 'notifications', 'reporting', 'platform_admin',
  /** Tropos Transition (government MRV). Separately controlled: never enabled automatically in a commercial deployment. */
  'transition_mrv',
] as const;
export type Capability = (typeof CAPABILITIES)[number];
export type CapabilityMode = 'off' | 'simulated' | 'live';

export const DEPLOYMENT_PROFILES = ['demo', 'sandbox', 'beta_staging', 'energy_production', 'operations_production', 'full_production'] as const;
export type DeploymentProfile = (typeof DEPLOYMENT_PROFILES)[number];

/** Capabilities backed by an external system (the others are Tropos's own logic: off or live only). */
export const INTEGRATION_CAPABILITIES: readonly Capability[] = ['energy_monitoring', 'charging', 'payments', 'telematics'];

const ALL_SIM: Record<Capability, CapabilityMode> = {
  energy_monitoring: 'simulated', energy_services: 'live', fleet: 'live', charging: 'simulated', payments: 'simulated', wallets: 'live',
  telematics: 'simulated', subscriptions: 'live', notifications: 'live', reporting: 'live', platform_admin: 'live', transition_mrv: 'live',
};
const ENERGY_ONLY: Record<Capability, CapabilityMode> = {
  energy_monitoring: 'live', energy_services: 'live', fleet: 'off', charging: 'off', payments: 'off', wallets: 'off',
  telematics: 'off', subscriptions: 'live', notifications: 'live', reporting: 'live', platform_admin: 'live', transition_mrv: 'off',
};

export const PROFILE_DEFAULTS: Record<DeploymentProfile, Record<Capability, CapabilityMode>> = {
  demo: ALL_SIM,
  sandbox: ALL_SIM,
  beta_staging: { ...ALL_SIM, transition_mrv: 'off' }, // staging for commercial products; Transition needs its own approval (CAP_TRANSITION_MRV=live)
  energy_production: ENERGY_ONLY,
  operations_production: { ...ENERGY_ONLY, fleet: 'live' },
  full_production: { ...ENERGY_ONLY, fleet: 'live', charging: 'live', payments: 'live', wallets: 'live', telematics: 'live' },
};

export const CAPABILITY_LABELS: Record<Capability, string> = {
  energy_monitoring: 'Energy monitoring', energy_services: 'Energy technical services', fleet: 'Fleet management', charging: 'EV charging',
  payments: 'Payment processing', wallets: 'Wallets', telematics: 'Vehicle telemetry', subscriptions: 'Commercial subscriptions',
  notifications: 'Notifications', reporting: 'Reporting', platform_admin: 'Platform administration', transition_mrv: 'Tropos Transition (energy-transition MRV)',
};

/** API route prefixes owned by each capability (server-side enforcement; method-specific where noted). */
export const CAPABILITY_ROUTES: { capability: Capability; prefix: string; methods?: readonly string[] }[] = [
  { capability: 'charging', prefix: '/v1/sessions' },
  { capability: 'charging', prefix: '/v1/chargers' },
  { capability: 'charging', prefix: '/v1/commands' },
  { capability: 'charging', prefix: '/v1/csms' },
  { capability: 'charging', prefix: '/v1/tariffs' },
  { capability: 'charging', prefix: '/v1/sites/', methods: ['POST'] },
  { capability: 'payments', prefix: '/v1/payments' },
  { capability: 'payments', prefix: '/v1/wallet/topups' },
  { capability: 'payments', prefix: '/v1/accounting' },
  { capability: 'wallets', prefix: '/v1/wallet' },
  { capability: 'fleet', prefix: '/v1/fleet' },
  { capability: 'fleet', prefix: '/v1/departments' },
  { capability: 'fleet', prefix: '/v1/billing/statements' },
  { capability: 'telematics', prefix: '/v1/consents' },
  { capability: 'energy_monitoring', prefix: '/v1/energy' },
  { capability: 'energy_monitoring', prefix: '/v1/integrations' },
  { capability: 'energy_monitoring', prefix: '/v1/alarms' },
  { capability: 'energy_services', prefix: '/v1/inspections' },
  { capability: 'energy_services', prefix: '/v1/findings' },
  { capability: 'energy_services', prefix: '/v1/warranty-claims' },
  { capability: 'energy_services', prefix: '/v1/maintenance' },
  { capability: 'energy_services', prefix: '/v1/work-orders' },
  { capability: 'subscriptions', prefix: '/v1/subscription' },
  { capability: 'subscriptions', prefix: '/v1/platform/subscriptions' },
  { capability: 'subscriptions', prefix: '/v1/plans/catalogue' },
  { capability: 'notifications', prefix: '/v1/notifications' },
  { capability: 'notifications', prefix: '/v1/me/push-tokens' },
  { capability: 'reporting', prefix: '/v1/reports' },
  { capability: 'platform_admin', prefix: '/v1/platform' },
  { capability: 'platform_admin', prefix: '/v1/tenants' },
  { capability: 'transition_mrv', prefix: '/v1/transition' },
];

/** The capability (if any) that owns a request. Longest matching prefix wins. */
export function capabilityFor(method: string, path: string): Capability | null {
  let best: { capability: Capability; prefix: string } | null = null;
  for (const r of CAPABILITY_ROUTES) {
    if (r.methods && !r.methods.includes(method.toUpperCase())) continue;
    if (r.prefix === '/v1/sites/' ? !/^\/v1\/sites\/[^/]+\/(chargers|tariffs)/.test(path) : !(path === r.prefix || path.startsWith(r.prefix + '/') || path.startsWith(r.prefix + '?') || (r.prefix.endsWith('/') && path.startsWith(r.prefix)))) continue;
    if (!best || r.prefix.length > best.prefix.length) best = r;
  }
  return best?.capability ?? null;
}

export interface CapabilityState { mode: CapabilityMode; label: string; note: string | null }
export type CapabilityMap = Record<Capability, CapabilityState>;
