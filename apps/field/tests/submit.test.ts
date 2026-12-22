// C.10.3A: before a visit is submitted, the technician is told what would be lost or refused, and nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FORM_TEMPLATES } from '@tropos/shared';
import { beforeSubmit, type VisitSoFar } from '../src/submit';

const form = FORM_TEMPLATES[0]!;
const complete = Object.fromEntries(form.fields.filter((f) => f.required).map((f) => [f.id, f.type === 'choice' ? f.options[0] : f.type === 'number' ? 1 : f.type === 'check' ? true : 'SYNTHETIC']));
const visit = (over: Partial<VisitSoFar> = {}): VisitSoFar => ({ form: null, savedAnswers: null, draft: {}, fileChosen: false, records: 1, ...over });

test('a visit with records, a complete form and nothing left over is submitted without a question', () => {
  assert.deepEqual(beforeSubmit(visit()), []);
  assert.deepEqual(beforeSubmit(visit({ form, savedAnswers: complete })), []);
  assert.deepEqual(beforeSubmit(visit({ draft: { measurement: { parameter: 'irradiance_poa', unit: 'W/m2', value: '' }, observation: { text: '  ' } } })), []); // kept for the next reading, not work
});
test('typed and not recorded: named, so that it can be found', () => {
  const w = beforeSubmit(visit({ draft: { observation: { text: 'SYNTHETIC cracked module, row 3' }, measurement: { parameter: 'irradiance_poa', value: '812', unit: 'W/m2' }, form: { base: 0, answers: {}, numbers: {} } }, fileChosen: true }));
  assert.equal(w.length, 4);
  assert.ok(w.some((x) => x.includes('“SYNTHETIC cracked module, row 3”'))); assert.ok(w.some((x) => x.includes('irradiance_poa 812 W/m2')));
  assert.ok(w.some((x) => /photo or file is chosen/.test(x))); assert.ok(w.some((x) => /form have not been saved/.test(x)));
});
test('an incomplete form is said before leaving the site, with the same check Tropos Core applies', () => {
  const first = form.fields.find((f) => f.required)!;
  assert.deepEqual(beforeSubmit(visit({ form })), [`The form is not complete: ${first.label} is required. Tropos Core will not accept the visit until it is.`]);
});
test('an empty visit is questioned only when it is known to be empty', () => {
  assert.deepEqual(beforeSubmit(visit({ records: 0 })), ['Nothing has been recorded on this visit.']);
  assert.deepEqual(beforeSubmit(visit({ records: null })), []); // offline: what was already sent is not known
});
