// Stage 5.1: which presses of a button carry the same key. Tropos Core makes one visit for one key.
import { describe, expect, it } from 'vitest';
import { oncePerForm } from '../src/index';

function form() {
  const sent: string[] = [], once = oncePerForm('visit');
  const press = (content: object, answer: 'ok' | 'lost' = 'ok') => once.send(content, async (b) => { sent.push(b.idempotencyKey); if (answer === 'lost') throw new Error('no answer'); return 'made'; });
  return { sent, press };
}
describe('oncePerForm', () => {
  it('a double click and a retry after a lost answer carry one key, which Tropos Core accepts', async () => {
    const { sent, press } = form();
    await Promise.all([press({ job: 'a' }, 'lost').catch(() => 0), press({ job: 'a' }, 'lost').catch(() => 0)]);
    expect(await press({ job: 'a' })).toBe('made');
    expect(new Set(sent).size).toBe(1); expect(sent).toHaveLength(3); expect(sent[0]).toMatch(/^[A-Za-z0-9_.:-]{8,128}$/);
  });
  it('after a success the same content is a further one on purpose', async () => {
    const { sent, press } = form();
    await press({ job: 'a' }); await press({ job: 'a' });
    expect(new Set(sent).size).toBe(2);
  });
  it('other content has a key of its own; back at the first content it is the first key again', async () => {
    const { sent, press } = form();
    for (const job of ['a', 'b', 'a']) await press({ job }, 'lost').catch(() => 0);
    expect(sent[1]).not.toBe(sent[0]); expect(sent[2]).toBe(sent[0]);
  });
  it('the error of the request reaches the form', async () => { await expect(form().press({}, 'lost')).rejects.toThrow('no answer'); });
});
