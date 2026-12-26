// C.11E: when a customer is asked to accept or dispute a report, and when not any more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decisionOn, type Decision } from '../src/report-decision';

const ack = (status: Decision['status'], mine: boolean): Decision => ({ status, mine, at: '2026-12-04T13:00:00Z', by: mine ? 'Me' : 'Colleague' });
const rev = (revision: number, state: string, ...acknowledgements: Decision[]) => ({ id: `erv_${revision}`, revision, state, acknowledgements });
const on = (revisions: ReturnType<typeof rev>[], canAcknowledge = true) => decisionOn({ canAcknowledge, revisions });

test('an issued revision without an answer can be answered', () => { const d = on([rev(1, 'issued')])!; assert.equal(d.revision.id, 'erv_1'); assert.equal(d.own, null); assert.deepEqual(d.others, []); });
test('after my answer, whichever it was, nothing is left to answer', () => { for (const s of ['accepted', 'disputed'] as const) assert.equal(on([rev(1, 'issued', ack(s, true))])!.own!.status, s); });
test('the answer of a colleague is shown and leaves me mine', () => { const d = on([rev(1, 'issued', ack('disputed', false))])!; assert.equal(d.own, null); assert.equal(d.others.length, 1); });
test('a new revision asks again, although the earlier one was accepted', () => { const d = on([rev(1, 'superseded', ack('accepted', true)), rev(2, 'issued')])!; assert.equal(d.revision.revision, 2); assert.equal(d.own, null); });
test('while a correction is prepared, the revision in force can still be answered', () => assert.equal(on([rev(1, 'issued'), rev(2, 'draft')])!.revision.revision, 1));
test('nothing to answer: withdrawn, not issued, or a person who may not', () => {
  assert.equal(on([rev(1, 'withdrawn', ack('accepted', true))]), null); assert.equal(on([rev(1, 'approved')]), null); assert.equal(on([rev(1, 'issued')], false), null);
});
