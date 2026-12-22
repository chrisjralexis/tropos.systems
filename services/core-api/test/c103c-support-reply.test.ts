// C.10.3C: an operator's reply reaches the person who reported the problem. It used to be stored on the case only, where
// no screen of Tropos Driver shows it, while Operations said "sent".
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const inbox = async (as: string, ref: string) => ((await h.req('GET', '/v1/notifications', { as })).json.data as any[]).filter((n) => n.refId === ref);

describe('support reply', () => {
  it('notifies the reporter with the text, once per accepted reply, and nobody else', async () => {
    const id = (await h.req('POST', '/v1/support/cases', { as: U.driver, body: { category: 'other', description: 'The connector does not release.' } })).json.id as string;
    const reply = (as: string, body: Record<string, unknown>) => h.req('POST', `/v1/support/cases/${id}/reply`, { as, body });

    expect((await reply(U.operator, { body: 'Please unlock the car, then try again.', state: 'waiting', expectedState: 'open' })).status).toBe(200);
    expect(await inbox(U.driver, id)).toMatchObject([{ kind: 'support', title: 'Reply to your report', body: 'Please unlock the car, then try again.' }]);

    // A refused reply notifies nobody: outdated state, another operator, the driver.
    expect((await reply(U.operator, { body: 'Too late.', expectedState: 'open' })).status).toBe(409);
    expect((await reply(U.greenOp, { body: 'Not my case.' })).status).toBe(404);
    expect((await reply(U.driver, { body: 'Me again.' })).status).toBe(404);
    expect(await inbox(U.driver, id)).toHaveLength(1);
    expect(await inbox(U.operator, id)).toHaveLength(0);
    expect(await inbox(U.greenOp, id)).toHaveLength(0);

    expect((await reply(U.operator, { body: 'The latch was replaced.', state: 'resolved' })).status).toBe(200);
    expect((await inbox(U.driver, id)).map((n) => n.title).sort()).toEqual(['Reply to your report', 'Your report was resolved']);
  });
});
