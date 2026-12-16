// Role-based access control, shared by API (enforcement) and apps (UI hints).
// The API is the ONLY enforcement point; apps use `can()` purely to hide
// controls. A role is held per tenant (membership), optionally narrowed to
// specific sites (site grants).

export const ROLES = [
  'driver', //            Tropos Driver consumer
  'fleet_driver', //      driver assigned fleet vehicles by an organisation
  'fleet_manager',
  'charge_operator', //   CPO staff
  'site_owner', //        host site (hotel, mall…) — scoped to own sites
  'org_admin', //         organisation / department administration
  'gov_analyst', //       ministry: aggregated national reporting only
  'utility_analyst', //   utility: aggregated load/energy only
  'energy_owner', //      residential/C&I solar owner — own sites
  'energy_manager', //    REAP asset manager / O&M lead
  'om_technician', //     field technician — work orders on granted sites
  'platform_admin', //    Tropos/REAP staff
  'finance_reconciler', // Phase 6.4 (proposal P-1): payment reconciliation ONLY; held by no one until REAP decides
] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'sites.read_public',
  'sites.read',
  'sites.write',
  'chargers.read',
  'chargers.command',
  'sessions.read_own',
  'sessions.read',
  'sessions.start',
  'payments.refund',
  'payments.reconcile', // Phase 6.4: view unconfirmed payments and run reconciliation cases; NOT refunds
  'tariffs.write',
  'vehicles.read_own',
  'vehicles.read',
  'vehicles.write',
  'telemetry.vehicle.read',
  'consents.manage_own',
  'fleet.schedule',
  'energy.read',
  'energy.write',
  'energy.control', // autonomous/remote dispatch — disabled platform-wide (see ENERGY_CONTROL_ENABLED)
  'workorders.read',
  'workorders.write',
  'reports.aggregate',
  'reports.tenant',
  // C.9.6.3 (C963-02): controlled engineering report authority. A software permission is not evidence of engineering
  // competence, certification or licensing; the formal approval matrix is an owner decision (OA-C963-01).
  'reports.prepare', // prepare, regenerate, submit and comment on a draft revision
  'reports.approve', // technical review: approve, or return with changes requested (never one's own preparation)
  'reports.issue', // issue an approved revision, withdraw a revision, start a corrected revision
  'reports.acknowledge', // customer acceptance or dispute of an issued revision (not engineering approval)
  'audit.read',
  'users.manage',
  'tenants.manage',
  'support.manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const P = (...p: Permission[]) => p;

/**
 * Permissions a platform administrator holds across ALL organisations. Everything else (sessions,
 * payments, vehicles, energy data, documents…) is customer data: platform administrators reach it
 * only through a time-limited support-access grant approved by a second person.
 */
export const PLATFORM_SCOPE_PERMISSIONS: readonly Permission[] = ['tenants.manage', 'users.manage', 'audit.read', 'reports.aggregate', 'sites.read_public'];
/** Customer-data permissions a support-access grant may include (never control). */
export const GRANTABLE_PERMISSIONS: readonly Permission[] = ['sites.read', 'chargers.read', 'sessions.read', 'vehicles.read', 'energy.read', 'workorders.read', 'reports.tenant', 'support.manage', 'payments.refund'];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  driver: P('sites.read_public', 'sessions.read_own', 'sessions.start', 'vehicles.read_own', 'consents.manage_own'),
  fleet_driver: P('sites.read_public', 'sessions.read_own', 'sessions.start', 'vehicles.read_own', 'consents.manage_own'),
  fleet_manager: P('sites.read_public', 'sites.read', 'sessions.read', 'vehicles.read', 'vehicles.write', 'telemetry.vehicle.read', 'fleet.schedule', 'reports.tenant'),
  charge_operator: P('sites.read_public', 'sites.read', 'sites.write', 'chargers.read', 'chargers.command', 'sessions.read', 'payments.refund', 'payments.reconcile', 'tariffs.write', 'reports.tenant', 'support.manage', 'audit.read', 'workorders.read', 'workorders.write'),
  site_owner: P('sites.read', 'chargers.read', 'sessions.read', 'energy.read', 'reports.tenant', 'reports.acknowledge'),
  org_admin: P('sites.read', 'sessions.read', 'vehicles.read', 'users.manage', 'reports.tenant', 'audit.read'),
  gov_analyst: P('sites.read_public', 'reports.aggregate'),
  utility_analyst: P('sites.read_public', 'reports.aggregate'),
  energy_owner: P('energy.read', 'workorders.read', 'reports.tenant', 'reports.acknowledge'),
  energy_manager: P('sites.read', 'energy.read', 'energy.write', 'workorders.read', 'workorders.write', 'reports.tenant', 'reports.prepare', 'reports.approve', 'reports.issue', 'audit.read'),
  om_technician: P('sites.read', 'energy.read', 'workorders.read', 'workorders.write'),
  platform_admin: P(...PERMISSIONS.filter((p) => p !== 'energy.control')),
  // Least privilege for finance staff (P-1, R-49): reconciliation of payments with an unknown outcome and the daily
  // reconciliation, in the organisations where the role is held. No refunds, sessions, vehicles, driver profiles or
  // wallet changes beyond what a provider-evidenced, second-person resolution applies. Granting it (for example on
  // the consumer organisation ten_public, where wallet top-ups live) is REAP's decision.
  finance_reconciler: P('payments.reconcile'),
};

/**
 * Autonomous or remote control of inverters/batteries/chargers for energy
 * dispatch is OFF until separately engineered, authorised and validated.
 * No role is granted `energy.control`; this flag documents the gate.
 */
export const ENERGY_CONTROL_ENABLED = false;

export function can(role: Role, perm: Permission): boolean {
  if (perm === 'energy.control' && !ENERGY_CONTROL_ENABLED) return false;
  return ROLE_PERMISSIONS[role].includes(perm);
}

export function permissionsFor(roles: Role[]): Set<Permission> {
  const s = new Set<Permission>();
  for (const r of roles) for (const p of ROLE_PERMISSIONS[r]) if (can(r, p)) s.add(p);
  return s;
}

/** Roles whose data must be aggregated and de-identified (no driver/vehicle identity). */
export const AGGREGATE_ONLY_ROLES: readonly Role[] = ['gov_analyst', 'utility_analyst'];

/** Minimum group size before an aggregate is released (small-cell suppression). */
export const MIN_AGGREGATE_GROUP = 5;
