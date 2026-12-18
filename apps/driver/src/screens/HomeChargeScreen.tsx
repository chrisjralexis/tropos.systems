import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { LiveDeferred } from '../components/live';
import { Card, LabelChip, ScreenHeader, SectionLabel, Toggle } from '../components/ui';
import HomeChargingLog from '../components/HomeChargingLog';

export default function HomeChargeScreen() {
  const {
    goAccount,
    goHistory,
    goWallet,
    startSession,
    schedule,
    toggleSchedule,
    solar,
    toggleSolar,
    homeCost,
    homeRate,
    currencyLabel,
    live,
    walletCurrencyCode,
  } = useApp();
  const insets = useSafeAreaInsets();
  const [preview, setPreview] = React.useState(!live);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader title="Home charging" onBack={goAccount} />
      {/* C.9.4.6: the live build offers a manual log; the connected-charger design below stays a labelled sample. */}
      {live ? <View style={{ marginBottom: 22 }}><HomeChargingLog defaultCurrency={walletCurrencyCode} /></View> : null}

      {/* C.9.5: the connected-charger and solar design is a separately labelled preview, collapsed in the live build so
          it is never read as the driver's data. The design demo build shows it open. */}
      <Pressable onPress={() => setPreview((v) => !v)} style={styles.previewToggle} accessibilityRole="button" accessibilityState={{ expanded: preview }}
        accessibilityHint={`${preview ? 'Hides' : 'Shows'} the design preview; it is not your data`}>
        <View style={{ flex: 1 }}>
          <Text style={styles.previewTitle}>Preview · connected home charger and solar</Text>
          <Text style={styles.previewSub}>Not available in this build. Sample figures, not your data.</Text>
        </View>
        <Text style={styles.previewChevron}>{preview ? '−' : '+'}</Text>
      </Pressable>
      {preview ? <>
      <LiveDeferred what="Connected home charger and solar scheduling" />

      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>REAP Home 7.4 kW</Text>
            <Text style={styles.heroMeta}>GND-HM-118 · MORNE JALOUX</Text>
          </View>
          <View style={styles.pluggedPill}>
            <View style={styles.pluggedDot} />
            <Text style={styles.pluggedText}>PLUGGED IN</Text>
          </View>
        </View>

        <View style={styles.heroPanel}>
          <Text style={styles.heroPanelText}>
            Waiting for the off-peak window. Charging starts at <Text style={styles.heroPanelStrong}>22:00</Text> and
            should reach 90% by 03:40.
          </Text>
          <Pressable style={styles.chargeNowBtn} onPress={startSession}>
            <Text style={styles.chargeNowText}>Charge now instead</Text>
          </Pressable>
        </View>
      </View>

      <View>
        <SectionLabel style={styles.sectionSpacing}>SCHEDULE</SectionLabel>
        <Card>
          <View style={[styles.row, styles.rowBorder]}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Off-peak only</Text>
              <Text style={styles.rowSub}>22:00 — 05:00, weekdays and weekends</Text>
            </View>
            <Toggle value={schedule} onToggle={toggleSchedule} label="Off-peak schedule" />
          </View>

          <View style={[styles.row, styles.rowBorder]}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Charge limit</Text>
              <Text style={styles.rowSub}>Stops at 90% to protect the battery</Text>
            </View>
            <Text style={styles.rowValue}>90%</Text>
          </View>

          <View style={styles.row}>
            <View style={styles.rowCopy}>
              <View style={styles.rowTitleWithChip}>
                <Text style={styles.rowTitle}>Solar surplus charging</Text>
                <LabelChip>FUTURE</LabelChip>
              </View>
              <Text style={styles.rowSub}>Use rooftop PV export before drawing from the grid</Text>
            </View>
            <Toggle value={solar} onToggle={toggleSolar} label="Solar charging" />
          </View>
        </Card>
      </View>

      <View>
        <SectionLabel style={styles.sectionSpacing}>THIS MONTH AT HOME</SectionLabel>
        <View style={styles.statsGrid}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>96</Text>
            <Text style={styles.statLabel}>kWh</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{homeCost}</Text>
            <Text style={styles.statLabel}>{currencyLabel} on your utility bill</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{homeRate}</Text>
            <Text style={styles.statLabel}>{currencyLabel} / kWh average</Text>
          </View>
        </View>
        <Text style={styles.statsNote}>
          Home energy is metered by the charger and read from your household supply, so it appears on your utility bill
          rather than your Tropos wallet.
        </Text>
      </View>

      <View style={styles.reimbursementCard}>
        <View style={styles.reimbursementTop}>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>Employer reimbursement</Text>
            <Text style={styles.rowSub}>
              96 kWh of home charging submitted for September at {homeRate} {currencyLabel} / kWh
            </Text>
          </View>
          <View style={styles.submittedPill}>
            <Text style={styles.submittedText}>SUBMITTED</Text>
          </View>
        </View>
        <View style={styles.reimbursementActions}>
          <Pressable style={styles.secondaryBtn} onPress={goHistory}>
            <Text style={styles.secondaryBtnText}>View claim</Text>
          </Pressable>
          <Pressable style={styles.secondaryBtn} onPress={goWallet}>
            <Text style={styles.secondaryBtnText}>Guest access</Text>
          </Pressable>
        </View>
      </View>
      </> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  previewToggle: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 16, paddingVertical: 12, borderRadius: radii.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderDashed, backgroundColor: colors.offWhite, marginBottom: 16, gap: 12 },
  previewTitle: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  previewSub: { marginTop: 2, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textMuted },
  previewChevron: { fontFamily: fonts.mono.medium, fontSize: 22, color: colors.textMuted, width: 24, textAlign: 'center' },
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16 },
  hero: { backgroundColor: colors.tealDeep, borderRadius: 16, padding: 18 },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  heroTitle: { fontFamily: fonts.archivo.semibold, fontSize: 16.5, color: colors.textOnDark },
  heroMeta: { marginTop: 5, fontFamily: fonts.mono.medium, fontSize: 10.5, letterSpacing: 1, color: colors.textOnDarkMuted }, // C.3: on the dark hero (was textMuted, 2.4:1)
  pluggedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 5,
    paddingHorizontal: 9,
    backgroundColor: colors.tealRingTrack,
    borderRadius: 7,
  },
  pluggedDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.lime },
  pluggedText: { fontFamily: fonts.mono.semibold, fontSize: 9.5, letterSpacing: 0.8, color: colors.lime },
  heroPanel: {
    marginTop: 16,
    paddingVertical: 13,
    paddingHorizontal: 14,
    backgroundColor: colors.tealSurfaceDark,
    borderWidth: 1,
    borderColor: colors.tealBorderDarker,
    borderRadius: 12,
  },
  heroPanelText: { fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 19, color: colors.textOnDarkMuted },
  heroPanelStrong: { fontFamily: fonts.archivo.semibold, color: colors.textOnDark },
  chargeNowBtn: {
    marginTop: 12,
    height: 42,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: colors.tealBorderDark,
    borderRadius: 10,
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chargeNowText: { fontFamily: fonts.archivo.semibold, fontSize: 13, color: colors.textOnDark },
  sectionSpacing: { marginBottom: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowCopy: { flex: 1, paddingRight: 12 },
  rowTitle: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  rowTitleWithChip: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  rowSub: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 17.5, color: colors.textFaint },
  rowValue: { fontFamily: fonts.mono.semibold, fontSize: 14.5, color: colors.textPrimary },
  statsGrid: { flexDirection: 'row', gap: 8 },
  statCard: {
    flex: 1,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 13,
  },
  statValue: { fontFamily: fonts.mono.semibold, fontSize: 19, color: colors.textPrimary },
  statLabel: { marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 11, color: colors.textFaint },
  statsNote: { marginTop: 10, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 19, color: colors.textFaint },
  reimbursementCard: {
    paddingVertical: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  reimbursementTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  submittedPill: { paddingVertical: 4, paddingHorizontal: 8, backgroundColor: colors.tealTint, borderRadius: 6 },
  submittedText: { fontFamily: fonts.mono.semibold, fontSize: 9.5, color: colors.teal },
  reimbursementActions: { marginTop: 13, flexDirection: 'row', gap: 8 },
  secondaryBtn: {
    height: 42,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.screenBg,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 13, color: colors.textPrimary },
});
