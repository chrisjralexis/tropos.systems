// Moving between the screens of a web application (C.10.6). One hook for Operations, Energy, Transition and Field, so that a
// change of screen behaves the same everywhere:
//   · the browser tab names the screen ("Sessions · Tropos Operations");
//   · a new screen starts at its top, with the keyboard and the screen reader at its heading;
//   · Back and Forward return to where the person was on that screen;
//   · the content comes in with a short movement (tokens: 180 ms), and none for people who prefer less of it.
// It never delays anything: the new content is there at once. It shows nothing itself, so nothing old can appear in it.
import { useEffect, useLayoutEffect } from 'react';

/** "Sessions · Tropos Operations"; the product alone when a screen has no name of its own. */
export const screenTitle = (title: string | null | undefined, product: string): string => (title ? `${title} · ${product}` : product);

type Entry = { tpEntry?: string } | null;
const entryOf = (): string | undefined => (history.state as Entry)?.tpEntry;
/** Where each entry of the browser history was scrolled to. Kept for this page only: a reload starts at the browser's own place. */
const places = new Map<string, number>();
let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  // The entry in the address bar is the one being read. Once it has changed, a scroll belongs to the change, not to the reader.
  addEventListener('scroll', () => { const id = entryOf(); if (id) places.set(id, scrollY); }, { passive: true });
}
/** Give the present entry of the history a name. It has one already when the person came back to it. */
function visit(): { id: string; returning: boolean } {
  const known = entryOf();
  if (known) return { id: known, returning: true };
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  history.replaceState({ ...(history.state ?? {}), tpEntry: id }, '');
  return { id, returning: false };
}
/** Change the address without a new entry in the history and without forgetting where the reader was. */
export const replaceAddress = (url: string): void => history.replaceState(history.state, '', url);

/** The screen that is shown now. One application, one screen: kept here so that each screen may name itself (Field) or the frame may (the others). */
let shown: { screen: string | null; part?: string } = { screen: null };

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The short movement of new content. Does nothing where the browser cannot, or the person prefers none. */
export function enter(el: Element | null | undefined): void {
  if (!el || still() || typeof el.animate !== 'function') return;
  el.animate([{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
}

/** A row of navigation that scrolls (`data-nav-row`) shows the chosen item: it could be past the edge of a phone. Only when the choice
 *  or the row has changed, so it never pulls the row back from under a finger. */
const rows = new WeakMap<Element, string>();
function showChosen() {
  for (const row of document.querySelectorAll<HTMLElement>('[data-nav-row]')) {
    const items = [...row.querySelectorAll<HTMLElement>('a, button')], at = items.findIndex((x) => x.matches('[aria-current], [aria-pressed="true"]'));
    const key = `${at}/${items.length}/${row.clientWidth}/${row.scrollWidth}`;
    if (at < 0 || rows.get(row) === key) continue;
    rows.set(row, key);
    if (row.scrollWidth <= row.clientWidth) continue;
    const a = items[at]!.getBoundingClientRect(), r = row.getBoundingClientRect();
    row.scrollLeft += a.left - r.left - (r.width - a.width) / 2;
  }
}

export interface ScreenOptions {
  /** Name of the screen, as in its heading. */ title: string | null | undefined;
  /** Name of the application, e.g. "Tropos Energy". */ product: string;
  /** What makes this screen another one: the route without filters. `null` when there is none (signed out); `undefined` while it is not ready to be shown, e.g. its name is not known yet. */ screen: string | null | undefined;
  /** A part of the same page, e.g. a tab: the page stays where it is, and only this part moves. */ part?: string;
  /** What moves when the screen, or its part, changes. Default: the page's <main>. */ content?: () => Element | null; partContent?: () => Element | null;
}
export function useScreen({ title, product, screen, part, content, partContent }: ScreenOptions): void {
  useEffect(showChosen);
  useEffect(() => { void document.fonts?.ready.then(showChosen); }, []); // the names are wider or narrower in the real typeface
  useEffect(() => { if (screen !== undefined) document.title = screenTitle(title, product); }, [title, product, screen]);
  useLayoutEffect(() => {
    if (screen === undefined) return undefined; // the screen before stays the one we came from
    if (screen === null) { shown = { screen: null }; return undefined; }
    watch();
    const before = shown;
    shown = { screen, part };
    const { id, returning } = visit();
    if (before.screen == null) return undefined; // the first screen: the browser has put the person where they are
    if (before.screen === screen) { if (before.part !== part) enter((partContent ?? content ?? (() => document.querySelector('main')))()); return undefined; }
    const heading = document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('main h2') ?? document.querySelector<HTMLElement>('main');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    enter((content ?? (() => document.querySelector('main')))());
    const y = returning ? places.get(id) ?? 0 : 0;
    scrollTo({ top: y, behavior: 'instant' });
    if (!y) return undefined;
    // Coming back to a long page: its content may need a moment. Wait for it, at most a second, unless the person moves.
    const until = performance.now() + 1000;
    let on = true, frame = 0;
    const stop = () => { on = false; };
    const again = () => { if (!on || Math.abs(scrollY - y) < 2 || performance.now() > until) return; scrollTo({ top: y, behavior: 'instant' }); frame = requestAnimationFrame(again); };
    frame = requestAnimationFrame(again);
    for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) addEventListener(e, stop, { once: true, passive: true });
    return () => { on = false; cancelAnimationFrame(frame); };
  }, [screen, part]); // eslint-disable-line react-hooks/exhaustive-deps
}
