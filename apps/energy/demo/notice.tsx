// The bar above the public demonstration: what this is (always visible), the way back, and the guided journeys.
import { useEffect, useState } from 'react';
import { JOURNEYS } from './journeys';

const KEY = 'tropos.demo.step';
const saved = () => { try { const [j, n] = (sessionStorage.getItem(KEY) ?? '').split(':'); const x = JOURNEYS.find((y) => y.id === j); return x && Number(n) < x.steps.length ? { j: x.id, n: Number(n) } : null; } catch { return null; } };
const save = (v: { j: string; n: number } | null) => { try { if (v) sessionStorage.setItem(KEY, `${v.j}:${v.n}`); else sessionStorage.removeItem(KEY); } catch { /* the guide then starts again after a reload */ } };

export function Notice() {
  const [at, setAt] = useState(() => {
    // The Experience Centre links to a journey (?journey=owner). The address is then used up: a reload goes on where the visitor was.
    const x = JOURNEYS.find((j) => j.id === new URLSearchParams(location.search).get('journey')); if (!x) return saved();
    history.replaceState(null, '', location.pathname + x.steps[0]!.to); save({ j: x.id, n: 0 }); return { j: x.id, n: 0 };
  });
  const [open, setOpen] = useState(!at && location.hash.length < 3);
  useEffect(() => { const f = () => setOpen(false); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []); // somebody who looks around needs the room
  const journey = JOURNEYS.find((x) => x.id === at?.j), step = journey?.steps[at!.n];
  const go = (v: { j: string; n: number } | null) => { setAt(v); save(v); setOpen(false); if (v) { location.hash = JOURNEYS.find((x) => x.id === v.j)!.steps[v.n]!.to; scrollTo(0, 0); } };
  return (
    <aside className="demo" aria-label="About this demonstration">
      <div className="demo__bar">
        <p><b>Interactive demonstration — synthetic data. Not a live customer installation.</b></p>
        <div className="demo__links">
          <button type="button" aria-expanded={open} aria-controls="demo-journeys" onClick={() => setOpen(!open)}>Guided journeys</button>
          <a href="../">Experience Centre</a>
        </div>
      </div>
      {open ? (
        <div className="demo__panel" id="demo-journeys">
          <p>This is Tropos Energy itself, with invented facilities. You see what their owner would see. Everything can be opened; changes are not possible here, and what you do is not stored or sent anywhere. The date is always 16 December 2026.</p>
          <ul>{JOURNEYS.map((j) => <li key={j.id}><button type="button" onClick={() => go({ j: j.id, n: 0 })}><b>{j.name}</b><span>{j.who} · {j.steps.length} steps</span></button></li>)}</ul>
          <p><button type="button" className="demo__plain" onClick={() => { setOpen(false); go(null); }}>Look around without a guide</button></p>
        </div>
      ) : null}
      {journey && step ? (
        <section className="demo__step" aria-label={`Guided journey: ${journey.name}`}>
          <div role="status"><small>{journey.name} · step {at!.n + 1} of {journey.steps.length}</small><h2>{step.h}</h2><p>{step.p}</p></div>
          <div className="demo__move">
            <button type="button" disabled={at!.n === 0} onClick={() => go({ j: at!.j, n: at!.n - 1 })}>Back</button>
            {at!.n + 1 < journey.steps.length ? <button type="button" className="demo__next" onClick={() => go({ j: at!.j, n: at!.n + 1 })}>Next</button>
              : <button type="button" className="demo__next" onClick={() => { go(null); setOpen(true); scrollTo(0, 0); }}>Finish</button>}
            <button type="button" className="demo__plain" onClick={() => go(null)}>Close the guide</button>
          </div>
        </section>
      ) : null}
    </aside>
  );
}
