import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme';
import { useApp } from '../state/AppState';
import { currencyLabel as curLabel } from '../state/chargingFlow';

const FILTERS = ['Last 30 days', 'All vehicles', 'All sites'];

export default function HistoryScreen() {
  const { sessions, openReceipt, walletCurrencyLabel: currencyLabel, monthSpend, formatMoney, monthKwhTotal, live, liveDriver, monthCurrency, monthOther, monthFleetNote, monthUnpaidNote, monthUnavailable } = useApp();
  const insets = useSafeAreaInsets();
  const [activeFilter, setActiveFilter] = useState(FILTERS[0]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100, paddingHorizontal: 20 }}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.title} accessibilityRole="header">History</Text>

      <View style={styles.filterRow}>
        {FILTERS.map((f) => {
          const active = f === activeFilter;
          return (
            <Pressable
              key={f}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setActiveFilter(f)}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>{f}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{monthKwhTotal}</Text>
          <Text style={styles.statLabel}>kWh this month</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{monthSpend}</Text>
          <Text style={styles.statLabel}>{live ? monthCurrency : currencyLabel} spend</Text>
        </View>
      </View>
        {(monthOther || monthFleetNote || monthUnpaidNote || monthUnavailable) ? (
          <Text style={styles.monthNote}>{[monthUnavailable ? 'Spending totals are unavailable right now; your sessions and receipts are unaffected.' : null, monthOther, monthUnpaidNote, monthFleetNote].filter(Boolean).join('\n')}</Text>
        ) : null}

      <View style={styles.list}>
        {sessions.map((s) => (
          <Pressable key={s.id} style={styles.sessionRow} onPress={() => openReceipt(s)} accessibilityRole="button"
            accessibilityHint="Opens the receipt">
            <View style={{ flex: 1 }}>
              <Text style={styles.sessionSite}>{s.site}</Text>
              <Text style={styles.sessionDate}>{s.date}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.sessionCost}>{s.currency ? `${curLabel(s.currency)} ${formatMoney(s.costXcd)}` : formatMoney(s.costXcd)}</Text>
              <Text style={styles.sessionKwh}>{s.kwh} kWh{s.paymentStatus && s.paymentStatus !== 'captured' ? ` · ${s.paymentStatus.replace('_', ' ').toUpperCase()}` : ''}</Text>
            </View>
          </Pressable>
        ))}
        {live && sessions.length === 0 ? <Text style={styles.monthNote}>No charging sessions yet. Completed sessions and their receipts appear here.</Text> : null}
        {live && liveDriver.historyMore ? (
          <Pressable style={styles.moreBtn} onPress={() => void liveDriver.loadMoreHistory()} accessibilityRole="button">
            <Text style={styles.moreBtnText}>Show earlier sessions</Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  monthNote: { marginTop: 8, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18, color: colors.textMuted },
  moreBtn: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardBg, alignItems: 'center', justifyContent: 'center' },
  moreBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  container: { flex: 1, backgroundColor: colors.screenBg },
  title: { fontFamily: fonts.archivo.semibold, fontSize: 28, letterSpacing: -0.5, color: colors.textPrimary },
  filterRow: { marginTop: 14, flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
  filterChip: { paddingVertical: 8, paddingHorizontal: 12, backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: 20 },
  filterChipActive: { backgroundColor: colors.tealDeep, borderColor: colors.tealDeep },
  filterText: { fontFamily: fonts.archivo.semibold, fontSize: 12.5, color: colors.textPrimary },
  filterTextActive: { color: '#fff' },
  statsGrid: { marginTop: 16, flexDirection: 'row', gap: 8 },
  statCard: { flex: 1, backgroundColor: colors.tealDeep, borderRadius: 12, padding: 14 },
  statValue: { fontFamily: fonts.mono.semibold, fontSize: 21, color: colors.textOnDark },
  statLabel: { marginTop: 7, fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.textOnDarkMuted },
  list: { marginTop: 20, gap: 8 },
  sessionRow: { backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: 13, paddingVertical: 14, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  sessionSite: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
  sessionDate: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textFaint },
  sessionCost: { fontFamily: fonts.mono.semibold, fontSize: 15, color: colors.textPrimary },
  sessionKwh: { marginTop: 4, fontFamily: fonts.mono.regular, fontSize: 11.5, color: colors.textFaint },
});
