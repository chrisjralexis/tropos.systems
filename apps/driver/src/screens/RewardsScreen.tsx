import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { DeferredBanner } from '../components/live';
import { Card, ScreenHeader, SectionLabel } from '../components/ui';

const REFERRALS = [
  { name: 'M. Joseph', note: 'Charged 24 kWh · credited', credited: true },
  { name: 'D. Francis', note: 'Charged 61 kWh · credited', credited: true },
  { name: 'K. Bain', note: 'Signed up 6 Sep · no charge yet', credited: false },
];

export default function RewardsScreen() {
  const { live } = useApp();
  return live ? <LiveRewards /> : <DemoRewards />;
}

/** Live: no credit, code or friends exist, so none are shown (the sample figures looked like the driver's own). */
function LiveRewards() {
  const { goAccount } = useApp();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}>
      <ScreenHeader title="Refer &amp; earn" onBack={goAccount} />
      <DeferredBanner what="Rewards" body="Tropos has no referral credit or loyalty points yet. You have not earned or lost anything, and there is no code to share." />
    </ScrollView>
  );
}

function DemoRewards() {
  const { goAccount, referralCredit, referBonus, currencyLabel, copyCode, copyLabel } = useApp();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader title="Refer &amp; earn" onBack={goAccount} />

      <View style={styles.loyaltyCard}>
        <View style={styles.loyaltyHead}>
          <SectionLabel>LOYALTY · KWH ACCUMULATED</SectionLabel>
          <View style={styles.tierPill}>
            <Text style={styles.tierPillText}>TIER 2</Text>
          </View>
        </View>
        <View style={styles.loyaltyAmountRow}>
          <Text style={styles.loyaltyAmount}>842</Text>
          <Text style={styles.loyaltyUnit}>kWh lifetime</Text>
        </View>
        <View style={styles.loyaltyTrack}>
          <View style={styles.loyaltyBar} />
        </View>
        <View style={styles.loyaltyFooter}>
          <Text style={styles.loyaltyFooterText}>158 kWh to Tier 3</Text>
          <Text style={styles.loyaltyFooterText}>5% off public tariff</Text>
        </View>
      </View>

      <View style={styles.hero}>
        <SectionLabel style={styles.heroEyebrow}>CREDIT EARNED</SectionLabel>
        <View style={styles.heroAmountRow}>
          <Text style={styles.heroAmount}>{referralCredit}</Text>
          <Text style={styles.heroCurrency}>{currencyLabel}</Text>
        </View>
        <Text style={styles.heroNote}>Applied automatically to your next sessions</Text>
        <View style={styles.heroStats}>
          <View>
            <Text style={styles.heroStatValue}>3</Text>
            <Text style={styles.heroStatLabel}>Friends charging</Text>
          </View>
          <View>
            <Text style={styles.heroStatValue}>1</Text>
            <Text style={styles.heroStatLabel}>Invited, not charged</Text>
          </View>
        </View>
      </View>

      <View style={styles.codeCard}>
        <SectionLabel>YOUR CODE</SectionLabel>
        <View style={styles.codeRow}>
          <View style={styles.codeField}>
            <Text style={styles.codeText}>TROPOS-AC482</Text>
          </View>
          <Pressable accessibilityRole="button" style={styles.copyBtn} onPress={copyCode}>
            <Text style={styles.copyBtnText}>{copyLabel}</Text>
          </Pressable>
        </View>
        <Text style={styles.codeNote}>
          Your friend gets {currencyLabel} {referBonus} off their first charge. You get {currencyLabel} {referBonus}{' '}
          once they charge 10 kWh.
        </Text>
      </View>

      <View>
        <SectionLabel style={styles.sectionSpacing}>RECENT</SectionLabel>
        <Card>
          {REFERRALS.map((r, i) => (
            <View key={r.name} style={[styles.referralRow, i < REFERRALS.length - 1 && styles.referralRowBorder]}>
              <View>
                <Text style={styles.referralName}>{r.name}</Text>
                <Text style={r.credited ? styles.referralNoteCredited : styles.referralNote}>{r.note}</Text>
              </View>
              {r.credited ? (
                <Text style={styles.referralAmount}>+{referBonus}</Text>
              ) : (
                <Text style={styles.referralPending}>PENDING</Text>
              )}
            </View>
          ))}
        </Card>
      </View>

      <Pressable accessibilityRole="button" style={styles.shareBtn} onPress={copyCode}>
        <Text style={styles.shareBtnText}>Share your code</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16 },
  loyaltyCard: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 18,
  },
  loyaltyHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  tierPill: { paddingVertical: 4, paddingHorizontal: 8, backgroundColor: colors.tealTint, borderRadius: 6 },
  tierPillText: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 0.8, color: colors.teal },
  loyaltyAmountRow: { marginTop: 12, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  loyaltyAmount: { fontFamily: fonts.mono.semibold, fontSize: 34, lineHeight: 36, color: colors.textPrimary },
  loyaltyUnit: { fontFamily: fonts.archivo.medium, fontSize: 13, color: colors.textFaint, paddingBottom: 4 },
  loyaltyTrack: { marginTop: 14, height: 6, borderRadius: 3, backgroundColor: colors.divider, overflow: 'hidden' },
  loyaltyBar: { width: '84%', height: 6, borderRadius: 3, backgroundColor: colors.teal },
  loyaltyFooter: { marginTop: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  loyaltyFooterText: { fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textFaint },
  hero: { backgroundColor: colors.tealDeep, borderRadius: 16, padding: 18 },
  heroEyebrow: { color: colors.textOnDarkMuted }, // C.3: on the dark hero (was textMuted, 2.4:1)
  heroAmountRow: { marginTop: 12, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  heroAmount: { fontFamily: fonts.mono.semibold, fontSize: 40, lineHeight: 42, color: colors.lime },
  heroCurrency: { fontFamily: fonts.archivo.medium, fontSize: 13, color: colors.textOnDarkMuted, paddingBottom: 5 },
  heroNote: { marginTop: 10, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textOnDarkMuted },
  heroStats: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.tealBorderDarker,
    flexDirection: 'row',
    gap: 24,
  },
  heroStatValue: { fontFamily: fonts.mono.semibold, fontSize: 18, color: colors.textOnDark },
  heroStatLabel: { marginTop: 5, fontFamily: fonts.archivo.regular, fontSize: 11, color: colors.textOnDarkMuted },
  codeCard: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: 16,
  },
  codeRow: { marginTop: 11, flexDirection: 'row', alignItems: 'center', gap: 9 },
  codeField: {
    flex: 1,
    height: 52,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderDashed,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeText: { fontFamily: fonts.mono.semibold, fontSize: 19, letterSpacing: 1.5, color: colors.textPrimary },
  copyBtn: {
    height: 52,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: '#fff' },
  codeNote: { marginTop: 12, fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 19.5, color: colors.textMuted },
  sectionSpacing: { marginBottom: 10 },
  referralRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  referralRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  referralName: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textPrimary },
  referralNote: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.textFaint },
  referralNoteCredited: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.successText },
  referralAmount: { fontFamily: fonts.mono.semibold, fontSize: 14, color: colors.textPrimary },
  referralPending: { fontFamily: fonts.mono.semibold, fontSize: 12, color: colors.textFaint },
  shareBtn: { height: 54, borderRadius: 13, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  shareBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16, color: colors.teal },
});
