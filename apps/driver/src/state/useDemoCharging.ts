// Demo-mode charging simulation (the design's ticker). Live mode uses useLiveDriver instead.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Scenario } from './AppState';

export function useDemoCharging(scenario: Scenario) {
  const [t, setT] = useState(0);
  const [soc, setSoc] = useState(34);
  const [resumed, setResumed] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // The ticker reads these through refs so a running interval sees current values.
  const scenarioRef = useRef(scenario);
  const resumedRef = useRef(resumed);
  scenarioRef.current = scenario;
  resumedRef.current = resumed;

  const clearTick = useCallback(() => {
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
  }, []);

  const begin = useCallback(() => {
    clearTick();
    setT(0);
    setSoc(34);
    setResumed(false);
    intervalRef.current = setInterval(() => {
      setT((prev) => {
        // Interrupted scenario: the vehicle stops accepting power at t >= 5 until the driver retries.
        if (scenarioRef.current === 'interrupted' && !resumedRef.current && prev >= 5) return prev;
        const next = prev + 1;
        setSoc(Math.min(92, 34 + next * 0.9));
        return next;
      });
    }, 900);
  }, [clearTick]);

  const reset = useCallback(() => { clearTick(); setT(0); setSoc(34); setResumed(false); }, [clearTick]);

  useEffect(() => clearTick, [clearTick]);

  return { t, soc, resumed, begin, stop: clearTick, reset, resume: () => setResumed(true) };
}
