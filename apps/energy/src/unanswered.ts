// What a person reads when Tropos Core gave no answer (C.10.7). A question can simply be asked again. A change may have arrived although its
// answer was lost, so nobody is told that "nothing was changed". Every request that does not go through the typed client gets these words.
export const UNREACHED = 'Tropos Core could not be reached. Check the connection, then try again.';
export const UNANSWERED = 'Tropos Core did not answer. Look at this page again before you repeat it: your change may have been recorded.';
/** For a form that sends one key for every attempt (`oncePerForm`): repeating it is safe, and better than leaving it open. */
export const REPEAT_IT = 'Tropos Core did not answer. It may have been recorded. Send it again without changing anything: it is not made twice.';

export type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
export const answeredBy = (send: Fetcher): Fetcher => async (path, init = {}) => {
  try { return await send(path, init); } catch { throw new Error((init.method ?? 'GET') === 'GET' ? UNREACHED : UNANSWERED); }
};
export const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));
