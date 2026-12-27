// A picture of the demonstration with its large view, for the corporate website and the Experience Centre (C.11F). The large view is a popover: it
// needs no script, closes on Escape, gives the focus back, and covers the page while it is open (styles.mjs).
import { SAMPLE, SCREENS, SCREEN_SHORT } from './content.mjs';
import { icon } from './art.mjs';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** `address(key)`: where the file of a picture is, seen from this page. `views` collects the large views; they are written at the end of the page. */
export function figures(address) {
  const views = new Map();
  const shot = (k, cls = '') => {
    const s = SCREENS[k], phone = s.w < s.h, img = `<img src="${address(k)}" width="${s.w}" height="${s.h}" alt="${esc(s.alt)}"`;
    const load = cls.includes('framed') ? 'fetchpriority="high"' : 'loading="lazy"'; // hero pictures load at once
    const first = !views.size; // what the pictures are is said beside the first one
    views.set(k, `<div popover id="view-${k}" class="view" role="dialog" aria-label="Enlarged image"><div class="view-bar"><p><b>${esc(s.caption)}</b> <span>${esc(SAMPLE)}</span></p><button type="button" autofocus popovertarget="view-${k}" popovertargetaction="hide">${icon('close')}Close</button></div><div class="view-img${phone ? ' phone' : ''}" tabindex="0" role="region" aria-label="Image, can be scrolled">${img} loading="lazy" decoding="async"></div></div>`);
    return `<figure class="shot ${cls}${phone ? ' phone' : ''}"><button type="button" class="zoom" popovertarget="view-${k}">${img} ${load} decoding="async"><span class="zoom-hint">${icon('zoom')}<span class="vh">Enlarge image</span></span></button><figcaption><span class="sample">${esc(SAMPLE)}</span>${esc(s.caption)}${first ? ` ${esc(SCREEN_SHORT)}` : ''}</figcaption></figure>`;
  };
  return { shot, views };
}
