/** What to say below a list that Core cut at its limit (C.10.7). Core orders what is still open first, so as long as a finished one is
 *  listed, everything open is. null: the list is complete. */
export function endOfList(list: { truncated?: boolean } | null | undefined, shown: number, open: number): string | null {
  if (!list?.truncated) return null;
  return open < shown ? 'Everything that is open is listed. Of the finished ones, only the latest are.' : `More than ${shown} are open. The newest ${shown} are listed.`;
}
