import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { Toggle } from '../components/ui';

export default function ConsentScreen() {
  const { goConnect, goBack, goGarage, scopes: allScopes, toggleScope, authoriseVehicle, live, vehicles, activeVehicleIndex } = useApp();
  // Live: Tropos has no vehicle-control capability, so the control scope is never offered.
  const scopes = live ? allScopes.filter((x) => x.key !== 'ctrl') : allScopes;
  const veh = vehicles[activeVehicleIndex] ?? vehicles[0] ?? null;
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 40 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <Pressable style={styles.backBtn} onPress={() => { if (!goBack()) goConnect(); }} hitSlop={6} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={styles.backChevron}>‹</Text>
        </Pressable>
        <Text style={styles.title}>What Tropos would{'\n'}like to access</Text>
      </View>

      <View style={styles.providerCard}>
        <View style={styles.providerChip}>
          <Text style={styles.providerChipText}>{live ? 'SIM' : 'BYD'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.providerName}>{live ? (veh ? `${veh.name} · ${veh.plate}` : 'No vehicle selected') : 'BYD Atto 3'}</Text>
          <Text style={styles.providerNote}>{live ? 'Simulated data feed (beta). Nothing is read from your car.' : 'You will sign in at BYD, not here'}</Text>
        </View>
      </View>

      <View style={styles.scopeList}>
        {scopes.map((scope) => (
          <View key={scope.key} style={styles.scopeCard}>
            <View style={styles.scopeRow}>
              <View style={styles.scopeCopy}>
                <View style={styles.scopeNameRow}>
                  <Text style={styles.scopeName}>{scope.name}</Text>
                  <View style={[styles.tag, scope.required ? styles.tagRequired : styles.tagOptional]}>
                    <Text style={[styles.tagText, scope.required ? styles.tagTextRequired : styles.tagTextOptional]}>
                      {scope.tag}
                    </Text>
                  </View>
                </View>
                <Text style={styles.scopeWhy}>{scope.why}</Text>
              </View>
              <Toggle value={scope.on} onToggle={() => toggleScope(scope.key)} disabled={scope.required} label={scope.name} />
            </View>
          </View>
        ))}
      </View>

      <View style={styles.notice}>
        <Text style={styles.noticeText}>
          {live ? 'Read-only. Tropos cannot start, stop, unlock or otherwise control your vehicle. Location is off by default and the app works without it. ' : 'Location and remote control are off by default and the app works without them. '}Granting a permission is
          recorded with the date and the version of the notice you agreed to — you can see that record, and change your
          mind, in Privacy &amp; data.
        </Text>
      </View>

      <View style={styles.actions}>
        <Pressable style={[styles.primaryBtn, live && !veh && { opacity: 0.5 }]} onPress={authoriseVehicle} disabled={live && !veh} accessibilityRole="button">
          <Text style={styles.primaryBtnText}>{live ? (veh ? 'Share simulated data for this vehicle' : 'Add a vehicle first') : 'Continue to BYD to sign in'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.ghostBtn} onPress={goGarage}>
          <Text style={styles.ghostBtnText}>Not now</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16, flexGrow: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backChevron: { fontSize: 20, lineHeight: 22, color: colors.textPrimary },
  title: {
    fontFamily: fonts.archivo.semibold,
    fontSize: 22,
    lineHeight: 25,
    letterSpacing: -0.44,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  providerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  providerChip: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#F1F0EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerChipText: { fontFamily: fonts.mono.semibold, fontSize: 11, color: colors.textSecondary },
  providerName: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
  providerNote: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textFaint },
  scopeList: { gap: 9 },
  scopeCard: {
    paddingVertical: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  scopeRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  scopeCopy: { flex: 1, paddingRight: 8 },
  scopeNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  scopeName: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  scopeWhy: { marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18.5, color: colors.textFaint },
  tag: { paddingVertical: 3, paddingHorizontal: 7, borderRadius: 5 },
  tagRequired: { backgroundColor: colors.tealTint },
  tagOptional: { backgroundColor: colors.tagNeutralBg },
  tagText: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 0.9 },
  tagTextRequired: { color: colors.teal },
  tagTextOptional: { color: colors.textSecondary },
  notice: { paddingVertical: 14, paddingHorizontal: 16, backgroundColor: '#F1F0EB', borderRadius: 13 },
  noticeText: { fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 20, color: colors.textMuted },
  actions: { marginTop: 'auto', gap: 9 },
  primaryBtn: {
    height: 56,
    borderRadius: 13,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16.5, color: '#fff' },
  ghostBtn: { height: 48, alignItems: 'center', justifyContent: 'center' },
  ghostBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textMuted },
});
