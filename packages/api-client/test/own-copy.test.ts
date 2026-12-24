// C.11A (M03): the apps save one file with every part of a person's own data, or no file.
import { describe, expect, it, vi } from 'vitest';
import { TroposApiError, ownDataCopy } from '../src/index';

const first = (o: object = {}) => ({ requestId: 'dsr_1', format: 'tropos.export.v1', payments: [{ id: 1 }], notifications: [], completeness: { complete: false, next: 'p2', stored: { payments: 2, notifications: 1 }, notIncluded: ['…'] }, ...o });
const answers = (...a: unknown[]) => { const f = vi.fn(); for (const x of a) if (x instanceof Error) f.mockRejectedValueOnce(x); else f.mockResolvedValueOnce(x); return f; };

describe('ownDataCopy', () => {
  it('joins the parts in order, and says that the copy is complete', async () => {
    const f = answers(first(), { records: { payments: [{ id: 2 }], notifications: [] }, next: 'p3' }, { records: { notifications: [{ id: 9 }] }, next: null });
    expect(await ownDataCopy(f as never)).toMatchObject({ requestId: 'dsr_1', payments: [{ id: 1 }, { id: 2 }], notifications: [{ id: 9 }], completeness: { complete: true, next: null, stored: { payments: 2, notifications: 1 }, received: { payments: 2, notifications: 1 } } });
    expect(f.mock.calls.map((c) => [c[1], c[2]])).toEqual([['/v1/me/export', {}], ['/v1/me/export/dsr_1/parts', { after: 'p2' }], ['/v1/me/export/dsr_1/parts', { after: 'p3' }]]);
  });
  it('a part that fails gives no copy', async () => { await expect(ownDataCopy(answers(first(), new Error('503')) as never)).rejects.toThrow('503'); });
  it('something changed meanwhile: begun once more, and then said (C.11C)', async () => {
    const changed = () => new TroposApiError(409, 'conflict', 'Your data changed', undefined, { reason: 'changed_meanwhile' }), last = { records: { payments: [{ id: 2 }], notifications: [{ id: 9 }] }, next: null };
    const f = answers(first(), changed(), first({ requestId: 'dsr_2' }), last); expect(await ownDataCopy(f as never)).toMatchObject({ requestId: 'dsr_2', payments: [{ id: 1 }, { id: 2 }], completeness: { complete: true } }); // nothing of the first attempt is in it
    await expect(ownDataCopy(answers(first(), changed(), first(), changed()) as never)).rejects.toThrow('Your data changed');
    const other = answers(first(), new TroposApiError(409, 'conflict', 'another reason')); await expect(ownDataCopy(other as never)).rejects.toThrow('another reason'); expect(other).toHaveBeenCalledTimes(2);
  });
  it('more records than were stored: not called complete either', async () => { expect((await ownDataCopy(answers(first(), { records: { payments: [{ id: 2 }, { id: 3 }], notifications: [{ id: 9 }] }, next: null }) as never)).completeness.complete).toBe(false); });
  it('an answer that repeats itself ends', async () => { await expect(ownDataCopy(answers(first(), { records: {}, next: 'p2' }) as never)).rejects.toThrow(/same part/); });
  it('fewer records than were stored: not called complete', async () => { expect((await ownDataCopy(answers(first(), { records: {}, next: null }) as never)).completeness).toMatchObject({ complete: false, received: { payments: 1, notifications: 0 } }); });
});
