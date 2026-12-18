import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { Card, Toggle } from '../components/ui';

export default function PermissionsScreen() {
  const { goEv, goGarage, scopes, toggleScope, sourceLabel, evUpdated, live, liveDriver, activeVehicleIndex } = useApp();
  const liveVeh = live ? liveDriver.vehicles[activeVehicleIndex] ?? liveDriver.vehicles[0] : undefined;
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <Pressable style={styles.backBtn} onPress={goEv} hitSlop={6}>
          <Text style={styles.backChevron}>‹</Text>
        </Pressable>
        <Text style={styles.title}>Vehicle permissions</Text>
      </View>

      {liveVeh?.telematics.consentId ? (
        <Card style={{ padding: 16 }}>
          <Text style={styles.provLabel}>{liveVeh.model} shares {liveVeh.telematics.scopes.join(', ') || '—'} with Tropos (read-only).</Text>
          <Pressable style={{ marginTop: 10 }} accessibilityRole="button" onPress={() => void liveDriver.revokeConsent(liveVeh.telematics.consentId!)}>
            <Text style={[styles.provValue, { color: colors.danger }]}>Stop sharing and erase this vehicle's data</Text>
          </Pressable>
        </Card>
      ) : null}

      <Card>
        <View style={[styles.provRow, styles.provRowBorder]}>
          <Text style={styles.provLabel}>Connected via</Text>
          <Text style={styles.provValue}>{sourceLabel}</Text>
        </View>
        <View style={[styles.provRow, styles.provRowBorder]}>
          <Text style={styles.provLabel}>Connected on</Text>
          <Text style={styles.provValueMono}>04 Aug 2026</Text>
        </View>
        <View style={styles.provRow}>
          <Text style={styles.provLabel}>Last accessed</Text>
          <Text style={styles.provValueMono}>{evUpdated}</Text>
        </View>
      </Card>

      <View style={styles.scopeList}>
        {scopes.map((scope) => (
          <View key={scope.key} style={styles.scopeCard}>
            <View style={styles.scopeRow}>
              <View style={styles.scopeCopy}>
                <View style={styles.scopeNameRow}>
                  <Text style={styles.scopeName}>{scope.name}</Text>
                  <Text style={[styles.scopeState, { color: scope.on ? colors.successText : colors.textFaint }]}>
                    {scope.on ? 'ON' : 'OFF'}
                  </Text>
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
          Phone location is a separate permission, granted to the app by your phone and used only to find nearby
          chargers. Vehicle location is this one — where the car is, read from the carmaker.
        </Text>
      </View>

      <Pressable style={styles.disconnectBtn} onPress={goGarage}>
        <Text style={styles.disconnectText}>Disconnect this vehicle</Text>
      </Pressable>
      <Text style={styles.disconnectNote}>
        Disconnecting stops all vehicle data immediately and deletes stored telemetry within 30 days. Your charging
        receipts are kept — they are accounting records.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16 },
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
  title: { fontFamily: fonts.archivo.semibold, fontSize: 22, letterSpacing: -0.44, color: colors.textPrimary, flexShrink: 1 },
  provRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  provRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  provLabel: { fontFamily: fonts.archivo.medium, fontSize: 14, color: colors.textMuted },
  provValue: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textPrimary },
  provValueMono: { fontFamily: fonts.mono.semibold, fontSize: 14, color: colors.textPrimary },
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
  scopeState: { fontFamily: fonts.mono.semibold, fontSize: 10, letterSpacing: 1 },
  scopeWhy: { marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18.5, color: colors.textFaint },
  notice: { paddingVertical: 14, paddingHorizontal: 16, backgroundColor: '#F1F0EB', borderRadius: 13 },
  noticeText: { fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 20, color: colors.textMuted },
  disconnectBtn: {
    height: 50,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disconnectText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.danger },
  disconnectNote: {
    marginTop: -6,
    textAlign: 'center',
    fontFamily: fonts.archivo.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textFaint,
  },
});
