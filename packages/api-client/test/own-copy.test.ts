// C.11A (M03): the apps save one file with every part of a person's own data, or no file.
import { describe, expect, it, vi } from 'vitest';
import { ownDataCopy } from '../src/index';

const first = (o: object = {}) => ({ requestId: 'dsr_1', format: 'tropos.export.v1', payments: [{ id: 1 }], notifications: [], completeness: { complete: false, next: 'p2', stored: { payments: 2, notifications: 1 }, notIncluded: ['…'] }, ...o });
const answers = (...a: unknown[]) => { const f = vi.fn(); for (const x of a) if (x instanceof Error) f.mockRejectedValueOnce(x); else f.mockResolvedValueOnce(x); return f; };

describe('ownDataCopy', () => {
  it('joins the parts in order, and says that the copy is complete', async () => {
    const f = answers(first(), { records: { payments: [{ id: 2 }], notifications: [] }, next: 'p3' }, { records: { notifications: [{ id: 9 }] }, next: null });
    expect(await ownDataCopy(f as never)).toMatchObject({ requestId: 'dsr_1', payments: [{ id: 1 }, { id: 2 }], notifications: [{ id: 9 }], completeness: { complete: true, next: null, stored: { payments: 2, notifications: 1 }, received: { payments: 2, notifications: 1 } } });
    expect(f.mock.calls.map((c) => [c[1], c[2]])).toEqual([['/v1/me/export', {}], ['/v1/me/export/dsr_1/parts', { after: 'p2' }], ['/v1/me/export/dsr_1/parts', { after: 'p3' }]]);
  });
  it('a part that fails gives no copy', async () => { await expect(ownDataCopy(answers(first(), new Error('503')) as never)).rejects.toThrow('503'); });
  it('an answer that repeats itself ends', async () => { await expect(ownDataCopy(answers(first(), { records: {}, next: 'p2' }) as never)).rejects.toThrow(/same part/); });
  it('fewer records than were stored: not called complete', async () => { expect((await ownDataCopy(answers(first(), { records: {}, next: null }) as never)).completeness).toMatchObject({ complete: false, received: { payments: 1, notifications: 0 } }); });
});
