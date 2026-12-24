// Development only: opens the situations of the design (offline, declined, faulted, interrupted).
import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { Scenario, useApp } from '../state/AppState';

/**
 * Development-only affordance for reaching the operational scenarios the design
 * specifies (offline, declined card, charger fault, interrupted session). In
 * production these states are driven by connectivity, the payments service and
 * charger telemetry, so this switcher is compiled out of release builds.
 */
const SCENARIOS: { key: Scenario; label: string; note: string }[] = [
  { key: 'normal', label: 'Normal', note: 'Everything reachable, card authorises, charger healthy.' },
  { key: 'offline', label: 'No signal', note: 'Cached data on Home, offline note on the session; QR start still works.' },
  { key: 'declined', label: 'Card declined', note: 'Start charging on the QR screen to see the declined-authorisation recovery.' },
  { key: 'fault', label: 'Charger fault', note: 'GND-GA-01 reported offline; Home offers the nearest alternative.' },
  { key: 'interrupted', label: 'Interrupted', note: 'Start a session and wait ~5 seconds — the vehicle stops accepting power.' },
  { key: 'stale', label: 'Vehicle data stale', note: 'The car has not reported in 3 h 40 m. Readings are shown as old, not as current.' },
  { key: 'lost', label: 'Vehicle data lost', note: 'The carmaker rejected our token. Charging still works; live readings stop.' },
];

export default function ScenarioSwitcher() {
  const { scenario, setScenario } = useApp();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable accessibilityRole="button"
        style={[styles.fab, { bottom: insets.bottom + 96 }]}
        onPress={() => setOpen(true)}
        hitSlop={10}
        accessibilityLabel={`Demo scenario: ${scenario}`}
      >
        <View style={[styles.fabDot, scenario !== 'normal' && styles.fabDotActive]} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
            <View style={styles.grabber} />
            <Text style={styles.title}>Demo scenario</Text>
            <Text style={styles.subtitle}>Development only — not part of the shipped app.</Text>

            <View style={styles.list}>
              {SCENARIOS.map((s) => {
                const active = s.key === scenario;
                return (
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: active }}
                    key={s.key}
                    style={[styles.option, active && styles.optionActive]}
                    onPress={() => {
                      setScenario(s.key);
                      setOpen(false);
                    }}
                  >
                    <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{s.label}</Text>
                    <Text style={[styles.optionNote, active && styles.optionNoteActive]}>{s.note}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 10,
    width: 20,
    height: 20,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(14,46,48,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 900,
  },
  fabDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(246,245,242,0.7)' },
  fabDotActive: { backgroundColor: colors.lime },
  backdrop: { flex: 1, backgroundColor: 'rgba(10,37,39,0.55)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.screenBg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  grabber: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    alignSelf: 'center',
    marginBottom: 16,
  },
  title: { fontFamily: fonts.archivo.semibold, fontSize: 20, color: colors.textPrimary },
  subtitle: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textFaint },
  list: { marginTop: 16, gap: 8 },
  option: {
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: 13,
  },
  optionActive: { backgroundColor: colors.tealDeep, borderColor: colors.tealDeep },
  optionLabel: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
  optionLabelActive: { color: colors.textOnDark },
  optionNote: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18, color: colors.textFaint },
  optionNoteActive: { color: colors.textOnDarkMuted },
});
