import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { LiveDeferred } from '../components/live';
import { ScreenHeader } from '../components/ui';
import { chargingSummaryView } from '../state/liveMapping';
import { Button, ChipGroup } from '../components/ds';

const MONTHS = [{ id: '3', label: '3 months' }, { id: '6', label: '6 months' }, { id: '12', label: '12 months' }, { id: '24', label: '24 months' }] as const;

export default function AnalyticsScreen() {
  const { goEv, analytics, energyBars, splitRows, live, chargingSummary, chargingSummaryUnavailable, chargingSummaryMonths, setChargingSummaryMonths } = useApp();
  // C.9.3 / C.9.4.6: in the live build, the driver's own charging records (charger meter readings and session prices),
  // tagged by the server's provenance: sandbox sessions read SIMULATED, never MEASURED.
  const summary = live && (chargingSummary || chargingSummaryUnavailable) ? chargingSummaryView(chargingSummary) : null;
  // C.3 DRV-02: the live build has no per-driver analytics yet, so these are the design's sample figures. They must
  // never carry a MEASURED or ESTIMATED tag there: every tile reads SAMPLE (data honesty, ADR-0008).
  const tagOf = (measured: boolean) => (live ? 'SAMPLE' : measured ? 'MEASURED' : 'ESTIMATED');
  const measuredStyle = (measured: boolean) => !live && measured;
  const insets = useSafeAreaInsets();
  // C.9.6.1: in the live build the design samples are a collapsed "future" section, closed by default, so the
  // screen opens on the person's own records and never leads with sample figures.
  const [showFuture, setShowFuture] = React.useState(false);
  const samplesShown = !live || showFuture;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader title={live ? "Charging analytics" : "September"} onBack={goEv} />

      {live ? (
        <View style={{ marginBottom: 12 }}>
          <ChipGroup label="Reporting period" options={MONTHS.map((m) => ({ id: m.id, label: m.label }))} value={String(chargingSummaryMonths) as (typeof MONTHS)[number]['id']}
            onChange={(v) => setChargingSummaryMonths(Number(v))} />
        </View>
      ) : null}
      {live && !chargingSummary && !chargingSummaryUnavailable ? <Text style={styles.panelNote} accessibilityLiveRegion="polite">Loading your charging for the last {chargingSummaryMonths} months…</Text> : null}
      {summary ? (
        <View style={styles.panel} accessibilityLabel={`Your charging, last ${chargingSummaryMonths} calendar months${summary.tag ? `, ${summary.tag.toLowerCase()}` : ''}`}>
          <View style={styles.metricHead}>
            <Text style={styles.panelTitle}>Your charging · last {chargingSummaryMonths} months</Text>
            {summary.tag ? (
              <View style={[styles.tag, summary.tag === 'MEASURED' ? styles.tagMeasured : styles.tagEstimated]}>
                <Text style={[styles.tagTextSmall, summary.tag === 'MEASURED' ? styles.tagTextMeasured : styles.tagTextEstimated]}>{summary.tag}</Text>
              </View>
            ) : null}
          </View>
          <View style={[styles.grid, { marginTop: 12 }]}>
            {summary.tiles.map((t) => (
              <View key={t.label} style={styles.metricCard}>
                <Text style={styles.metricLabel}>{t.label}</Text>
                <Text style={styles.metricValue} numberOfLines={2}>{t.value}</Text>
                <Text style={styles.metricNote}>{t.note}</Text>
              </View>
            ))}
          </View>
          {summary.bars.length ? (
            <View style={[styles.chart, summary.bars.length > 12 ? { gap: 2 } : summary.bars.length > 6 ? { gap: 4 } : null]} accessibilityLabel={`Energy by month: ${summary.bars.map((b) => `${b.fullLabel} ${b.kwh == null ? 'unknown' : `${b.kwh.toFixed(0)} kWh`}${b.partial ? ' (so far)' : ''}`).join(', ')}`}>
              {summary.bars.map((b) => (
                <View key={b.month} style={[styles.barColumn, { overflow: 'visible' }]}>
                  {b.kwh == null ? <Text style={styles.barLabel}>—</Text> : <View style={[styles.bar, { height: b.height, backgroundColor: b.current ? colors.teal : '#9FBFBB' }]} />}
                  <Text style={[styles.barLabel, { minWidth: 36, textAlign: 'center' }]} numberOfLines={1}>{b.showLabel ? (b.partial ? `${b.label}*` : b.label) : ' '}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {summary.quality.map((q) => <Text key={q} style={styles.panelNote}>{q}</Text>)}
          {summary.basis ? <Text style={styles.panelNote}>{summary.basis}</Text> : null}
        </View>
      ) : null}

      {live ? (
        <View style={styles.panel} accessibilityLabel="Coming later: driving analytics">
          <Text style={styles.panelTitle}>Coming later: driving analytics</Text>
          <Text style={styles.panelNote}>Efficiency, cost per km and where the energy came from need data from your car, which the beta does not read. A design preview with sample figures is available; none of it is your data.</Text>
          <Button variant="secondary" label={showFuture ? 'Hide design preview' : 'Show design preview (sample figures)'} onPress={() => setShowFuture((x) => !x)} style={{ marginTop: 10 }} />
        </View>
      ) : null}
      {samplesShown ? (<>
      <LiveDeferred
        what="Driving analytics"
        body="Driving analytics from your car (efficiency, cost per km, where the energy came from) is not available in the beta. The figures below are design samples, not your data."
      />
      {live ? (
      <View style={styles.legend}>
        <View style={styles.legendRow}>
          <View style={[styles.tag, styles.tagEstimated]}>
            <Text style={[styles.tagText, styles.tagTextEstimated]}>SAMPLE</Text>
          </View>
          <Text style={styles.legendText}>design figures, not measured from your charging or your car</Text>
        </View>
      </View>
      ) : (
      <View style={styles.legend}>
        <View style={styles.legendRow}>
          <View style={[styles.tag, styles.tagMeasured]}>
            <Text style={[styles.tagText, styles.tagTextMeasured]}>MEASURED</Text>
          </View>
          <Text style={styles.legendText}>metered or read from the car</Text>
        </View>
        <View style={styles.legendRow}>
          <View style={[styles.tag, styles.tagEstimated]}>
            <Text style={[styles.tagText, styles.tagTextEstimated]}>ESTIMATED</Text>
          </View>
          <Text style={styles.legendText}>derived, shown with its assumption</Text>
        </View>
      </View>
      )}

      <View style={styles.grid}>
        {analytics.map((a) => (
          <View key={a.label} style={styles.metricCard}>
            <View style={styles.metricHead}>
              <Text style={styles.metricLabel}>{a.label}</Text>
              <View style={[styles.tag, measuredStyle(a.measured) ? styles.tagMeasured : styles.tagEstimated]} accessibilityLabel={`${a.label}: ${tagOf(a.measured).toLowerCase()}`}>
                <Text style={[styles.tagTextSmall, measuredStyle(a.measured) ? styles.tagTextMeasured : styles.tagTextEstimated]}>
                  {tagOf(a.measured)}
                </Text>
              </View>
            </View>
            <Text style={styles.metricValue}>{a.value}</Text>
            <Text style={styles.metricNote}>{a.note}</Text>
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Energy by month</Text>
        <View style={styles.chart}>
          {energyBars.map((b) => (
            <View key={b.label} style={styles.barColumn}>
              <View
                style={[
                  styles.bar,
                  { height: b.height, backgroundColor: b.current ? colors.teal : '#9FBFBB' },
                ]}
              />
              <Text style={styles.barLabel}>{b.label}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Where the energy came from</Text>
        <View style={styles.splitList}>
          {splitRows.map((r) => (
            <View key={r.label}>
              <View style={styles.splitHead}>
                <Text style={styles.splitLabel}>{r.label}</Text>
                <Text style={styles.splitValue}>{r.value}</Text>
              </View>
              <View style={styles.splitTrack}>
                <View style={[styles.splitBar, { width: r.pct, backgroundColor: r.color }]} />
              </View>
            </View>
          ))}
        </View>
        <Text style={styles.panelNote}>
          Renewable share is only shown for sites where Tropos meters the on-site solar. Home charging is excluded
          because your household supply is not metered separately.
        </Text>
      </View>
      </>) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16 },
  legend: { gap: 8, marginTop: -4 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendText: { fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.textFaint, flexShrink: 1 },
  tag: { paddingVertical: 3, paddingHorizontal: 7, borderRadius: 5 },
  tagMeasured: { backgroundColor: colors.tealTint },
  tagEstimated: { backgroundColor: colors.tagNeutralBg },
  tagText: { fontFamily: fonts.mono.semibold, fontSize: 9, letterSpacing: 0.9 },
  tagTextSmall: { fontFamily: fonts.mono.semibold, fontSize: 8.5, letterSpacing: 0.7 },
  tagTextMeasured: { color: colors.teal },
  tagTextEstimated: { color: colors.textSecondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metricCard: {
    width: '48%',
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    padding: 14,
  },
  metricHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  metricLabel: { fontFamily: fonts.mono.medium, fontSize: 9.5, letterSpacing: 0.9, color: colors.textFaint, flexShrink: 1 },
  metricValue: { marginTop: 11, fontFamily: fonts.mono.semibold, fontSize: 21, color: colors.textPrimary },
  metricNote: { marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 11, lineHeight: 15.5, color: colors.textFaint },
  panel: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: 16,
  },
  panelTitle: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  // Bars are sized in points against the plot area, never as a percentage of a
  // flex column — a percentage height collapses to zero here.
  chart: { marginTop: 16, flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  barColumn: { flex: 1, alignItems: 'center', gap: 7 },
  bar: { width: '100%', minHeight: 3, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barLabel: { fontFamily: fonts.mono.medium, fontSize: 9.5, color: colors.textFaint },
  splitList: { marginTop: 14, gap: 13 },
  splitHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  splitLabel: { fontFamily: fonts.archivo.medium, fontSize: 13, color: colors.textPrimary },
  splitValue: { fontFamily: fonts.mono.semibold, fontSize: 12.5, color: colors.textPrimary },
  splitTrack: { marginTop: 8, height: 7, borderRadius: 4, backgroundColor: colors.divider, overflow: 'hidden' },
  splitBar: { height: 7, borderRadius: 4 },
  panelNote: {
    marginTop: 14,
    paddingTop: 13,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    fontFamily: fonts.archivo.regular,
    fontSize: 12,
    lineHeight: 18.5,
    color: colors.textFaint,
  },
});
