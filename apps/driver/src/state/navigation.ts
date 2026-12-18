// Driver navigation history rules (pure, unit-tested).
// - Home and Welcome are roots: going there clears history; back from a root leaves the app (OS default).
// - Session and Complete are not "back" destinations: back from them returns Home (charging continues —
//   stopping is always an explicit action), and nothing navigates back into them.
// - Scan and Top-up are transient: back never returns into them after leaving.
import type { Screen } from './AppState';

const ROOTS: ReadonlySet<Screen> = new Set(['home', 'welcome']);
const NOT_BACK_TARGETS: ReadonlySet<Screen> = new Set(['session', 'complete', 'scan', 'topup', 'signin']);
const MAX = 20;

export function nextStack(stack: Screen[], from: Screen, to: Screen): Screen[] {
  if (to === from) return stack;
  if (ROOTS.has(to)) return [];
  const base = NOT_BACK_TARGETS.has(from) ? stack : [...stack, from];
  // Re-visiting a screen already in history pops back to it rather than growing a loop.
  const i = base.lastIndexOf(to);
  return (i >= 0 ? base.slice(0, i) : base).slice(-MAX);
}

export function backTarget(stack: Screen[], current: Screen): { screen: Screen; stack: Screen[] } | null {
  if (ROOTS.has(current)) return null;
  if (current === 'session' || current === 'complete') return { screen: 'home', stack: [] };
  const prev = stack.at(-1);
  if (prev) return { screen: prev, stack: stack.slice(0, -1) };
  return { screen: current === 'signin' || current === 'vehicle' ? 'welcome' : 'home', stack: [] };
}
