// Driver in a web browser (C.10.6). The browser's Back button left the application from every screen, the tab always said
// "Tropos Driver", and after a change of screen the keyboard was at the start of the page.
//
// Back follows the same rules as the Back button of a phone (navigation.ts). While a screen has somewhere to go back to, one
// extra entry stands in the browser's history. Pressing Back uses it up, the application goes back one screen, and the entry is
// put there again if there is still somewhere to go. At Home and Welcome there is none, so Back leaves, as everywhere.
import { useEffect, useRef } from 'react';
import type { Screen } from './AppState';
import { SCREEN_NAMES, guardAction } from './navigation';

const inside = () => (history.state as { tpDriver?: string } | null)?.tpDriver === 'inside';

export function useBrowser(screen: Screen, goBack: () => boolean): void {
  const back = useRef(goBack), now = useRef(screen);
  const own = useRef(false); // the application itself is removing its entry: not a person pressing Back
  const settle = () => {
    const todo = own.current ? null : guardAction(now.current, inside());
    if (todo === 'add') history.pushState({ ...(history.state ?? {}), tpDriver: 'inside' }, '');
    if (todo === 'remove') { own.current = true; history.back(); }
  };
  useEffect(() => { back.current = goBack; }, [goBack]);
  useEffect(() => {
    // After its own removal it looks again: the person may have opened the next screen in the meantime.
    const f = () => { if (own.current) { own.current = false; settle(); } else if (!inside()) back.current(); };
    addEventListener('popstate', f);
    return () => removeEventListener('popstate', f);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const first = useRef(true);
  useEffect(() => {
    document.title = `${SCREEN_NAMES[screen]} · Tropos Driver`;
    now.current = screen;
    settle();
    if (first.current) { first.current = false; return; }
    // Continue from the heading of the new screen, unless the screen has placed the focus itself (a code to type).
    const active = document.activeElement, page = document.getElementById('screen');
    if (active && active !== document.body && page?.contains(active)) return;
    const heading = page?.querySelector<HTMLElement>('h1,h2,[role="heading"]');
    if (heading) { heading.tabIndex = -1; heading.style.outline = 'none'; heading.focus({ preventScroll: true }); }
  }, [screen]); // eslint-disable-line react-hooks/exhaustive-deps
}
