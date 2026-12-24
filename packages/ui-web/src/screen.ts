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
/** The entry whose place is being returned to: until the page is long enough again, a scroll says nothing about the reader. */
let returningTo: string | null = null;
/** The entry whose screen is drawn. On Back the address changes first, and the browser may scroll the page before (as far as it goes)
 *  while it still shows the screen that is being left: that is not where the person was (Firefox, C.10.6). */
let drawn: string | null = null;
let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  addEventListener('scroll', () => { const id = entryOf(); if (id && id === drawn && id !== returningTo) places.set(id, scrollY); }, { passive: true });
}
/** Give the present entry of the history a name. It has one already when the person came back to it. */
function visit(): { id: string; returning: boolean } {
  const known = entryOf();
  if (known) { drawn = known; return { id: known, returning: true }; }
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  history.replaceState({ ...(history.state ?? {}), tpEntry: id }, '');
  drawn = id;
  return { id, returning: false };
}
/** Return to a place on a page whose content may still be on its way, and hold it until the content has settled: a line above that ends up
 *  a few pixels higher or lower would move the reader along. Never against the person. It waits ten seconds for a slow connection
 *  (it was one, and then the person was left at the top), and one second after the last change (Firefox, C.10.6). */
function returnTo(id: string, y: number): () => void {
  let reached = false, height = 0, timer: ReturnType<typeof setTimeout>;
  const signs = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
  const stop = () => { if (returningTo === id) returningTo = null; clearTimeout(timer); size.disconnect(); removeEventListener('scroll', moved); for (const e of signs) removeEventListener(e, stop); };
  // Dragging the scroll bar gives no other sign. A page that has another height than before was moved by its content, not by the person (C.11A).
  const moved = () => { if (!reached || Math.abs(scrollY - y) <= 40) return; if (document.documentElement.scrollHeight !== height) { go(); return; } stop(); places.set(id, scrollY); };
  const go = () => { height = document.documentElement.scrollHeight; scrollTo({ top: y, behavior: 'instant' }); if (Math.abs(scrollY - y) < 2) reached = true; clearTimeout(timer); timer = setTimeout(stop, reached ? 1000 : 10_000); };
  const size = new ResizeObserver(go);
  returningTo = id;
  go();
  for (const e of signs) addEventListener(e, stop, { passive: true });
  addEventListener('scroll', moved, { passive: true });
  for (const e of [document.body, document.querySelector('main')]) if (e) size.observe(e);
  return stop;
}
/** Change the address without a new entry in the history and without forgetting where the reader was. */
export const replaceAddress = (url: string): void => history.replaceState(history.state, '', url);

/** The screen that is shown now. One application, one screen: kept here so that each screen may name itself (Field) or the frame may (the others). */
let shown: { screen: string | null; part?: string } = { screen: null };

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The short movement of new content. Does nothing where the browser cannot, or the person prefers none. Content rises only at the top of
 *  a page: further down, Firefox keeps the text in its place by scrolling along, and the reader ended 6 px away. */
export function enter(el: Element | null | undefined): void {
  if (!el || still() || typeof el.animate !== 'function') return;
  const rise = scrollY > 0 ? ['0 0', '0 0'] : ['0 6px', '0 0'];
  el.animate([{ opacity: 0, translate: rise[0] }, { opacity: 1, translate: rise[1] }], { duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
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
    const y = returning ? places.get(id) ?? 0 : 0;
    if (!y) scrollTo({ top: 0, behavior: 'instant' });
    const stop = y ? returnTo(id, y) : undefined;
    enter((content ?? (() => document.querySelector('main')))());
    return stop;
  }, [screen, part]); // eslint-disable-line react-hooks/exhaustive-deps
}
