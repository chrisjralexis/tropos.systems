// C.10.3C (B46): no value of the design prototype may appear on a live screen, whatever Tropos Core answers.
// Every sample value is marked, every live screen of every role is rendered for three kinds of answer, and the page
// text must not contain a mark.
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OpsApp } from '../src/OpsApp';
import { Template } from '../src/Template';
import { navFor } from '../src/model/screens';
import { SAMPLES, SCREEN_STATE, PRETENDED_ACTIONS } from '../src/model/samples';
import type { Role } from '../src/live';
import { liveFixture, VARIANTS } from './live-fixtures';

// packages/ui-web is outside this package's tsconfig, so tsx compiles its JSX to React.createElement.
(globalThis as { React?: unknown }).React = React;
const MARK = '¤';
const ROLES: Role[] = ['fleet', 'operator', 'orgrole', 'ministry', 'host', 'admin', 'driver', 'energy'];
const css = (s: string) => /^#|^\d+(\.\d+)?(px|%)$|Archivo|JetBrains|solid|^transparent$/.test(s);
const mark = (x: any, key = ''): any => typeof x === 'string' ? (css(x) || key === 'label' || key === 'key' ? x : MARK + x) : typeof x === 'number' ? `${MARK}${x}`
  : Array.isArray(x) ? x.map((y) => mark(y)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, mark(v, k)])) : x;

class Marked extends OpsApp {
  override designVals() { const v: any = super.designVals(); for (const k of Object.keys(SAMPLES)) if (k in v) v[k] = mark(v[k]); return v; }
}
const appFor = (role: Role, view: string, live: any, extra: any = {}) => {
  const app: any = new Marked({ mode: 'live' });
  app.setState = () => {};
  app.state = { ...app.state, role, view, live: { [role]: live }, liveStatus: { [role]: 'live' }, ...extra };
  return app;
};
export const pageText = (app: any) => renderToStaticMarkup(createElement(Template, { v: app.renderVals() })).replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '\n').replace(/\n\s*\n+/g, '\n');

test('no view holds a figure of its own as a fallback', () => {
  const dir = new URL('../src/views/', import.meta.url);
  const bad = readdirSync(dir).flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/\?\?\s*(["'`])((?:(?!\1).)*\d(?:(?!\1).)*)\1/g)].map((m) => `${f}: ${m[2]}`)).filter((x) => !x.endsWith(': 0%'));
  assert.deepEqual(bad, []);
});

test('every value of the prototype is classified once: sample, or state of the screen', () => {
  const vals = new OpsApp({ mode: 'demo' }).designVals() as Record<string, unknown>;
  const actions = Object.keys(vals).filter((k) => typeof vals[k] === 'function');
  const unknown = Object.keys(vals).filter((k) => !(k in SAMPLES) && !SCREEN_STATE.has(k) && !(PRETENDED_ACTIONS as readonly string[]).includes(k));
  assert.deepEqual(unknown, [], 'classify these keys in src/model/samples.ts');
  assert.deepEqual(Object.keys(SAMPLES).filter((k) => SCREEN_STATE.has(k)), []);
  assert.ok(actions.length > 0);
});

for (const role of ROLES) for (const variant of VARIANTS) test(`${role}, ${variant} answer: no sample value on any screen`, () => {
  const found: string[] = [];
  for (const [view] of navFor(role)) {
    const text = pageText(appFor(role, view, liveFixture(role, variant), { panel: 'alerts' }));
    for (const line of text.split('\n')) if (line.includes(MARK)) found.push(`${view}: ${line.trim()}`);
  }
  assert.deepEqual([...new Set(found)], []);
});

test('an organisation without vehicles sees no vehicle at all (it used to see the prototype\'s EV-003)', () => {
  const text = pageText(appFor('fleet', 'readiness', liveFixture('fleet', 'empty')));
  assert.doesNotMatch(text, /EV-0|eVito|GRAND ANSE|57\.2/);
  assert.match(text, /No vehicle is registered/);
});

test('the charger dialog shows only what Tropos Core reported, and offers only the command it sends', () => {
  const live = liveFixture('operator', 'sparse');
  const app = appFor('operator', 'chargers', live, { modal: { id: 'X-1', chargerId: 'chg_x', site: 'Site X', status: 'UNKNOWN', heartbeat: 'never', util: '—', fresh: 'unavailable', last: '—' } });
  const text = pageText(app);
  assert.doesNotMatch(text, /18 442|firmware|OCPP 1\.6J|Remote start|Remote stop/);
  assert.match(text, /Hard reset/);
});

test('the prototype keeps its samples in demo mode', () => {
  const app: any = new OpsApp({ mode: 'demo' }); app.state = { ...app.state, role: 'fleet', view: 'readiness' };
  assert.match(pageText(app), /EV-003/);
});

test('a dispute paid in another currency shows that currency everywhere, also in the question before a refund (B57)', () => {
  const live = liveFixture('operator', 'sparse');
  live.data.disputes = [{ id: 'sup_usd', state: 'open', category: 'billing', channel: 'in_app', reporter: 'Reporter X', description: 'Complaint X', ageHours: 1, siteName: null, receiptNumber: null, sessionId: null, currency: 'USD', paidMinor: 5000, requestedAmountMinor: 1850, decision: null, evidence: null }];
  const text = pageText(appFor('operator', 'disputes', live, { refundKind: 'partial' }));
  assert.ok(text.includes('US$ 18.50?'), text);
  const detail = text.slice(text.indexOf('US$ 18.50'));
  assert.doesNotMatch(detail, /EC\$/);
});
