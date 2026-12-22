import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { Card, LabelChip, ScreenHeader, SectionLabel, Toggle } from '../components/ui';
import { Button } from '../components/ds';

export default function WalletScreen() {
  const {
    goAccount,
    goTopup,
    goHistory,
    balance,
    balanceKwh,
    walletCurrencyLabel: currencyLabel,
    autoTopUp,
    toggleAutoTopUp,
    autoAmount,
    autoThreshold,
    hold,
    monthSpend,
    live,
    liveDriver,
    walletActivity,
  } = useApp();
  const [shown, setShown] = useState(6);
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader title="Wallet" onBack={goAccount} />

      <View style={styles.hero}>
        <SectionLabel style={styles.heroEyebrow}>PREPAID BALANCE</SectionLabel>
        <View style={styles.heroBalanceRow}>
          <Text style={styles.heroBalance}>{balance}</Text>
          <Text style={styles.heroCurrency}>{currencyLabel}</Text>
        </View>
        {live && liveDriver.balanceMinor == null ? <Text style={styles.heroNote}>Your balance could not be loaded yet.</Text>
          : balanceKwh != null ? <Text style={styles.heroNote}>≈ {balanceKwh} kWh at the price of the station you last opened</Text> : null}
        <View style={styles.heroActions}>
          <Pressable style={styles.topUpBtn} onPress={goTopup} accessibilityRole="button">
            <Text style={styles.topUpBtnText}>Top up</Text>
          </Pressable>
          <Pressable style={styles.statementsBtn} onPress={goHistory} accessibilityRole="button" accessibilityHint="Opens your charging history">
            <Text style={styles.statementsBtnText}>{live ? 'History' : 'Statements'}</Text>
          </Pressable>
        </View>
      </View>

      {!live ? (
      <View style={styles.autoRow}>
        <View style={styles.autoCopy}>
          <Text style={styles.rowTitle}>Auto top-up</Text>
          <Text style={styles.rowSub}>
            Add {autoAmount} when balance drops below {autoThreshold}
          </Text>
        </View>
        <Toggle value={autoTopUp} onToggle={toggleAutoTopUp} label="Automatic top-up" />
      </View>
      ) : (
      <View>
        <SectionLabel style={styles.sectionSpacing}>WALLET ACTIVITY</SectionLabel>
        <Card>
          {walletActivity.length === 0 ? <Text style={[styles.rowSub, { padding: 16 }]}>{liveDriver.balanceMinor == null ? 'Wallet activity could not be loaded yet.' : 'No top-ups, charges or refunds yet.'}</Text> : null}
          {walletActivity.slice(0, shown).map((l, i, a) => (
            <View key={l.key} style={[styles.activityRow, i < a.length - 1 && styles.cardRowBorder]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{l.title}</Text>
                <Text style={styles.rowSub}>{l.detail}</Text>
              </View>
              <Text style={[styles.activityAmount, l.credit && { color: colors.successText }]}>{l.amount}</Text>
            </View>
          ))}
        </Card>
        {walletActivity.length > shown ? <View style={{ marginTop: 8 }}><Button label="Show earlier activity" variant="secondary" onPress={() => setShown((n) => n + 20)} /></View> : null}
      </View>
      )}

      {live ? (
        <Card style={{ padding: 16 }}>
          <Text style={styles.rowTitle}>Beta sandbox payments</Text>
          <Text style={styles.rowSub}>
            Top-ups and charging use a payment simulator in the beta. No card details are collected and no real money moves. Automatic top-up, saved cards and employer billing are not in the beta.
          </Text>
        </Card>
      ) : (
      <>
      <View>
        <SectionLabel style={styles.sectionSpacing}>PAYMENT METHODS</SectionLabel>
        <Card>
          <View style={[styles.cardRow, styles.cardRowBorder]}>
            <View style={styles.cardLeft}>
              <View style={styles.brandChip}>
                <Text style={styles.brandChipText}>VISA</Text>
              </View>
              <View>
                <Text style={styles.cardNumber}>···· 4417</Text>
                <Text style={styles.cardExpiry}>Expires 04/28</Text>
              </View>
            </View>
            <View style={styles.defaultPill}>
              <Text style={styles.defaultPillText}>DEFAULT</Text>
            </View>
          </View>

          <View style={[styles.cardRow, styles.cardRowBorder]}>
            <View style={styles.cardLeft}>
              <View style={styles.brandChip}>
                <Text style={styles.brandChipTextSmall}>MC</Text>
              </View>
              <View>
                <Text style={styles.cardNumber}>···· 8820</Text>
                <Text style={styles.cardExpired}>Expired 08/26 — update card</Text>
              </View>
            </View>
            <Text style={styles.chevron}>›</Text>
          </View>

          <View style={[styles.cardRow, styles.cardRowBorder]}>
            <View style={styles.cardLeft}>
              <View style={styles.brandChip}>
                <Text style={styles.brandChipTextSmall}>PAY</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.walletMethodName}>Apple Pay · Google Pay</Text>
                <Text style={styles.cardExpiry}>Available at checkout on this device</Text>
              </View>
            </View>
            <View style={styles.readyPill}>
              <Text style={styles.readyPillText}>READY</Text>
            </View>
          </View>

          <View style={[styles.cardRow, styles.cardRowBorder]}>
            <View style={styles.cardLeft}>
              <View style={styles.brandChip}>
                <Text style={styles.brandChipTextSmall}>RFID</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardNumber}>TRP ···· 2290</Text>
                <Text style={styles.cardExpiry}>Charge tag · tap to start without a phone</Text>
              </View>
            </View>
            <Text style={styles.chevron}>›</Text>
          </View>

          <View style={styles.cardRow}>
            <Text style={styles.addMethod}>Add payment method</Text>
            <Text style={styles.addPlus}>+</Text>
          </View>
        </Card>
      </View>

      <View>
        <View style={styles.labelWithChip}>
          <SectionLabel>BILL TO EMPLOYER</SectionLabel>
          <LabelChip>POST-MVP</LabelChip>
        </View>
        <View style={styles.employerCard}>
          <View style={styles.autoCopy}>
            <Text style={styles.rowTitle}>Ministry of Infrastructure</Text>
            <Text style={styles.rowSub}>
              Work trips charge to the department budget. Personal trips use your card.
            </Text>
          </View>
          <View style={styles.linkedPill}>
            <Text style={styles.linkedPillText}>LINKED</Text>
          </View>
        </View>
      </View>

      <View>
        <SectionLabel style={styles.sectionSpacing}>PENDING AUTHORISATIONS</SectionLabel>
        <Card>
          <View style={[styles.cardRow, styles.cardRowBorder]}>
            <View>
              <Text style={styles.authTitle}>Hold · Grand Anse</Text>
              <Text style={styles.authSub}>Today 14:06 · releases in 3 days</Text>
            </View>
            <Text style={styles.authAmount}>{hold}</Text>
          </View>
          <View style={styles.cardRow}>
            <View>
              <Text style={styles.authTitle}>Released · Port Louis</Text>
              <Text style={styles.authSubSuccess}>5 Sep · settled at {monthSpend}</Text>
            </View>
            <Text style={styles.authAmountMuted}>0.00</Text>
          </View>
        </Card>
      </View>
      </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  activityRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingVertical: 13, paddingHorizontal: 16 },
  activityAmount: { fontFamily: fonts.mono.semibold, fontSize: 14, color: colors.textPrimary },
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16 },
  hero: { backgroundColor: colors.tealDeep, borderRadius: 16, padding: 18 },
  heroEyebrow: { color: colors.textOnDarkMuted },
  heroBalanceRow: { marginTop: 12, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  heroBalance: { fontFamily: fonts.mono.semibold, fontSize: 40, lineHeight: 42, color: colors.textOnDark },
  heroCurrency: { fontFamily: fonts.archivo.medium, fontSize: 13, color: colors.textOnDarkMuted, paddingBottom: 5 },
  heroNote: { marginTop: 10, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18, color: colors.textOnDarkMuted },
  heroActions: { marginTop: 16, flexDirection: 'row', gap: 9 },
  topUpBtn: { flex: 1, height: 48, borderRadius: 12, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  topUpBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.teal },
  statementsBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.tealBorderDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statementsBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textOnDark },
  autoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  autoCopy: { flex: 1, paddingRight: 12 },
  rowTitle: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  rowSub: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 17.5, color: colors.textFaint },
  sectionSpacing: { marginBottom: 10 },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  cardRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  cardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  brandChip: {
    width: 38,
    height: 26,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandChipText: { fontFamily: fonts.mono.semibold, fontSize: 11, color: colors.textSecondary },
  brandChipTextSmall: { fontFamily: fonts.mono.semibold, fontSize: 11, color: colors.textSecondary },
  walletMethodName: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  readyPill: { paddingVertical: 4, paddingHorizontal: 8, backgroundColor: colors.successBg, borderRadius: 6 },
  readyPillText: { fontFamily: fonts.mono.semibold, fontSize: 11, color: colors.successText },
  cardNumber: { fontFamily: fonts.mono.semibold, fontSize: 14.5, color: colors.textPrimary },
  cardExpiry: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.textFaint },
  cardExpired: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.danger },
  defaultPill: { paddingVertical: 4, paddingHorizontal: 8, backgroundColor: colors.tealTint, borderRadius: 6 },
  defaultPillText: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 0.8, color: colors.teal },
  chevron: { fontFamily: fonts.archivo.regular, fontSize: 14, color: colors.textFaint },
  addMethod: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.teal },
  addPlus: { fontFamily: fonts.archivo.regular, fontSize: 16, color: colors.teal },
  labelWithChip: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  employerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  linkedPill: { paddingVertical: 4, paddingHorizontal: 8, backgroundColor: colors.tealTint, borderRadius: 6 },
  linkedPillText: { fontFamily: fonts.mono.semibold, fontSize: 11, color: colors.teal },
  authTitle: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textPrimary },
  authSub: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.textFaint },
  authSubSuccess: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.successText },
  authAmount: { fontFamily: fonts.mono.semibold, fontSize: 14, color: colors.textPrimary },
  authAmountMuted: { fontFamily: fonts.mono.semibold, fontSize: 14, color: colors.textFaint },
});
