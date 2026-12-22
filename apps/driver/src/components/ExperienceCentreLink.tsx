// "Back to the Experience Centre" for evaluators on the web build with development sign-in only (Phase 6.7.3), the
// same rule as Energy and Transition. Never shown on native builds or with OIDC sign-in (staging, production).
// React Native primitives only; the URL comes from the shared, environment-aware helper (no hard-coded host).
import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text } from 'react-native';
import { experienceCentreUrl } from '@tropos/shared';
import { colors, fonts } from '../theme';
import { IS_LIVE } from '../data/config';
import { authConfig } from '../data/auth';

export function ExperienceCentreLink() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web' || !IS_LIVE || typeof window === 'undefined') return;
    let on = true;
    authConfig().then((c) => on && setShow(c.mode === 'dev')).catch(() => { /* hidden when unknown */ });
    return () => { on = false; };
  }, []);
  if (!show) return null;
  const url = experienceCentreUrl(window.location);
  return (
    <Pressable onPress={() => void Linking.openURL(url)} accessibilityRole="link" accessibilityLabel="Back to the Tropos Experience Centre" style={s.link}>
      <Text style={s.text}>← Tropos Experience Centre</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  link: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 12, minHeight: 44, justifyContent: 'center' },
  text: { fontFamily: fonts.archivo.regular, fontSize: 13, color: colors.textSecondary, textDecorationLine: 'underline' },
});
