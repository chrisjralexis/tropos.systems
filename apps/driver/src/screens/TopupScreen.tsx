import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { ScreenHeader } from '../components/ui';

export default function TopupScreen() {
  const {
    goWallet,
    balance,
    walletCurrencyLabel: currencyLabel,
    live,
    liveDriver,
    topupOptions,
    pickTopup,
    topupFee,
    topupTotal,
    topupDone,
    confirmTopup,
  } = useApp();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 40 }]}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader title="Top up" onBack={goWallet} />

      <Text style={styles.intro}>
        Balance today is <Text style={styles.introStrong}>{currencyLabel} {balance}</Text>. Top-ups are in your wallet&rsquo;s
        currency.{live ? ' The beta uses a payment simulator: no card details are collected and no real money moves.' : ''}
      </Text>

      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel={`Amount, ${currencyLabel}`}>
        {topupOptions.map((option) => (
          <Pressable
            key={option.amount}
            style={[styles.amountBtn, option.selected && styles.amountBtnSelected]}
            onPress={() => pickTopup(option.amount)}
            accessibilityRole="radio"
            accessibilityState={{ checked: option.selected }}
            aria-checked={option.selected}
          >
            <Text style={[styles.amountValue, option.selected && styles.amountValueSelected]}>{option.label}</Text>
            {option.kwh != null ? <Text style={styles.amountKwh}>≈ {option.kwh} kWh</Text> : null}
          </Pressable>
        ))}
      </View>

      <View style={styles.summaryCard}>
        <View style={[styles.summaryRow, styles.summaryRowBorder]}>
          <Text style={styles.summaryLabel}>Pay with</Text>
          <Text style={styles.summaryValue}>{live ? 'Sandbox card (simulated)' : 'Visa ···· 4417'}</Text>
        </View>
        <View style={[styles.summaryRow, styles.summaryRowBorder]}>
          <Text style={styles.summaryLabel}>Processing fee</Text>
          <Text style={styles.summaryValue}>{topupFee}</Text>
        </View>
        <View style={[styles.summaryRow, styles.totalRow]}>
          <Text style={styles.totalLabel}>Total · {currencyLabel}</Text>
          <Text style={styles.totalValue}>{topupTotal}</Text>
        </View>
      </View>

      <View style={styles.footer}>
        {topupDone && (
          <View style={styles.successPanel}>
            <View style={styles.successDot} />
            <Text style={styles.successText}>
              Top-up successful. New balance {currencyLabel} {balance}.
            </Text>
          </View>
        )}
        <Pressable style={[styles.confirmBtn, live && liveDriver.busy.topup && { opacity: 0.6 }]} onPress={confirmTopup} disabled={live && liveDriver.busy.topup}
          accessibilityRole="button" accessibilityState={{ disabled: live && liveDriver.busy.topup, busy: live && liveDriver.busy.topup }}>
          <Text style={styles.confirmBtnText}>
            {live && liveDriver.busy.topup ? 'Adding…' : `Add ${currencyLabel} ${topupTotal}`}
          </Text>
        </Pressable>
        <Text style={styles.footerNote}>{live ? 'If the top-up is refused you will see why here; nothing is added and nothing is charged. Unused balance is refundable on request.' : 'Unused balance stays on your account and is refundable on request.'}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, flexGrow: 1 },
  intro: { marginTop: 22, fontFamily: fonts.archivo.regular, fontSize: 14.5, lineHeight: 22, color: colors.textMuted },
  introStrong: { fontFamily: fonts.archivo.semibold, color: colors.textPrimary },
  grid: { marginTop: 20, flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  amountBtn: {
    width: '48%',
    height: 76,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: radii.lg,
    justifyContent: 'center',
    paddingHorizontal: 16,
    gap: 5,
  },
  amountBtnSelected: { borderWidth: 1.5, borderColor: colors.teal, backgroundColor: colors.tealTint },
  amountValue: { fontFamily: fonts.mono.semibold, fontSize: 20, color: colors.textPrimary },
  amountValueSelected: { color: colors.teal },
  amountKwh: { fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.textFaint },
  summaryCard: {
    marginTop: 18,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  summaryRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  summaryLabel: { fontFamily: fonts.archivo.medium, fontSize: 14.5, color: colors.textMuted },
  summaryValue: { fontFamily: fonts.mono.semibold, fontSize: 14.5, color: colors.textPrimary },
  totalRow: { backgroundColor: colors.offWhite, paddingVertical: 16 },
  totalLabel: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
  totalValue: { fontFamily: fonts.mono.semibold, fontSize: 19, color: colors.textPrimary },
  footer: { marginTop: 'auto', paddingTop: 20, gap: 10 },
  successPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    paddingHorizontal: 15,
    backgroundColor: colors.successBg,
    borderRadius: 12,
  },
  successDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.success },
  successText: { flex: 1, fontFamily: fonts.archivo.medium, fontSize: 13.5, lineHeight: 19, color: colors.successText },
  confirmBtn: { height: 56, borderRadius: 13, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  confirmBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16.5, color: '#fff' },
  footerNote: { textAlign: 'center', fontFamily: fonts.archivo.regular, fontSize: 12, lineHeight: 18, color: colors.textFaint },
});
