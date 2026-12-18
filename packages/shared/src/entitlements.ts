// Product entitlements — which Tropos products/features a tenant's plan unlocks.
// Deliberately simple: plans map to feature flags; metering and invoicing are
// out of scope until product functionality is established (see ADR-0007).

export type Product = 'driver' | 'operations' | 'energy';
export type Feature =
  | 'driver.charging' | 'driver.wallet' | 'driver.vehicle_link'
  | 'ops.charging_network' | 'ops.fleet' | 'ops.enterprise' | 'ops.gov_reporting' | 'ops.site_owner' | 'ops.platform_admin'
  | 'energy.monitoring' | 'energy.apm' | 'energy.reports' | 'energy.optimisation_recommend';

export type BillingModel = 'per_charger' | 'per_vehicle' | 'per_site' | 'per_asset' | 'transaction_fee' | 'subscription' | 'internal' | 'none';

export interface Plan {
  id: string;
  name: string;
  products: Product[];
  features: Feature[];
  billingModel: BillingModel;
}

export const PLANS: readonly Plan[] = [
  { id: 'consumer', name: 'Tropos Driver (consumer)', products: ['driver'], features: ['driver.charging', 'driver.wallet', 'driver.vehicle_link'], billingModel: 'transaction_fee' },
  { id: 'cpo_per_charger', name: 'Operations — charging network', products: ['operations'], features: ['ops.charging_network', 'ops.site_owner'], billingModel: 'per_charger' },
  { id: 'fleet_per_vehicle', name: 'Operations — fleet', products: ['operations'], features: ['ops.fleet', 'ops.enterprise'], billingModel: 'per_vehicle' },
  { id: 'gov_reporting', name: 'Operations — government reporting', products: ['operations'], features: ['ops.gov_reporting'], billingModel: 'subscription' },
  { id: 'energy_per_site', name: 'Energy — monitoring & APM', products: ['energy', 'operations'], features: ['energy.monitoring', 'energy.apm', 'energy.reports', 'ops.site_owner'], billingModel: 'per_site' },
  { id: 'internal', name: 'REAP internal', products: ['driver', 'operations', 'energy'],
    features: ['ops.charging_network', 'ops.fleet', 'ops.enterprise', 'ops.site_owner', 'ops.platform_admin', 'energy.monitoring', 'energy.apm', 'energy.reports', 'energy.optimisation_recommend'],
    billingModel: 'internal' },
];

export function planById(id: string): Plan | undefined {
  return PLANS.find((p) => p.id === id);
}
export function hasFeature(planId: string, f: Feature): boolean {
  return planById(planId)?.features.includes(f) ?? false;
}
