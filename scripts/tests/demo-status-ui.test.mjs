import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../../apps/operations/public/start.js', import.meta.url), 'utf8');
const ids = ['api', 'operations', 'energy', 'driver', 'transition'];
const good = { version: '0.2.0', commit: 'abcdef123456', dirty: true, checkedAt: '2099-01-01T00:00:00Z', apps: ids.map((id) => ({ id, name: id, version: '1.0.0', available: true })) };
const flush = () => new Promise((resolve) => setImmediate(resolve));
function run(responses) {
  const elements = Object.fromEntries(['api', 'build-info', 'checked', ...ids.map((id) => `health-${id}`)].map((id) => [id, {}]));
  let retry;
  vm.runInNewContext(source, {
    location: { hostname: 'test.replit.dev', protocol: 'https:', hash: '' },
    document: { hidden: false, querySelectorAll: () => [], getElementById: (id) => elements[id] },
    AbortSignal,
    addEventListener: () => {},
    setInterval: (fn) => { retry = fn; },
    fetch: async () => {
      const response = responses.shift();
      if (!response) throw new Error('Synthetic status outage');
      return { ok: true, json: async () => response };
    },
  });
  return { elements, retry: () => retry() };
}

test('portal shows checked application health and an honest dirty-build reference', async () => {
  const { elements } = run([good]);
  await flush();
  assert.equal(elements.api.textContent, 'CORE API ONLINE');
  for (const id of ['operations', 'energy', 'driver', 'transition']) assert.equal(elements[`health-${id}`].textContent, 'ONLINE');
  assert.match(elements['build-info'].textContent, /abcdef123456 \(uncommitted changes\)/);
});

test('a failed status check shows unknown, then retries rather than inventing healthy apps', async () => {
  const { elements, retry } = run([null, good]);
  await flush();
  assert.equal(elements.api.textContent, 'STATUS UNAVAILABLE');
  for (const id of ['operations', 'energy', 'driver', 'transition']) assert.equal(elements[`health-${id}`].textContent, 'UNKNOWN');
  assert.match(elements['build-info'].textContent, /unavailable/);
  assert.match(elements.checked.textContent, /could not be checked at .+, so their state is unknown\.$/); // no earlier answer is claimed
  await retry();
  await flush();
  assert.equal(elements.api.textContent, 'CORE API ONLINE');
  assert.match(elements.checked.textContent, /answered at .+ say nothing about the data inside/);
  await retry(); // the next check fails again: the state is unknown, and the last answer is dated
  await flush();
  assert.equal(elements['health-energy'].textContent, 'UNKNOWN');
  assert.match(elements.checked.textContent, /unknown\. The last answer was at/);
});

test('C.9I: Field Mobile health and the Edge laboratory state are shown from the checked status, never assumed', async () => {
  const elements = Object.fromEntries(['api', 'build-info', 'checked', ...ids.map((id) => `health-${id}`), 'health-field', 'health-edge'].map((id) => [id, {}]));
  const responses = [
    { ...good, apps: [...good.apps, { id: 'field', name: 'Field Mobile', version: '0.1.0-alpha.1', available: true }], edge: { version: '0.1.0-alpha.1', simulator: true, uplink: 'offline' } },
    { ...good, edge: { version: '0.1.0-alpha.1', simulator: false, uplink: null } },
  ];
  let retry;
  vm.runInNewContext(source, {
    location: { hostname: 'localhost', protocol: 'http:', hash: '' },
    document: { hidden: false, querySelectorAll: () => [], getElementById: (id) => elements[id] },
    AbortSignal, addEventListener: () => {}, setInterval: (fn) => { retry = fn; },
    fetch: async () => ({ ok: true, json: async () => responses.shift() }),
  });
  await flush();
  assert.equal(elements['health-field'].textContent, 'ONLINE');
  assert.equal(elements['health-edge'].textContent, 'LAB · UPLINK OFFLINE');
  await retry(); await flush();
  assert.equal(elements['health-edge'].textContent, 'LAB NOT RUNNING');
  assert.equal(elements['health-edge'].className, 'pill down');
});
