// The public demonstration of Tropos Energy (docs/115): the real application, and in place of the server the answers that were recorded when this was
// built. Built by `npm run build:public-demo`; the normal build of the application does not contain any of it.
import { createRoot } from 'react-dom/client';
import '@fontsource/archivo/400.css';
import '@fontsource/archivo/500.css';
import '@fontsource/archivo/600.css';
import '@fontsource/archivo/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@tropos/design-tokens/tokens.css';
import '@tropos/ui-web/ui.css';
import '../src/template.css';
import './demo.css';
import recorded from './recorded/answers.json?url';
import { createAnswers, stopClock, type Recording } from './answers';
import { Notice } from './notice';

const real = globalThis.fetch.bind(globalThis);
createRoot(document.getElementById('notice')!).render(<Notice />);
try {
  const r = await real(recorded); if (!r.ok) throw new Error(String(r.status));
  const rec = await r.json() as Recording;
  // For the tests: every question that had no recorded answer.
  const unanswered: string[] = []; (globalThis as { troposDemoUnanswered?: string[] }).troposDemoUnanswered = unanswered;
  const answer = createAnswers(rec, (key) => unanswered.push(key));
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    // Everything the application asks begins with /api. There is no other request to make, so none is let through.
    return url.pathname.startsWith('/api/') || url.pathname.startsWith('/bff') ? answer(url, init) : Promise.reject(new TypeError('The demonstration sends nothing.'));
  };
  stopClock(rec.now);
  const { EnergyApp } = await import('../src/EnergyApp');
  createRoot(document.getElementById('root')!).render(<EnergyApp />);
} catch {
  document.getElementById('root')!.innerHTML = '<p role="alert" style="padding:24px;font:400 15px/1.5 Archivo,sans-serif">The demonstration could not be loaded. Reload the page, or go back to the <a href="../">Experience Centre</a>.</p>';
}
