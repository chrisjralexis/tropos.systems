import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { LabelChip, ScreenHeader } from '../components/ui';

const LINK_DOT: Record<string, string> = {
  live: colors.success,
  stale: colors.amber,
  lost: colors.danger,
  manual: colors.chipMuted,
};

/** Connection-line text colour, which differs on the dark active card. */
function linkTextColor(link: string, active: boolean) {
  if (link === 'live') return active ? '#7FD3B4' : colors.successText;
  if (link === 'stale') return active ? colors.amber : colors.amberInk;
  if (link === 'lost') return active ? '#E58A7D' : colors.dangerInk;
  return colors.textFaint;
}

export default function GarageScreen() {
  const { goAccount, goBack, goVehicle, goConnect, goEv, vehicles, selectVehicle, walletCurrencyLabel: currencyLabel, formatMoney, live, liveDriver } = useApp();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader title="Garage" onBack={() => { if (!goBack()) goAccount(); }} />

      <Text style={styles.intro}>
        The active vehicle sets connector filters, charge estimates and which receipts get tagged.
      </Text>

      {live && liveDriver.vehiclesLoaded && vehicles.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No vehicles yet</Text>
          <Text style={styles.emptyBody}>Add your car so Tropos can show the connectors it can use. If you drive a fleet vehicle, it appears here once your fleet manager assigns it to you.</Text>
        </View>
      ) : null}
      {msg ? <Text style={styles.msg} accessibilityRole="alert">{msg}</Text> : null}

      {vehicles.map((v, i) => {
        const fg = v.active ? colors.textOnDark : colors.textPrimary;
        const muted = v.active ? colors.textOnDarkMuted : colors.textFaint;
        return (
          <View key={v.id ?? v.plate} style={[styles.vehicleCard, v.active ? styles.vehicleCardActive : styles.vehicleCardInactive]}>
          <Pressable
            onPress={() => selectVehicle(i)}
            accessibilityRole="button"
            accessibilityHint={v.active ? 'Active vehicle' : 'Makes this the active vehicle'} accessibilityState={{ selected: !!v.active }}
          >
            <View style={styles.vehicleTop}>
              <View style={{ flex: 1 }}>
                <View style={styles.vehicleNameRow}>
                  <Text style={[styles.vehicleName, { color: fg }]}>{v.name}</Text>
                  <View style={[styles.tag, { backgroundColor: v.active ? colors.tealRingTrack : colors.tagNeutralBg }]}>
                    <Text style={[styles.tagText, { color: v.active ? colors.lime : colors.textFaint }]}>
                      {v.active ? 'ACTIVE' : 'TAP TO USE'}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.vehicleMeta, { color: muted }]}>
                  {v.plate} · {v.battery} · {v.connector}
                </Text>
                <View style={styles.linkRow}>
                  <View style={[styles.linkDot, { backgroundColor: LINK_DOT[v.link] }]} />
                  <Text style={[styles.linkLabel, { color: linkTextColor(v.link, v.active) }]}>{v.linkLabel}</Text>
                </View>
                {v.assignment ? <Text style={[styles.vehicleMeta, { color: muted }]}>{v.assignment}</Text> : null}
              </View>
              <Text style={[styles.vehicleSoc, { color: fg }]}>
                {v.soc == null ? '—' : v.soc}
                {v.soc != null && <Text style={[styles.vehicleSocUnit, { color: muted }]}>%</Text>}
              </Text>
            </View>

            <View
              style={[
                styles.track,
                { backgroundColor: v.active ? colors.tealBorderDarker : colors.divider },
              ]}
            >
              <View
                style={[
                  styles.bar,
                  { width: `${v.soc ?? 0}%`, backgroundColor: v.active ? colors.lime : colors.teal },
                ]}
              />
            </View>

            <View
              style={[
                styles.vehicleStats,
                { borderTopColor: v.active ? colors.tealBorderDarker : colors.divider },
              ]}
            >
              <View>
                <Text style={[styles.statValue, { color: fg }]}>{v.monthKwh}</Text>
                <Text style={[styles.statLabel, { color: muted }]}>kWh this month</Text>
              </View>
              <View>
                <Text style={[styles.statValue, { color: fg }]}>{v.monthSpendLabel ?? formatMoney(v.monthCostXcd)}</Text>
                <Text style={[styles.statLabel, { color: muted }]}>{v.monthSpendLabel ? 'Your spend this month' : `${currencyLabel} spend`}</Text>
              </View>
              <View>
                <Text style={[styles.statValue, { color: fg }]}>{v.sessions}</Text>
                <Text style={[styles.statLabel, { color: muted }]}>Sessions</Text>
              </View>
            </View>
          </Pressable>
            {live && v.ownership === 'personal' && v.id ? (
              confirmId === v.id ? (
                <View style={styles.removeRow}>
                  <Text style={[styles.removeText, { color: fg }]}>Remove {v.name} ({v.plate})? Past receipts keep it.</Text>
                  <Pressable style={styles.removeBtn} accessibilityRole="button" onPress={async () => { const e = await liveDriver.archiveVehicle(v.id!); setConfirmId(null); setMsg(e); }}>
                    <Text style={styles.removeBtnText}>Remove</Text>
                  </Pressable>
                  <Pressable style={styles.keepBtn} accessibilityRole="button" onPress={() => setConfirmId(null)}>
                    <Text style={[styles.keepBtnText, { color: fg }]}>Keep</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable style={styles.removeLink} accessibilityRole="button" accessibilityLabel={`Remove vehicle: ${v.name} ${v.plate}`} onPress={() => { setMsg(null); setConfirmId(v.id!); }}>
                  <Text style={[styles.removeLinkText, { color: v.active ? '#A9C6C5' : colors.textMuted }]}>Remove vehicle</Text>
                </Pressable>
              )
            ) : null}
          </View>
        );
      })}

      <View style={styles.actionRow}>
        <Pressable style={styles.connectBtn} onPress={goConnect} accessibilityRole="button">
          <Text style={styles.connectBtnText}>Connect a vehicle</Text>
        </Pressable>
        <Pressable style={styles.openEvBtn} onPress={goEv} accessibilityRole="button">
          <Text style={styles.openEvBtnText}>Open my EV</Text>
        </Pressable>
      </View>

      <Pressable style={styles.addBtn} onPress={goVehicle} accessibilityRole="button">
        <Text style={styles.addBtnText}>+ Add a vehicle</Text>
      </Pressable>

      <View style={styles.postMvpCard}>
        <View style={styles.postMvpHead}>
          <Text style={styles.postMvpTitle}>Plug &amp; charge</Text>
          <LabelChip>{live ? 'NOT AVAILABLE' : 'POST-MVP'}</LabelChip>
        </View>
        <Text style={styles.postMvpBody}>
          Authorise by vehicle ID so the charge starts without scanning. Requires an ISO 15118 capable vehicle.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  emptyCard: { marginTop: 18, padding: 16, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardBg },
  emptyTitle: { fontFamily: fonts.archivo.semibold, fontSize: 16, color: colors.textPrimary },
  emptyBody: { marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 13.5, lineHeight: 19, color: colors.textMuted },
  msg: { marginTop: 12, fontFamily: fonts.archivo.medium, fontSize: 13.5, lineHeight: 19, color: colors.dangerInk },
  removeLink: { marginTop: 8, minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  removeLinkText: { fontFamily: fonts.archivo.semibold, fontSize: 13 },
  removeRow: { marginTop: 10, gap: 8 },
  removeText: { fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 18 },
  removeBtn: { minHeight: 44, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  removeBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: '#fff' },
  keepBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  keepBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 14 },
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16 },
  intro: { fontFamily: fonts.archivo.regular, fontSize: 14, lineHeight: 21, color: colors.textMuted },
  vehicleCard: { borderRadius: 16, padding: 17, borderWidth: 1 },
  vehicleCardActive: { backgroundColor: colors.tealDeep, borderColor: colors.tealDeep },
  vehicleCardInactive: { backgroundColor: colors.cardBg, borderColor: colors.border },
  vehicleTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  vehicleNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  vehicleName: { fontFamily: fonts.archivo.semibold, fontSize: 17 },
  tag: { paddingVertical: 3, paddingHorizontal: 7, borderRadius: 5 },
  tagText: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 0.9 },
  vehicleMeta: { marginTop: 5, fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 1 },
  linkRow: { marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 7 },
  linkDot: { width: 7, height: 7, borderRadius: 4 },
  linkLabel: { fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 0.9 },
  actionRow: { flexDirection: 'row', gap: 9 },
  connectBtn: {
    flex: 1,
    height: 54,
    borderRadius: radii.lg,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: '#fff' },
  openEvBtn: {
    flex: 1,
    height: 54,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  openEvBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
  vehicleSoc: { fontFamily: fonts.mono.semibold, fontSize: 22 },
  vehicleSocUnit: { fontSize: 12 },
  track: { marginTop: 14, height: 5, borderRadius: 3, overflow: 'hidden' },
  bar: { height: 5, borderRadius: 3 },
  vehicleStats: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, flexDirection: 'row', gap: 22 },
  statValue: { fontFamily: fonts.mono.semibold, fontSize: 14 },
  statLabel: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 11 },
  addBtn: {
    height: 54,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderDashed,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.teal },
  postMvpCard: {
    paddingVertical: 14,
    paddingHorizontal: 15,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
  },
  postMvpHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  postMvpTitle: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textPrimary },
  postMvpBody: { marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18, color: colors.textFaint },
});
