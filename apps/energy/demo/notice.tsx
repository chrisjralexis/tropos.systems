// The bar above the public demonstration: what this is (always visible), the way back, the guided journeys, and at their end the way to REAP. The guide
// speaks about the application and is no part of it: it marks a part of the page from outside and changes nothing in it.
import { useEffect, useRef, useState } from 'react';
import { JOURNEYS, type Step } from './journeys';

/** Links for enquiries, from apps/website/src/contact.mjs (vite.config.ts). Nothing of the demonstration is put into them. */
const MAIL = JSON.parse(import.meta.env.VITE_ENQUIRIES as string) as { discuss: string; pilot: string };
const KEY = 'tropos.demo.step';
interface At { j: string; n: number } // n = number of steps: the end
const find = (id: string | null | undefined) => JOURNEYS.find((x) => x.id === id);
const saved = (): At | null => { try { const [j, n] = (sessionStorage.getItem(KEY) ?? '').split(':'); const x = find(j); return x && Number(n) <= x.steps.length ? { j: x.id, n: Number(n) } : null; } catch { return null; } };
const save = (v: At | null) => { try { if (v) sessionStorage.setItem(KEY, `${v.j}:${v.n}`); else sessionStorage.removeItem(KEY); } catch { /* the guide then starts again after a reload */ } };
const MARK = 'data-demo-look';
const roomy = () => matchMedia('(min-width: 1024px) and (min-height: 700px)').matches; // the guide then stays in view (demo.css)
const reveal = (e: Element) => { const top = (document.getElementById('notice')?.getBoundingClientRect().height ?? 0) * (roomy() ? 1 : 0) + 28; scrollTo({ top: e.getBoundingClientRect().top + scrollY - top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };

/** The panel that a heading belongs to: the nearest thing around it with a border and round corners. */
const panelOf = (h: Element): Element => { for (let e = h.parentElement; e && e.tagName !== 'MAIN'; e = e.parentElement) { const c = getComputedStyle(e); if (parseFloat(c.borderTopWidth) > 0 && parseFloat(c.borderTopLeftRadius) >= 10) return e; } return h; };

/** Marks the part of the page that the step speaks of, as soon as the application has drawn it. */
function useLook(step: Step | undefined): Element | null {
  const [part, setPart] = useState<Element | null>(null);
  useEffect(() => {
    setPart(null); if (!step?.look) return undefined;
    let marked: Element | null = null, seen = 0;
    const look = () => {
      if (marked?.isConnected) return;
      const h = [...document.querySelectorAll('main h2, main h3')].find((x) => x.textContent?.trim().startsWith(step.look!)); if (!h) return;
      marked = panelOf(h); marked.setAttribute(MARK, ''); setPart(marked);
      if (!seen++ && roomy() && marked.getBoundingClientRect().bottom > innerHeight) reveal(marked);
    };
    const t = setInterval(look, 150); look();
    return () => { clearInterval(t); marked?.removeAttribute(MARK); };
  }, [step]);
  return part;
}

export function Notice() {
  const [at, setAt] = useState<At | null>(() => {
    // The Experience Centre links to a journey (?journey=owner). The address is then used up: a reload goes on where the visitor was.
    const x = find(new URLSearchParams(location.search).get('journey')); if (!x) return saved();
    history.replaceState(null, '', location.pathname + x.steps[0]!.to); save({ j: x.id, n: 0 }); return { j: x.id, n: 0 };
  });
  const [open, setOpen] = useState(!at && location.hash.length < 3);
  useEffect(() => { const f = () => setOpen(false); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []); // somebody who looks around needs the room
  const journey = find(at?.j), count = journey?.steps.length ?? 0, step = journey?.steps[at!.n], ended = !!journey && at!.n >= count, part = useLook(step);
  // Whoever moves through the guide keeps the focus in it. The application gives the focus to the heading of a page that it opens, which is right for its
  // own links; after a step of the guide it would take "Next" away from somebody at a keyboard. For the page that a step has opened it is given back, once.
  const guide = useRef<HTMLElement>(null), turned = useRef(false), [moves, setMoves] = useState(0);
  const mine = () => { const g = guide.current; (g?.querySelector<HTMLElement>('.demo__end') ?? g?.querySelector<HTMLElement>('.demo__next') ?? g?.querySelector('button'))?.focus({ preventScroll: true }); };
  useEffect(() => {
    const taken = (e: FocusEvent) => {
      if (!turned.current || !(e.target as Element).matches('main, main h1, main h2')) return;
      turned.current = false; const from = e.relatedTarget as HTMLElement | null;
      if (!from || from.matches(':disabled')) mine(); else if (guide.current?.contains(from)) from.focus({ preventScroll: true });
    };
    const elsewhere = (e: Event) => { if (!guide.current?.contains(e.target as Node)) turned.current = false; };
    document.addEventListener('focusin', taken); document.addEventListener('pointerdown', elsewhere, true);
    return () => { document.removeEventListener('focusin', taken); document.removeEventListener('pointerdown', elsewhere, true); };
  }, []);
  // The button that was pressed can be gone (Finish, Exit, a journey of the list) or have nothing left to do (Previous, at the first step).
  useEffect(() => { const e = document.activeElement; if (moves && (!guide.current?.contains(e) || e!.matches(':disabled'))) mine(); }, [moves]);
  const go = (v: At | null) => { setAt(v); save(v); setOpen(false); setMoves((n) => n + 1); const s = v && find(v.j)!.steps[v.n]; if (s) { turned.current = location.hash !== s.to; location.hash = s.to; scrollTo(0, 0); } };
  const list = (without?: string) => <ul>{JOURNEYS.filter((j) => j.id !== without).map((j) => <li key={j.id}><button type="button" onClick={() => go({ j: j.id, n: 0 })}><b>{j.name}</b><span>{j.who}, {j.steps.length} steps</span></button></li>)}</ul>;
  return (
    <aside ref={guide} className="demo" aria-label="About this demonstration">
      <div className="demo__bar">
        <p><b>Interactive demonstration — synthetic data. Not a live customer installation.</b></p>
        <div className="demo__links">
          <button type="button" aria-expanded={open} aria-controls="demo-journeys" onClick={() => setOpen(!open)}>Guided journeys</button>
          <a href="../">Experience Centre</a>
        </div>
      </div>
      {open ? (
        <div className="demo__panel" id="demo-journeys">
          <p>This is the Tropos Energy application with a portfolio of fictional facilities, seen through the eyes of their owner. You can open every page. Records cannot be changed, and nothing you enter is sent. The demonstration is set to 16 December 2026.</p>
          {list()}
          <p><button type="button" className="demo__plain" onClick={() => { setOpen(false); go(null); }}>Explore without a guide</button></p>
        </div>
      ) : null}
      {journey && step ? (
        <section className="demo__step" aria-label={`Guided journey: ${journey.name}`}>
          <div className="demo__text">
            <ol className="demo__progress" aria-hidden="true">{journey.steps.map((s, i) => <li key={s.h} className={i < at!.n ? 'is-done' : i === at!.n ? 'is-now' : ''} />)}</ol>
            <div role="status"><small>{journey.name}, step {at!.n + 1} of {count}</small><h2>{step.h}</h2><p>{step.p}</p></div>
            {part && !roomy() ? <button type="button" className="demo__plain demo__show" onClick={() => reveal(part)}>Show the marked section</button> : null}
          </div>
          <div className="demo__move">
            <button type="button" disabled={at!.n === 0} onClick={() => go({ j: at!.j, n: at!.n - 1 })}>Previous</button>
            <button type="button" className="demo__next" onClick={() => go({ j: at!.j, n: at!.n + 1 })}>{at!.n + 1 < count ? 'Next' : 'Finish'}</button>
            <button type="button" className="demo__plain" onClick={() => go(null)}>Exit the guide</button>
          </div>
        </section>
      ) : null}
      {journey && ended ? (
        <section className="demo__panel demo__end" aria-label="End of the journey" tabIndex={-1}>
          <div role="status"><small>{journey.name}, completed</small><h2>How could Tropos Energy support your installation?</h2></div>
          <p>REAP would be glad to discuss it. These links open your own email program; nothing from this demonstration is included.</p>
          <div className="demo__move"><a className="demo__next" href={MAIL.discuss}>Discuss your installation</a><a href={MAIL.pilot}>Express interest in a pilot</a><a href="../">Return to the Experience Centre</a></div>
          <p>Or continue with another journey:</p>
          {list(journey.id)}
          <p className="demo__move"><button type="button" className="demo__plain" onClick={() => go({ j: journey.id, n: 0 })}>Restart this journey</button><button type="button" className="demo__plain" onClick={() => go(null)}>Explore without a guide</button></p>
        </section>
      ) : null}
    </aside>
  );
}
