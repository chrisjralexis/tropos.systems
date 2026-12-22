import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { Card, figureSize } from '../components/ui';

export default function MyEvScreen() {
  const {
    goGarage,
    goBack,
    goAnalytics,
    goPermissions,
    goHistory,
    goConsent,
    refreshVehicle,
    dataState,
    dataStale,
    dataLost,
    freshLabel,
    sourceLabel,
    evSoc,
    evSocPct,
    evRange,
    evStatus,
    evPlug,
    evLimit,
    evUpdated,
    evOdo,
    scopeSummary,
    monthSpend,
    currencyLabel,
    live,
    liveDriver,
    vehicles,
    activeVehicleIndex,
    goConnect,
    liveEv,
  } = useApp();
  const veh = vehicles[activeVehicleIndex] ?? vehicles[0] ?? null;
  const insets = useSafeAreaInsets();
  const tiles = liveEv ? [liveEv.monthSessions, liveEv.monthKwh, liveEv.monthSpend] : [evOdo, '142', monthSpend];
  const figure = figureSize(tiles, 17, useWindowDimensions().width);

  const freshDot = dataStale ? colors.amber : dataLost ? colors.danger : colors.success;
  const freshText = dataStale ? colors.amber : dataLost ? '#E58A7D' : '#7FD3B4';
  // The battery bar only reads lime while the data is actually live.
  const barColor = dataState === 'live' ? colors.lime : colors.textMuted;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <Pressable style={styles.backBtn} onPress={() => { if (!goBack()) goGarage(); }} hitSlop={6} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={styles.backChevron}>‹</Text>
        </Pressable>
        <View>
          <Text style={styles.title} accessibilityRole="header">{live ? veh?.name ?? 'No vehicle' : 'Kona Electric'}</Text>
          <Text style={styles.subtitle}>{live ? (veh ? `${veh.plate} · ${veh.battery} · ${veh.connector}` : 'Add one in Garage') : 'G 4182 · 64 KWH · CCS2'}</Text>
        </View>
      </View>

      {dataStale && (
        <View style={styles.staleBanner}>
          <View style={styles.bannerLabelRow}>
            <View style={[styles.bannerDot, { backgroundColor: colors.amberDot }]} />
            <Text style={[styles.bannerLabel, { color: colors.amberInk }]}>DATA STALE</Text>
          </View>
          <Text style={[styles.bannerBody, { color: colors.amberInk2 }]}>
            {live ? `The data feed last reported at ${evUpdated}. The battery level below is from then — do not plan a trip on it.` : 'The car last reported 3 h 40 m ago, probably asleep. The battery level below is from then — do not plan a trip on it.'}
          </Text>
          <Pressable style={[styles.bannerBtn, { backgroundColor: colors.amberInk }]} onPress={live ? () => void liveDriver.refresh() : refreshVehicle} accessibilityRole="button">
            <Text style={styles.bannerBtnText}>{live ? 'Check again' : 'Ask the car to report'}</Text>
          </Pressable>
        </View>
      )}

      {dataLost && (
        <View style={styles.lostBanner}>
          <View style={styles.bannerLabelRow}>
            <View style={[styles.bannerDot, { backgroundColor: colors.danger }]} />
            <Text style={[styles.bannerLabel, { color: colors.dangerInk }]}>{live ? 'NO BATTERY DATA' : 'CONNECTION LOST'}</Text>
          </View>
          <Text style={[styles.bannerBody, { color: colors.dangerBody }]}>
            {live
              ? veh?.link === 'manual' ? 'This vehicle has no data link to Tropos, so its battery level and range are not shown. Charging works normally.' : 'The vehicle data feed has not reported recently, so readings are withheld rather than shown out of date. Charging works normally.'
              : 'Hyundai rejected our token on 11 Sep — usually a password change on the carmaker account. Charging still works; only the live readings stopped.'}
          </Text>
          <Pressable style={[styles.bannerBtn, { backgroundColor: colors.dangerInk }]} onPress={live && veh?.link === 'manual' ? goConnect : goConsent} accessibilityRole="button">
            <Text style={styles.bannerBtnText}>{live && veh?.link === 'manual' ? 'Connect vehicle data' : 'Reconnect'}</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.freshRow}>
            <View style={[styles.freshDot, { backgroundColor: freshDot }]} />
            <Text style={[styles.freshLabel, { color: freshText }]}>{freshLabel}</Text>
          </View>
          <Text style={styles.viaLabel}>VIA {sourceLabel}</Text>
        </View>

        <View style={styles.heroReadings}>
          <View>
            <Text style={styles.heroSoc}>
              {evSoc}
              {evSoc === '—' ? null : <Text style={styles.heroSocUnit}>%</Text>}
            </Text>
            <Text style={styles.heroRange}>{evRange === '—' ? 'Range not reported' : `${evRange} km estimated range`}</Text>
          </View>
          <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
            <Text style={styles.heroStatus}>{evStatus}</Text>
            <Text style={styles.heroPlug}>{evPlug}</Text>
          </View>
        </View>

        <View style={styles.heroTrack}>
          <View style={[styles.heroBar, { width: evSocPct, backgroundColor: barColor }]} />
        </View>

        <View style={styles.heroFooter}>
          {live ? null : <Text style={styles.heroFooterText}>Charge limit {evLimit}%</Text>}
          <Text style={styles.heroFooterText}>Updated {evUpdated}</Text>
        </View>
      </View>

      <View style={styles.tileRow}>
        {/* C.10.3C: these tiles and the last session below were the design's samples for every signed-in driver. */}
        <View style={styles.tile}>
          <Text style={[styles.tileValue, { fontSize: figure }]}>{tiles[0]}</Text>
          <Text style={styles.tileLabel}>{liveEv ? 'charges' : 'km odometer'}</Text>
        </View>
        <View style={styles.tile}>
          <Text style={[styles.tileValue, { fontSize: figure }]}>{tiles[1]}</Text>
          <Text style={styles.tileLabel}>kWh this month</Text>
        </View>
        <View style={styles.tile}>
          <Text style={[styles.tileValue, { fontSize: figure }]}>{tiles[2]}</Text>
          <Text style={styles.tileLabel}>{liveEv ? liveEv.monthSpendLabel : `${currencyLabel} this month`}</Text>
        </View>
      </View>

      <Pressable style={styles.analyticsRow} onPress={goAnalytics} accessibilityRole="button">
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle}>Driving and charging analytics</Text>
          <Text style={styles.rowSub}>{live ? 'Your sessions, energy and spending by month' : 'Efficiency, cost per km, where you charge'}</Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </Pressable>

      <Card>
        <Pressable style={[styles.listRow, styles.listRowBorder]} onPress={goPermissions} accessibilityRole="button">
          <Text style={styles.listLabel}>Vehicle permissions</Text>
          <Text style={styles.listValue}>{liveEv ? (liveEv.consentId ? `${liveEv.scopes.filter((x) => x.on).length} shared` : 'Nothing shared') : scopeSummary} ›</Text>
        </Pressable>
        <Pressable style={[styles.listRow, !live && styles.listRowBorder]} onPress={goHistory} accessibilityRole="button">
          <Text style={styles.listLabel}>Last charging session</Text>
          <Text style={styles.listValue}>{liveEv ? liveEv.lastSession ?? 'None yet' : '9 Sep · 38.4 kWh'} ›</Text>
        </Pressable>
        {live ? null : (
        <View style={styles.listRow}>
          <Text style={styles.listLabel}>Charge limit</Text>
          <Text style={styles.listValueMono}>{evLimit}%</Text>
        </View>
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backChevron: { fontSize: 20, lineHeight: 22, color: colors.textPrimary },
  title: { fontFamily: fonts.archivo.semibold, fontSize: 22, letterSpacing: -0.44, color: colors.textPrimary },
  subtitle: { marginTop: 4, fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 1, color: colors.textFaint },
  staleBanner: {
    paddingVertical: 14,
    paddingHorizontal: 15,
    backgroundColor: colors.amberTint,
    borderWidth: 1,
    borderColor: colors.amberBorder,
    borderRadius: 13,
  },
  lostBanner: {
    paddingVertical: 14,
    paddingHorizontal: 15,
    backgroundColor: colors.dangerTint,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: 13,
  },
  bannerLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bannerDot: { width: 8, height: 8, borderRadius: 5 },
  bannerLabel: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 1.3 },
  bannerBody: { marginTop: 7, fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 19.5 },
  bannerBtn: {
    marginTop: 11,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 13, color: '#fff' },
  hero: { backgroundColor: colors.tealDeep, borderRadius: 16, padding: 18 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  freshRow: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  freshDot: { width: 7, height: 7, borderRadius: 4 },
  freshLabel: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 1.1 },
  viaLabel: { fontFamily: fonts.mono.regular, fontSize: 11, color: colors.textOnDarkMuted },
  heroReadings: { marginTop: 16, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  heroSoc: { fontFamily: fonts.mono.semibold, fontSize: 48, lineHeight: 50, color: colors.textOnDark },
  heroSocUnit: { fontSize: 20, color: colors.textOnDarkMuted },
  heroRange: { marginTop: 8, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textOnDarkMuted },
  heroStatus: { textAlign: 'right', fontFamily: fonts.mono.semibold, fontSize: 15, color: colors.textOnDark },
  heroPlug: { textAlign: 'right', marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 11, color: colors.textOnDarkMuted },
  heroTrack: { marginTop: 14, height: 6, borderRadius: 3, backgroundColor: colors.tealBorderDarker, overflow: 'hidden' },
  heroBar: { height: 6, borderRadius: 3 },
  heroFooter: { marginTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  heroFooterText: { fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.textOnDarkMuted },
  tileRow: { flexDirection: 'row', gap: 8 },
  tile: {
    flex: 1,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 13,
  },
  tileValue: { fontFamily: fonts.mono.semibold, fontSize: 17, color: colors.textPrimary },
  tileLabel: { marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 11, color: colors.textFaint },
  analyticsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  rowTitle: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  rowSub: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textFaint },
  chevron: { fontFamily: fonts.archivo.regular, fontSize: 14, color: colors.textFaint },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  listRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  listLabel: { fontFamily: fonts.archivo.medium, fontSize: 15, color: colors.textPrimary },
  listValue: { fontFamily: fonts.archivo.regular, fontSize: 14, color: colors.textFaint },
  listValueMono: { fontFamily: fonts.mono.semibold, fontSize: 14, color: colors.textPrimary },
});
