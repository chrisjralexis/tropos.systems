import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { distanceText } from '../data/sites';
import { currencyLabel as curLabel } from '../state/chargingFlow';
import { siteStatus } from '../state/siteStatus';
import { figureSize } from '../components/ui';

export default function HomeScreen() {
  const {
    goAccount,
    goSession,
    goMap,
    goVehicle,
    openStation,
    homeSite: nearestSite,
    goWallet,
    goNotifications,
    charging,
    soc,
    kwh,
    currencyLabel,
    formatMoney,
    monthSpend,
    balance,
    autoThreshold,
    hasUnread,
    unreadCount,
    isOffline,
    faultActive,
    profile,
    homeVehicle,
    monthLabel,
    monthKwhTotal,
    monthCurrency,
    monthOther,
    monthFleetNote,
    monthUnpaidNote,
    monthUnavailable,
    monthSessions,
    live,
    liveSessionView,
    liveDriver,
  } = useApp();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const walletCur = live ? curLabel(liveDriver.walletCurrency) : 'EC$';
  const insets = useSafeAreaInsets();
  const near = siteStatus(nearestSite);
  const figure = figureSize([monthKwhTotal, monthSpend, monthSessions], 19, useWindowDimensions().width);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.greeting}>{greeting}</Text>
          <Text style={styles.name} accessibilityRole="header">{profile.firstName || profile.name}</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable style={styles.bellBtn} onPress={goNotifications} accessibilityRole="button" accessibilityLabel={hasUnread ? `Notifications, ${unreadCount} unread` : "Notifications"}>
            <View style={styles.bellGlyph} />
            {hasUnread && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unreadCount}</Text>
              </View>
            )}
          </Pressable>
          <Pressable style={styles.avatar} onPress={goAccount} accessibilityRole="button" accessibilityLabel={`${profile.initials}: your account`}>
            <Text style={styles.avatarText}>{profile.initials}</Text>
          </Pressable>
        </View>
      </View>

      {isOffline && (
        <View style={styles.offlineBanner}>
          <View style={styles.offlineDot} />
          <View style={{ flex: 1 }}>
            <Text style={styles.offlineTitle}>No signal — showing your last update</Text>
            <Text style={styles.offlineBody}>
              Cached 14 min ago. Availability is not current, and starting or stopping a charge needs a connection.
            </Text>
          </View>
        </View>
      )}

      {charging && (
        <Pressable style={styles.chargingBanner} onPress={goSession} accessibilityRole="button" accessibilityLabel="Open your charging session">
          <View style={{ flex: 1 }}>
            <View style={styles.chargingLabelRow}>
              <View style={styles.pulseDot} />
              <Text style={styles.chargingLabel}>{liveSessionView ? liveSessionView.label : 'CHARGING NOW'}</Text>
            </View>
            <Text style={styles.chargingStat}>
              {liveSessionView ? `${liveSessionView.siteName} · ${liveSessionView.kwh} kWh delivered` : `${soc}% · ${kwh} kWh delivered`}
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      )}

      <View style={styles.vehicleCard}>
        <View style={styles.vehicleTopRow}>
          <View>
            <Text style={styles.vehicleName}>{homeVehicle.name}</Text>
            <Text style={styles.vehicleMeta}>{homeVehicle.meta}</Text>
            {/* A battery level always says where it comes from. */}
            {homeVehicle.source ? <Text style={styles.vehicleSource}>{homeVehicle.source}</Text> : null}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.socBig}>
              {homeVehicle.soc ?? '—'}
              {homeVehicle.soc != null && <Text style={styles.socUnit}>%</Text>}
            </Text>
            <Text style={styles.rangeText}>{homeVehicle.rangeLabel}</Text>
          </View>
        </View>
        <View style={styles.socTrack}>
          <View style={[styles.socFill, { width: homeVehicle.soc == null ? '0%' : `${homeVehicle.soc}%` }]} />
        </View>
        <Text style={styles.lastCharged}>{homeVehicle.lastCharged}</Text>
      </View>

      {live && liveDriver.vehiclesLoaded && liveDriver.vehicles.length === 0 ? (
        <Pressable style={styles.addVehicleBtn} onPress={goVehicle} accessibilityRole="button">
          <Text style={styles.addVehicleText}>+ Add your vehicle</Text>
          <Text style={styles.addVehicleSub}>So Tropos can show the connectors it can use</Text>
        </Pressable>
      ) : null}

      <Pressable style={styles.findBtn} onPress={goMap} accessibilityRole="button">
        <Text style={styles.findBtnText}>Find a charger</Text>
        <Text style={styles.findBtnMap}>MAP ›</Text>
      </Pressable>

      <Pressable style={styles.walletStrip} onPress={goWallet} accessibilityRole="button">
        <View style={styles.walletLeft}>
          <View style={styles.walletChip}>
            <Text style={styles.walletChipText}>{walletCur}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.walletTitle}>Wallet balance</Text>
            <Text style={styles.walletSub}>{live ? 'Sandbox wallet · top up manually' : `Auto top-up at ${autoThreshold}`}</Text>
          </View>
        </View>
        <Text style={styles.walletBalance}>{balance === '—' ? '—' : `${walletCur} ${balance}`}</Text>
      </Pressable>

      {faultActive && (
        <View style={styles.faultBanner}>
          <View style={styles.faultLabelRow}>
            <View style={styles.faultDot} />
            <Text style={styles.faultLabel}>CHARGER FAULT REPORTED</Text>
          </View>
          <Text style={styles.faultBody}>
            GND-GA-01 at Grand Anse is offline. REAP operations were notified at 13:42 — estimated back in service
            today.
          </Text>
          <View style={styles.faultActions}>
            <Pressable accessibilityRole="button" style={styles.faultPrimaryBtn} onPress={goMap}>
              <Text style={styles.faultPrimaryText}>Nearest alternative</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.faultSecondaryBtn} onPress={() => openStation('reap-grand-anse')}>
              <Text style={styles.faultSecondaryText}>See site</Text>
            </Pressable>
          </View>
        </View>
      )}

      <View>
        <Text style={styles.sectionLabel}>{live ? 'CLOSEST TO GRAND ANSE' : 'NEAREST AVAILABLE'}</Text>
        <Pressable style={styles.nearestCard} onPress={() => openStation(nearestSite.id)} accessibilityRole="button" accessibilityHint="Opens the station">
          <View style={styles.nearestTopRow}>
            <Text style={[styles.nearestName, { flex: 1 }]}>{nearestSite.name}</Text>
            <View style={[styles.freeBadge, { backgroundColor: near.bg }]}>
              <View style={[styles.freeDot, { backgroundColor: near.dot }]} />
              <Text style={[styles.freeText, { color: near.color }]}>{near.text}</Text>
            </View>
          </View>
          <Text style={styles.nearestSub}>{nearestSite.address} · {distanceText(nearestSite.crow, live)}</Text>
          <View style={styles.nearestStatsRow}>
            <View>
              <Text style={styles.statValue}>{nearestSite.maxKw} kW</Text>
              <Text style={styles.statLabel}>{nearestSite.dc ? 'DC fast' : 'AC'}</Text>
            </View>
            <View>
              <Text style={styles.statValue}>
                {nearestSite.price == null ? '—' : formatMoney(nearestSite.price)}
              </Text>
              <Text style={styles.statLabel}>{nearestSite.price == null ? 'Price not published' : `${live ? curLabel(nearestSite.currency ?? null) : currencyLabel} / kWh`}</Text>
            </View>
            <View>
              <Text style={styles.statValue}>{nearestSite.hours.split(' ')[0]}</Text>
              <Text style={styles.statLabel}>Open</Text>
            </View>
          </View>
        </Pressable>
      </View>

      <View>
        <Text style={styles.sectionLabel}>{monthLabel}</Text>
        <View style={styles.statsGrid}>
          <View style={styles.statCard}>
            <Text style={[styles.statCardValue, { fontSize: figure }]}>{monthKwhTotal}</Text>
            <Text style={styles.statCardLabel}>kWh</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statCardValue, { fontSize: figure }]}>{monthSpend}</Text>
            <Text style={styles.statCardLabel}>{live ? monthCurrency : walletCur} spend</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statCardValue, { fontSize: figure }]}>{monthSessions}</Text>
            <Text style={styles.statCardLabel}>Sessions</Text>
          </View>
        </View>
        {(monthOther || monthFleetNote || monthUnpaidNote || monthUnavailable) ? (
          <Text style={styles.monthNote}>{[monthUnavailable ? 'Spending totals are unavailable right now; your sessions and receipts are unaffected.' : null, monthOther, monthUnpaidNote, monthFleetNote].filter(Boolean).join('\n')}</Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  vehicleSource: { marginTop: 5, fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 0.6, color: colors.textOnDarkMuted },
  monthNote: { marginTop: 8, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18, color: colors.textMuted },
  addVehicleBtn: { marginTop: 12, padding: 16, borderRadius: radii.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.teal, backgroundColor: colors.cardBg },
  addVehicleText: { fontFamily: fonts.archivo.semibold, fontSize: 15.5, color: colors.teal },
  addVehicleSub: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 13, color: colors.textMuted },
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  greeting: { fontFamily: fonts.archivo.regular, fontSize: 14, color: colors.textFaint },
  name: { marginTop: 6, fontFamily: fonts.archivo.semibold, fontSize: 26, letterSpacing: -0.52, color: colors.textPrimary },
  bellBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellGlyph: {
    width: 14,
    height: 12,
    borderWidth: 2,
    borderColor: colors.textSecondary,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  badge: {
    position: 'absolute',
    top: 7,
    right: 8,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: fonts.mono.semibold, fontSize: 11, color: '#fff' },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.avatarBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textSecondary },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    paddingVertical: 13,
    paddingHorizontal: 15,
    backgroundColor: colors.amberTint,
    borderWidth: 1,
    borderColor: colors.amberBorder,
    borderRadius: 13,
  },
  offlineDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.amberDot, marginTop: 5 },
  offlineTitle: { fontFamily: fonts.archivo.semibold, fontSize: 13.5, color: colors.amberInk },
  offlineBody: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18, color: colors.amberInk2 },
  chargingBanner: {
    backgroundColor: colors.teal,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chargingLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  pulseDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#fff' },
  chargingLabel: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 1.3, color: colors.lime },
  chargingStat: { marginTop: 7, fontFamily: fonts.archivo.semibold, fontSize: 17, color: '#fff' },
  chevron: { fontSize: 20, color: '#fff' },
  vehicleCard: { backgroundColor: colors.tealDeep, borderRadius: 16, padding: 18 },
  vehicleTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  vehicleName: { fontFamily: fonts.archivo.semibold, fontSize: 16, color: colors.textOnDark },
  vehicleMeta: { marginTop: 4, fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 1, color: colors.textOnDarkMuted },
  socBig: { fontFamily: fonts.mono.semibold, fontSize: 30, color: colors.textOnDark },
  socUnit: { fontSize: 15, color: colors.textOnDarkMuted },
  rangeText: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 11, color: colors.textOnDarkMuted },
  socTrack: { marginTop: 14, height: 6, borderRadius: 3, backgroundColor: colors.tealBorderDarker, overflow: 'hidden' },
  socFill: { height: 6, borderRadius: 3, backgroundColor: colors.lime },
  lastCharged: { marginTop: 10, fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.textOnDarkMuted },
  findBtn: {
    height: 58,
    borderRadius: 14,
    backgroundColor: colors.teal,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  findBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16.5, color: '#fff' },
  findBtnMap: { fontFamily: fonts.mono.medium, fontSize: 12, color: 'rgba(255,255,255,0.75)' },
  walletStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  walletLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11 },
  walletChip: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.tealTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletChipText: { fontFamily: fonts.mono.semibold, fontSize: 11, color: colors.teal },
  walletTitle: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
  walletSub: { marginTop: 2, fontFamily: fonts.archivo.regular, fontSize: 12, color: colors.textFaint },
  walletBalance: { flexShrink: 0, fontFamily: fonts.mono.semibold, fontSize: 17, color: colors.textPrimary },
  faultBanner: {
    paddingVertical: 14,
    paddingHorizontal: 15,
    backgroundColor: colors.dangerTint,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: 13,
  },
  faultLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  faultDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.danger },
  faultLabel: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 1.3, color: colors.dangerInk },
  faultBody: { marginTop: 7, fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 19, color: colors.dangerBody },
  faultActions: { marginTop: 11, flexDirection: 'row', gap: 8 },
  faultPrimaryBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.dangerInk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faultPrimaryText: { fontFamily: fonts.archivo.semibold, fontSize: 13, color: '#fff' },
  faultSecondaryBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faultSecondaryText: { fontFamily: fonts.archivo.semibold, fontSize: 13, color: colors.dangerInk },
  sectionLabel: { fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 1.35, color: colors.textFaint, marginBottom: 9 },
  nearestCard: { backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, padding: 15 },
  nearestTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  nearestName: { fontFamily: fonts.archivo.semibold, fontSize: 16, color: colors.textPrimary },
  nearestSub: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 13.5, color: colors.textMuted },
  freeBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, paddingHorizontal: 9, backgroundColor: colors.successBg, borderRadius: 7 },
  freeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  freeText: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 0.3, color: colors.successText },
  nearestStatsRow: { marginTop: 13, paddingTop: 13, borderTopWidth: 1, borderTopColor: colors.divider, flexDirection: 'row', gap: 20 },
  statValue: { fontFamily: fonts.mono.semibold, fontSize: 15, color: colors.textPrimary },
  statLabel: { marginTop: 2, fontFamily: fonts.archivo.regular, fontSize: 11, color: colors.textFaint },
  statsGrid: { flexDirection: 'row', gap: 8 },
  statCard: { flex: 1, backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 13 },
  statCardValue: { fontFamily: fonts.mono.semibold, fontSize: 19, color: colors.textPrimary },
  statCardLabel: { marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 11, color: colors.textFaint },
});
