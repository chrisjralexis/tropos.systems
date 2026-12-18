import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rolesFor, tenantForRole } from '../src/model/roles';

test('C.2 Core site_owner membership unlocks the host console, not operator controls', () => {
  assert.deepEqual(rolesFor({ memberships: [{ role: 'site_owner' }] }), ['host']);
});
test('C.2 a disabled charging capability hides the host console', () => {
  assert.deepEqual(rolesFor({ memberships: [{ role: 'site_owner' }] }, { charging: { mode: 'off' } }), []);
});
test('C.2 unknown and absent memberships never grant a console role', () => {
  assert.deepEqual(rolesFor({ memberships: [{ role: 'not_a_role' }] }), []);
  assert.deepEqual(rolesFor(null), []);
});

test('C.2 initial company matches the console role, not an unrelated personal membership', () => {
  assert.equal(tenantForRole('operator', [
    { tenantId: 'ten_public', role: 'driver' },
    { tenantId: 'ten_c2_network', role: 'charge_operator' },
  ]), 'ten_c2_network');
});
test('C.2 no organisation membership does not invent a default company', () => {
  assert.equal(tenantForRole('fleet', []), null);
});
