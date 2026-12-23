// Which workspaces of Operations a person sees, from the roles they hold in Core.
import type { Role } from '../live';
import type { Role as CoreRole } from '@tropos/shared';

/** Pure membership mapping, separated so non-demo access can be regression tested. */
export const ROLE_OF: Partial<Record<CoreRole, Role[]>> = {
  charge_operator: ['operator'], fleet_manager: ['fleet'], org_admin: ['orgrole'],
  gov_analyst: ['ministry'], utility_analyst: ['ministry'], site_owner: ['host'],
  platform_admin: ['admin'], fleet_driver: ['driver'], energy_manager: ['energy'], energy_owner: ['energy'],
};
export const ROLE_CAPABILITY: Partial<Record<Role, string>> = {
  operator: 'charging', fleet: 'fleet', driver: 'fleet', host: 'charging',
  ministry: 'reporting', admin: 'platform_admin', energy: 'energy_monitoring', orgrole: 'fleet',
};
export function rolesFor(me: { memberships?: { role: string }[] } | null, caps: Record<string, { mode: string }> | null = null): Role[] {
  const all = [...new Set((me?.memberships ?? []).flatMap(m => ROLE_OF[m.role as CoreRole] ?? []))];
  return caps ? all.filter(r => !ROLE_CAPABILITY[r] || caps[ROLE_CAPABILITY[r]!]?.mode !== 'off') : all;
}

/** Prefer a membership granting this console role over an unrelated personal account. */
export function tenantForRole(role: Role, memberships: { tenantId: string; role: string }[]): string | null {
  return memberships.find(m => rolesFor({ memberships: [m] }).includes(role))?.tenantId ??
    memberships[0]?.tenantId ?? null;
}
