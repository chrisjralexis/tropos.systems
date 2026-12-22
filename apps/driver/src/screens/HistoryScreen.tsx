import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme';
import { useApp, type HistorySession } from '../state/AppState';
import { ChipGroup, InlineNotice } from '../components/ds';
import { earlierMayMatch, filterHistory, HISTORY_PERIODS, type HistoryPeriod } from '../state/reports';
import { currencyLabel as curLabel, paymentWord } from '../state/chargingFlow';

export default function HistoryScreen() {
  const { sessions, openReceipt, walletCurrencyLabel: currencyLabel, monthSpend, formatMoney, monthKwhTotal, live, liveDriver, vehicles, monthCurrency, monthOther, monthFleetNote, monthUnpaidNote, monthUnavailable } = useApp();
  const insets = useSafeAreaInsets();
  const [period, setPeriod] = useState<HistoryPeriod>('all');
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const now = new Date();
  const items = sessions as (HistorySession & { at?: string | null; vehicleId?: string | null; state?: string })[];
  const shown = live ? filterHistory(items, { period, vehicleId }, now) : items;
  const more = live && liveDriver.historyMore && earlierMayMatch(items, period, now);
  const cars = live ? vehicles.filter((v) => v.id) : [];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100, paddingHorizontal: 20 }}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.title} accessibilityRole="header">History</Text>

      {/* C.10.3C: the three filter chips here changed colour and nothing else. These filter the list. */}
      {live ? (
        <View style={styles.filters}>
          <ChipGroup label="Period" options={HISTORY_PERIODS} value={period} onChange={setPeriod} />
          {cars.length > 1 ? <ChipGroup label="Vehicle" options={[{ id: '', label: 'All vehicles' }, ...cars.map((v) => ({ id: v.id!, label: v.name }))]} value={vehicleId ?? ''} onChange={(v) => setVehicleId(v || null)} /> : null}
        </View>
      ) : null}

      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{monthKwhTotal}</Text>
          <Text style={styles.statLabel}>kWh this month, all vehicles</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{monthSpend}</Text>
          <Text style={styles.statLabel}>{live ? monthCurrency : currencyLabel} spent this month</Text>
        </View>
      </View>
        {(monthOther || monthFleetNote || monthUnpaidNote || monthUnavailable) ? (
          <Text style={styles.monthNote}>{[monthUnavailable ? 'Spending totals are unavailable right now; your sessions and receipts are unaffected.' : null, monthOther, monthUnpaidNote, monthFleetNote].filter(Boolean).join('\n')}</Text>
        ) : null}

      <View style={styles.list}>
        {shown.map((s) => (
          <Pressable key={s.id} style={styles.sessionRow} onPress={() => openReceipt(s)} accessibilityRole="button"
            accessibilityHint="Opens the receipt">
            <View style={{ flex: 1 }}>
              <Text style={styles.sessionSite}>{s.site}</Text>
              <Text style={styles.sessionDate}>{s.date}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.sessionCost}>{live && s.grossMinor == null ? 'Not priced' : s.currency ? `${curLabel(s.currency)} ${formatMoney(s.costXcd)}` : `${currencyLabel} ${formatMoney(s.costXcd)}`}</Text>
              <Text style={styles.sessionKwh}>{s.kwh} kWh{s.state === 'failed' ? ' · DID NOT START' : s.paymentStatus && s.paymentStatus !== 'captured' ? ` · ${paymentWord(s.paymentStatus)}` : ''}</Text>
            </View>
          </Pressable>
        ))}
        {live && liveDriver.historyOk == null ? <Text style={styles.monthNote} accessibilityLiveRegion="polite">Loading your sessions…</Text> : null}
        {live && liveDriver.historyOk === false ? <InlineNotice tone="warn">{sessions.length ? 'Your sessions could not be updated. The last ones loaded are shown.' : 'Your sessions could not be loaded. Try again when you have a connection.'}</InlineNotice> : null}
        {live && liveDriver.historyOk && sessions.length === 0 ? <Text style={styles.monthNote}>No charging sessions yet. Completed sessions and their receipts appear here.</Text> : null}
        {live && sessions.length > 0 && shown.length === 0 ? <Text style={styles.monthNote}>{more ? 'None of the sessions loaded so far match these filters.' : 'No sessions match these filters.'}</Text> : null}
        {more ? (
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
  filters: { marginTop: 14, gap: 8 },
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
