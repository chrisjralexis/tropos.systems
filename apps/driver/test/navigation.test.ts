import { describe, expect, it } from 'vitest';
import { backTarget, guardAction, nextStack, SCREEN_NAMES } from '../src/state/navigation';

describe('driver back navigation', () => {
  it('walks back through the path taken', () => {
    let s = nextStack([], 'home', 'map');
    s = nextStack(s, 'map', 'station');
    s = nextStack(s, 'station', 'directions');
    expect(backTarget(s, 'directions')).toEqual({ screen: 'station', stack: ['home', 'map'] });
  });
  it('roots exit; session and receipt go home; transient screens are skipped', () => {
    expect(backTarget([], 'home')).toBeNull();
    expect(backTarget([], 'welcome')).toBeNull();
    expect(backTarget(['home', 'map', 'station'], 'session')).toEqual({ screen: 'home', stack: [] });
    let s = nextStack(['home', 'map'], 'map', 'scan');
    s = nextStack(s, 'scan', 'station');
    expect(backTarget(s, 'station')?.screen).toBe('map');
    expect(nextStack(['home', 'map', 'station'], 'station', 'home')).toEqual([]);
  });
  it('revisiting a screen does not grow a loop, and a fresh deep screen falls back to home', () => {
    let s = nextStack([], 'home', 'account');
    s = nextStack(s, 'account', 'wallet');
    s = nextStack(s, 'wallet', 'account');
    expect(s).toEqual(['home']);
    expect(backTarget([], 'wallet')).toEqual({ screen: 'home', stack: [] });
    expect(backTarget([], 'signin')).toEqual({ screen: 'welcome', stack: [] });
  });
  it('in a browser, Back has an entry to use up on every screen that has somewhere to go back to, and none at the roots', () => {
    for (const screen of Object.keys(SCREEN_NAMES) as (keyof typeof SCREEN_NAMES)[]) {
      const goes = backTarget([], screen) !== null;
      expect(guardAction(screen, false), screen).toBe(goes ? 'add' : null);
      expect(guardAction(screen, true), screen).toBe(goes ? null : 'remove');
    }
  });
});
