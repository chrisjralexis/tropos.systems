import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';

export default function CompleteScreen() {
  const { liveCompleteView } = useApp();
  return liveCompleteView ? <LiveComplete /> : <DemoComplete />;
}

/** Live: the session as Tropos priced it, and what happened to the payment. "Paid" only when it was. */
function LiveComplete() {
  const { liveCompleteView: v, liveDriver, goHome, goIssue, goTopup, openReceipt, co2Line } = useApp();
  const insets = useSafeAreaInsets();
  if (!v) return null;
  const tone = v.payment.tone === 'ok' ? styles.statusDot : v.payment.tone === 'warn' ? styles.statusDotWarn : styles.statusDotMuted;
  const done = () => { liveDriver.clearEndedSession(); goHome(); };
  return (
    <ScrollView style={styles.container} contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 30, paddingBottom: insets.bottom + 30 }}>
      <View style={styles.statusRow}>
        <View style={tone} />
        <Text style={[styles.statusText, v.payment.tone === 'warn' && styles.statusTextWarn]} accessibilityRole="header">{v.headline}</Text>
      </View>
      {v.failed ? (
        <>
          <Text style={styles.headline}>Charging{'\n'}did not start</Text>
          <Text style={styles.subtitle}>{v.failureReason ?? 'The charger did not accept the session.'}{'\n'}{v.siteName}</Text>
        </>
      ) : (
        <>
          <Text style={styles.headline}>{v.kwh} kWh{'\n'}delivered</Text>
          <Text style={styles.subtitle}>{v.window}</Text>
          <View style={styles.card}>
            <Row label="Energy" value={`${v.kwh} kWh`} border />
            <Row label="Duration" value={v.elapsed} border />
            <Row label="Tariff" value={v.tariffLine} border />
            {v.sessionFee ? <Row label="Session fee" value={v.sessionFee} border /> : null}
            {v.idle ? <Row label="Idle fee" value={v.idle} border /> : null}
            <Row label="Subtotal" value={v.net} border />
            <Row label={v.taxLabel} value={v.tax} border />
            <View style={[styles.row, styles.totalRow]}>
              <Text style={styles.totalLabel}>Total · {v.currency}</Text>
              <Text style={styles.totalValue}>{v.total}</Text>
            </View>
          </View>
          <View style={styles.invoiceRow}>
            <Text style={styles.invoiceText}>{v.receiptLine}</Text>
          </View>
          <View style={styles.ecoBanner}>
            <Text style={styles.ecoText}>Estimate, not a measurement{'\n'}<Text style={styles.ecoTextStrong}>{co2Line}</Text></Text>
          </View>
        </>
      )}
      <View style={[styles.paidRow, v.payment.tone === 'warn' && styles.paidRowWarn]}>
        <Text style={[styles.paidText, { flex: 1 }]}>{v.payment.text}</Text>
        <Text style={[styles.settledText, v.payment.tone === 'warn' && styles.statusTextWarn, v.payment.tone === 'muted' && { color: colors.textMuted }]}>{v.payment.tag}</Text>
      </View>
      <View style={styles.bottom}>
        <View style={styles.actionsRow}>
          {v.receipt ? (
            <Pressable style={styles.actionBtn} onPress={() => openReceipt(v.receipt!)} accessibilityRole="button">
              <Text style={styles.actionBtnText}>View receipt</Text>
            </Pressable>
          ) : null}
          {v.payment.suggestTopup ? (
            <Pressable style={styles.actionBtn} onPress={goTopup} accessibilityRole="button">
              <Text style={styles.actionBtnText}>Top up wallet</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.actionBtn} onPress={goIssue} accessibilityRole="button">
            <Text style={styles.actionBtnText}>Report issue</Text>
          </Pressable>
        </View>
        <Pressable style={styles.doneBtn} onPress={done} accessibilityRole="button">
          <Text style={styles.doneBtnText}>Done</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function DemoComplete() {
  const {
    goHome,
    goIssue,
    openReceipt,
    finalKwh,
    finalElapsed,
    finalCost,
    finalCostXcd,
    finalNet,
    finalVat,
    endMinute,
    sessionWindow,
    invoiceLine,
    co2Line,
    paidLine,
    settledLabel,
    priceKwh,
    currencyLabel,
  } = useApp();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top + 30, paddingBottom: insets.bottom + 40 }]}>
      <View style={styles.statusRow}>
        <View style={styles.statusDot} />
        <Text style={styles.statusText}>SESSION COMPLETE · PAID</Text>
      </View>

      <Text style={styles.headline}>{finalKwh} kWh{'\n'}delivered</Text>
      <Text style={styles.subtitle}>
        {sessionWindow || `REAP Charge · Grand Anse · GND-GA-01\n12 Sep 2026, 14:06 — 14:${endMinute}`}
      </Text>

      <View style={styles.card}>
        <Row label="Energy" value={`${finalKwh} kWh`} border />
        <Row label="Duration" value={finalElapsed} border />
        <Row label="Tariff" value={`${priceKwh} / kWh`} border />
        <Row label="Idle fee" value="0.00" border />
        <Row label="Subtotal" value={finalNet} border />
        <Row label="VAT 15%" value={finalVat} border />
        <View style={[styles.row, styles.totalRow]}>
          <Text style={styles.totalLabel}>Total · {currencyLabel}</Text>
          <Text style={styles.totalValue}>{finalCost}</Text>
        </View>
      </View>

      <View style={styles.invoiceRow}>
        <Text style={styles.invoiceText}>{invoiceLine}</Text>
        <Text style={styles.invoicePdf}>PDF</Text>
      </View>

      <View style={styles.ecoBanner}>
        <Text style={styles.ecoText}>
          Charged on Grenada&rsquo;s grid mix{'\n'}
          <Text style={styles.ecoTextStrong}>{co2Line}</Text>
        </Text>
      </View>

      <View style={styles.paidRow}>
        <Text style={styles.paidText}>{paidLine}</Text>
        <Text style={styles.settledText}>{settledLabel}</Text>
      </View>

      <View style={styles.bottom}>
        <View style={styles.actionsRow}>
          <Pressable accessibilityRole="button"
            style={styles.actionBtn}
            onPress={() =>
              openReceipt({
                id: 'GND-GA-01',
                site: 'REAP Charge · Grand Anse',
                date: `12 Sep 2026 · 14:06`,
                vehicle: 'Kona Electric',
                kwh: finalKwh,
                costXcd: finalCostXcd,
              })
            }
          >
            <Text style={styles.actionBtnText}>View receipt</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.actionBtn} onPress={goIssue}>
            <Text style={styles.actionBtnText}>Report issue</Text>
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" style={styles.doneBtn} onPress={goHome}>
          <Text style={styles.doneBtnText}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Row({ label, value, border }: { label: string; value: string; border?: boolean }) {
  return (
    <View style={[styles.row, border && styles.rowBorder]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg, paddingHorizontal: 22 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.success },
  statusText: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 1.5, color: colors.successText, flexShrink: 1 },
  statusTextWarn: { color: colors.dangerInk },
  statusDotWarn: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.danger },
  statusDotMuted: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.textMuted },
  paidRowWarn: { borderColor: colors.danger },
  headline: { marginTop: 14, fontFamily: fonts.archivo.semibold, fontSize: 34, lineHeight: 37, letterSpacing: -0.7, color: colors.textPrimary },
  subtitle: { marginTop: 9, fontFamily: fonts.archivo.regular, fontSize: 14.5, lineHeight: 21, color: colors.textMuted },
  card: { marginTop: 24, backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowLabel: { fontFamily: fonts.archivo.medium, fontSize: 14.5, color: colors.textMuted },
  rowValue: { fontFamily: fonts.mono.semibold, fontSize: 14.5, color: colors.textPrimary },
  totalRow: { backgroundColor: colors.offWhite, paddingVertical: 16 },
  totalLabel: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
  totalValue: { fontFamily: fonts.mono.semibold, fontSize: 19, color: colors.textPrimary },
  invoiceRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
  },
  invoiceText: { flex: 1, fontFamily: fonts.archivo.regular, fontSize: 12, lineHeight: 17.5, color: colors.textFaint },
  invoicePdf: { fontFamily: fonts.mono.semibold, fontSize: 11.5, color: colors.teal },
  ecoBanner: { marginTop: 12, padding: 14, backgroundColor: colors.successBg, borderRadius: 13 },
  ecoText: { fontFamily: fonts.archivo.medium, fontSize: 13.5, lineHeight: 19, color: colors.successText },
  ecoTextStrong: { color: colors.success },
  paidRow: { marginTop: 12, padding: 14, backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  paidText: { fontFamily: fonts.archivo.medium, fontSize: 14, color: colors.textMuted },
  settledText: { fontFamily: fonts.mono.semibold, fontSize: 12, color: colors.successText },
  bottom: { marginTop: 'auto', paddingTop: 20, gap: 9 },
  actionsRow: { flexDirection: 'row', gap: 9 },
  actionBtn: { flex: 1, height: 48, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardBg, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  actionBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textPrimary },
  doneBtn: { height: 54, borderRadius: radii.md, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  doneBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16, color: '#fff' },
});
