// The receipt of one charging session.
import React from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { currencyLabel as curLabel, paymentWord, receiptAvailable } from '../state/chargingFlow';
import SessionQuestions from './SessionQuestions';

export default function ReceiptSheet() {
  const { receipt, closeReceipt, goIssue, priceKwh, currencyLabel, formatMoney, live, liveDriver } = useApp();
  const sessionId = (receipt as { sessionId?: string } | null)?.sessionId;

  return (
    <Modal visible={!!receipt} transparent animationType="fade" onRequestClose={closeReceipt}>
      <View style={styles.backdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={closeReceipt} />
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.grabber} />
          {receipt && (
            <>
              <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
              {live ? <Text style={[styles.meta, { marginBottom: 12 }]}>Sandbox receipt: chargers and payments are simulated. Not a tax invoice.</Text> : null}
              <View style={styles.header}>
                <View style={styles.markChip}>
                  <Image source={require('../../assets/reap/reap-mark.png')} style={styles.mark} resizeMode="contain" />
                </View>
                <View>
                  <Text style={styles.site}>{receipt.site}</Text>
                  <Text style={styles.meta}>
                    {receipt.date} · {receipt.id}
                  </Text>
                </View>
              </View>

              <View style={styles.card}>
                <Row label="Energy" value={`${receipt.kwh} kWh`} border />
                <Row label="Vehicle" value={receipt.vehicle} mono={false} border />
                {live ? <Row label="Payment" value={paymentWord(receipt.paymentStatus)} border /> : <Row label="Tariff" value={`${priceKwh} / kWh`} border />}
                <View style={[styles.row, styles.totalRow]}>
                  <Text style={styles.totalLabel}>Total · {live ? curLabel(receipt.currency ?? null) : currencyLabel}</Text>
                  <Text style={styles.totalValue}>{live && receipt.grossMinor === null ? 'Not priced' : formatMoney(receipt.costXcd)}</Text>
                </View>
              </View>

              <View style={styles.actionsRow}>
                {live && sessionId && receiptAvailable(receipt as never) ? (
                  <Pressable style={styles.secondaryBtn} onPress={() => void liveDriver.downloadReceipt(sessionId, `tropos-receipt-${receipt!.id}`)} accessibilityRole="button">
                    <Text style={styles.secondaryBtnText}>Download receipt</Text>
                  </Pressable>
                ) : live ? (
                  // Phase 6.6: no receipt until the payment is confirmed (a receipt says money was taken).
                  <View style={[styles.secondaryBtn, { opacity: 0.5 }]} accessibilityState={{ disabled: true }} accessibilityLabel="Receipt available once the payment is confirmed">
                    <Text style={styles.secondaryBtnText}>Receipt after payment</Text>
                  </View>
                ) : (
                  <View style={[styles.secondaryBtn, { opacity: 0.5 }]} accessibilityState={{ disabled: true }}>
                    <Text style={styles.secondaryBtnText}>Email receipt</Text>
                  </View>
                )}
                <Pressable style={styles.secondaryBtn} onPress={goIssue} accessibilityRole="button">
                  <Text style={styles.secondaryBtnText}>Report issue</Text>
                </Pressable>
              </View>
              {live && sessionId ? <SessionQuestions key={sessionId} ask={(q) => liveDriver.askAboutSession(sessionId, q)} failed={liveDriver.failureWords} /> : null}
              </ScrollView>

              <Pressable accessibilityRole="button" style={styles.closeBtn} onPress={closeReceipt}>
                <Text style={styles.closeBtnText}>Close</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

function Row({ label, value, border, mono = true }: { label: string; value: string; border?: boolean; mono?: boolean }) {
  return (
    <View style={[styles.row, border && styles.rowBorder]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={mono ? styles.rowValueMono : styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,37,39,0.55)',
    justifyContent: 'flex-end',
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  sheet: {
    maxHeight: '92%',
    backgroundColor: colors.screenBg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 40,
  },
  grabber: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  markChip: {
    width: 32,
    height: 32,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { width: 22, height: 22 },
  site: { fontFamily: fonts.archivo.semibold, fontSize: 16, color: colors.textPrimary },
  meta: { marginTop: 2, fontFamily: fonts.archivo.regular, fontSize: 12, color: colors.textFaint },
  card: {
    marginTop: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  rowLabel: { fontFamily: fonts.archivo.medium, fontSize: 14, color: colors.textMuted },
  rowValue: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textPrimary },
  rowValueMono: { fontFamily: fonts.mono.semibold, fontSize: 14, color: colors.textPrimary },
  totalRow: {
    backgroundColor: colors.offWhite,
    paddingVertical: 16,
  },
  totalLabel: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
  totalValue: { fontFamily: fonts.mono.semibold, fontSize: 19, color: colors.textPrimary },
  actionsRow: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 9,
  },
  secondaryBtn: {
    flex: 1,
    height: 48,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textPrimary },
  closeBtn: {
    marginTop: 10,
    height: 52,
    borderRadius: radii.md,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 15.5, color: '#fff' },
});
