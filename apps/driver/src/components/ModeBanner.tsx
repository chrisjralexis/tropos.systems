// Says that figures are demonstration data, or that Core did not answer.
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../state/AppState';
import { colors, fonts } from '../theme';

/**
 * Honesty layer: in demo mode every reading (charger status, battery, prices)
 * comes from bundled fixtures, so a persistent chip says so. In live mode,
 * API failures surface as a dismissible alert instead of silently stale UI.
 */
export function ModeBanner() {
  const app = useApp();
  const insets = useSafeAreaInsets();
  return (
    <>
      <View pointerEvents="none" style={[styles.chip, { top: insets.top + 4 }]} accessibilityLabel={app.live ? 'Connected to Tropos sandbox' : 'Demo data — nothing is live'}>
        <Text style={styles.chipText}>{app.live ? 'SANDBOX' : 'DEMO DATA'}</Text>
      </View>
      {app.liveError && (
        <View style={[styles.toast, { top: insets.top + 28 }]} accessibilityRole="alert">
          <Text style={styles.toastText}>{app.liveError}</Text>
          <Pressable onPress={app.dismissLiveError} accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={10} style={styles.dismiss}>
            <Text style={styles.dismissText}>OK</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  chip: { position: 'absolute', alignSelf: 'center', backgroundColor: 'rgba(46,36,16,0.82)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, zIndex: 50 },
  chipText: { color: '#D8C79C', fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 0.8 },
  toast: { position: 'absolute', left: 12, right: 12, backgroundColor: colors.dangerTint, borderColor: colors.dangerBorder, borderWidth: 1, borderRadius: 12, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10, zIndex: 60 },
  toastText: { flex: 1, color: colors.dangerInk, fontFamily: fonts.archivo.medium, fontSize: 13 },
  dismiss: { minHeight: 32, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: colors.cardBg },
  dismissText: { color: colors.dangerInk, fontFamily: fonts.archivo.semibold, fontSize: 13 },
});
