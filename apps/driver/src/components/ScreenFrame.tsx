// The change from one screen to the next (C.10.6): a short fade and rise, the same 180 ms as in the web applications. It
// delays nothing: the new screen is there and can be used at once. None for people who asked their device for less motion,
// and none on a phone for screens that hold a native map or camera view, which must not be faded.
import React, { useLayoutEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform } from 'react-native';
import type { Screen } from '../state/AppState';
import { useBrowser } from '../state/browser';

const HOLDS_NATIVE_VIEW: ReadonlySet<Screen> = new Set(['map', 'directions', 'scan']);
let reduced = true; // until the device has answered
AccessibilityInfo.isReduceMotionEnabled().then((v) => { reduced = v; }).catch(() => { /* stay without movement */ });
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { reduced = v; });

export function ScreenFrame({ screen, goBack, children }: { screen: Screen; goBack: () => boolean; children: React.ReactNode }) {
  useBrowser(screen, goBack);
  const shown = useRef(new Animated.Value(1)).current;
  const last = useRef(screen);
  useLayoutEffect(() => {
    if (last.current === screen) return;
    last.current = screen;
    if (reduced || (Platform.OS !== 'web' && HOLDS_NATIVE_VIEW.has(screen))) { shown.setValue(1); return; }
    shown.setValue(0);
    const move = Animated.timing(shown, { toValue: 1, duration: 180, easing: Easing.bezier(0.2, 0, 0, 1), useNativeDriver: Platform.OS !== 'web' });
    move.start();
    return () => { move.stop(); shown.setValue(1); };
  }, [screen, shown]);
  const translateY = shown.interpolate({ inputRange: [0, 1], outputRange: [6, 0] });
  return <Animated.View nativeID="screen" style={{ flex: 1, opacity: shown, transform: [{ translateY }] }}>{children}</Animated.View>;
}
