import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Pattern, Rect } from 'react-native-svg';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { currencyLabel as curLabel } from '../state/chargingFlow';
import { Connector, DerivedSite, NETWORKS } from '../data/sites';
import { siteStatus } from '../state/siteStatus';
import { ScreenHeader } from '../components/ui';
import { Button } from '../components/ds';

const SUPPORT_PHONE: Record<string, string> = {
  reap: '+1 473 000 0000',
  green: '+1 473 000 1111',
  gog: '+1 473 000 2222',
};

function rollup(s: DerivedSite) {
  const st = siteStatus(s);
  // A working fleet station is not "open": say who may use it before anything else.
  return s.access === 'restricted' && s.status === 'live' && s.state !== 'offline' && s.state !== 'unknown'
    ? { text: 'FLEET', bg: colors.govTint, color: colors.govInk, dot: colors.gov } : { ...st, text: st.text.toUpperCase() };
}

function connectorStatus(k: Connector) {
  switch (k.state) {
    case 'available':
      return { text: 'AVAILABLE', color: colors.successText, dot: colors.success };
    case 'inuse':
      return { text: k.eta ? `IN USE · ${k.eta.toUpperCase()}` : 'IN USE', color: colors.teal, dot: colors.teal };
    case 'faulted':
      return { text: 'FAULTED', color: colors.dangerInk, dot: colors.danger };
    case 'offline':
      return { text: 'NOT REPORTING', color: colors.textFaint, dot: colors.chipMuted };
    case 'unknown':
      return { text: 'STATUS UNKNOWN', color: colors.textFaint, dot: colors.chipMuted };
    default:
      return { text: 'PLANNED', color: colors.textFaint, dot: colors.chipMuted };
  }
}

export default function StationScreen() {
  const { goMap, goScan, goDirections, goIssueSite, selectedSite, favs, toggleFav, currencyLabel, formatMoney, live } = useApp();
  const insets = useSafeAreaInsets();

  const s = selectedSite;
  const net = NETWORKS[s.network];
  const status = rollup(s);
  const fav = !!favs[s.id];
  const restricted = s.access === 'restricted';
  const cur = live ? curLabel(s.currency ?? null) : currencyLabel;
  // Live: the fee and its grace period come from the published tariff; without a tariff the fee is not known (not "none").
  const idle = live && !s.tariff ? { value: '—', label: 'Idle fee not published' }
    : s.idle === 0 ? { value: 'None', label: 'No idle fee' }
    : { value: `${cur} ${formatMoney(s.idle)}`, label: `Idle fee per min after ${live ? s.tariff!.idleGraceMin : 15} min${live ? '; not billed in the beta' : ''}` };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: insets.bottom + 112 }}>
      {/* Live: Tropos holds no station photo, so no placeholder for one; the space goes to the station itself. */}
      {live ? (
        <View style={{ paddingHorizontal: 20, paddingTop: insets.top + 22 }}><ScreenHeader title="Charging station" onBack={goMap} /></View>
      ) : (
      <View style={styles.photo}>
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <Pattern id="tstripe" width={8} height={8} patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
              <Rect width={4} height={8} fill="#D2CFC7" />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#tstripe)" opacity={0.5} />
        </Svg>
        <View style={styles.photoLabelChip}>
          <Text style={styles.photoLabel}>SITE PHOTO — {s.photo}</Text>
        </View>
        <Pressable style={[styles.backBtn, { top: insets.top + 18 }]} onPress={goMap} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={styles.backChevron}>‹</Text>
        </Pressable>
      </View>
      )}

      <View style={styles.body}>
        <View style={styles.netRow}>
          <View style={[styles.netDot, { backgroundColor: net.color }]} />
          <Text style={[styles.netName, { color: net.deep }]}>{net.name.toUpperCase()}</Text>
          {restricted && (
            <View style={styles.fleetChip}>
              <Text style={styles.fleetChipText}>FLEET ONLY</Text>
            </View>
          )}
        </View>

        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              {s.network === 'reap' && (
                <Image source={require('../../assets/reap/reap-mark.png')} style={styles.mark} resizeMode="contain" />
              )}
              <Text style={styles.title}>{s.name}</Text>
            </View>
            <Text style={styles.address}>
              {s.address}
              {'\n'}
              {s.parish}{!live || !s.territory || s.territory === 'GD' ? ', Grenada' : ''}
            </Text>
          </View>
          <View style={[styles.statusChip, { backgroundColor: status.bg }]}>
            <View style={[styles.statusDot, { backgroundColor: status.dot }]} />
            <Text style={[styles.statusText, { color: status.color }]}>{status.text}</Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <Pressable style={styles.directionsBtn} onPress={() => goDirections(s.id)} accessibilityRole="button">
            <Text style={styles.directionsBtnText}>Directions</Text>
          </Pressable>
          <Pressable style={[styles.favBtn, fav && styles.favBtnSet]} onPress={() => toggleFav(s.id)} accessibilityRole="button" accessibilityState={{ selected: fav }} accessibilityLabel={fav ? 'Remove from favourites' : 'Add to favourites'}>
            <Text style={[styles.favStar, fav && styles.favStarSet]}>{fav ? '★' : '☆'}</Text>
          </Pressable>
        </View>

        {restricted && (
          <View style={styles.fleetNotice}>
            <Text style={styles.fleetNoticeTitle}>Not open to private drivers</Text>
            <Text style={styles.fleetNoticeBody}>{s.accessNote}</Text>
          </View>
        )}

        {!restricted && !!s.accessNote && (
          <View style={styles.accessCard}>
            <Text style={styles.cardLabel}>ACCESS</Text>
            <Text style={styles.cardBody}>{s.accessNote}</Text>
          </View>
        )}

        {!!s.why && (
          <View style={styles.whyCard}>
            <Text style={styles.cardLabel}>WHY HERE</Text>
            <Text style={styles.cardBody}>{s.why}</Text>
          </View>
        )}

        <View style={styles.statsGrid}>
          <StatCard
            value={s.price != null ? `${cur} ${formatMoney(s.price)}` : restricted ? 'Fleet' : '—'}
            label={s.price != null ? 'per kWh, tax included' : restricted ? 'No public tariff' : 'Price not published'}
          />
          <StatCard value={`${s.maxKw} kW`} label={s.types.join(' / ')} />
          <StatCard value={s.hours} label="Operating hours" small />
          <StatCard value={idle.value} label={idle.label} />
        </View>

        <Text style={styles.sectionLabel}>CONNECTORS · {s.connectors.length}</Text>
        <View style={{ gap: 8 }}>
          {s.connectors.map((k, i) => {
            const cs = connectorStatus(k);
            const startable = k.state === 'available' && !restricted && s.status === 'live';
            return (
              <View key={`${k.type}-${i}`} style={styles.connectorRow}>
                <View style={styles.connectorMain}>
                  <View style={styles.connectorTypeRow}>
                    <Text style={styles.connectorType}>{k.type}</Text>
                    <Text style={styles.connectorSpec}>
                      · {k.kw} kW {k.mode}
                    </Text>
                  </View>
                  <View style={styles.connectorStatusRow}>
                    <View
                      style={[
                        styles.connectorDot,
                        { backgroundColor: cs.dot },
                        k.state === 'faulted' && styles.faultDot,
                      ]}
                    />
                    <Text style={[styles.connectorStatus, { color: cs.color }]}>{cs.text}</Text>
                  </View>
                  {!!k.note && <Text style={styles.connectorNote}>{k.note}</Text>}
                </View>
                {startable ? (
                  <Pressable style={styles.startBtn} onPress={goScan} accessibilityRole="button">
                    <Text style={styles.startBtnText}>Start charging</Text>
                  </Pressable>
                ) : live ? null : (
                  <View style={styles.inertBtn}>
                    <Text style={styles.inertBtnText}>
                      {restricted ? 'Fleet card' : k.state === 'inuse' ? 'Notify me' : '—'}
                    </Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>

        {s.amenities.length ? (<>
        <Text style={styles.sectionLabel}>AMENITIES &amp; ACCESS</Text>
        <View style={styles.amenityRow}>
          {s.amenities.map((a) => (
            <View key={a} style={styles.amenityChip}>
              <Text style={styles.amenityText}>{a}</Text>
            </View>
          ))}
        </View>
        </>) : null}

        {live ? (
          // C.10.3C: the live build showed the design's invented telephone numbers here.
          <View style={styles.reportBtn}><Button label="Report a problem with this station" variant="secondary" onPress={() => goIssueSite(s)} /></View>
        ) : (
        <View style={styles.supportCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.supportTitle}>Support</Text>
            <Text style={styles.supportSub}>{net.name} · {s.hours}</Text>
          </View>
          <Text style={styles.supportPhone}>{SUPPORT_PHONE[s.network]}</Text>
        </View>
        )}
      </View>
    </ScrollView>
  );
}

function StatCard({ value, label, small }: { value: string; label: string; small?: boolean }) {
  return (
    <View style={styles.statCard}>
      <Text style={[styles.statCardValue, small && styles.statCardValueSmall]}>{value}</Text>
      <Text style={styles.statCardLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  reportBtn: { marginTop: 22 },
  container: { flex: 1, backgroundColor: colors.screenBg },
  photo: { height: 216, backgroundColor: '#DEDBD4', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photoLabelChip: { backgroundColor: 'rgba(255,255,255,0.7)', paddingVertical: 7, paddingHorizontal: 11, borderRadius: 6 },
  photoLabel: { fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 1.2, color: '#75786A' },
  backBtn: {
    position: 'absolute',
    left: 16,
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
  body: { paddingHorizontal: 20, paddingTop: 18 },
  netRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  netDot: { width: 6, height: 6, borderRadius: 3 },
  netName: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 0.9 },
  fleetChip: { paddingVertical: 2, paddingHorizontal: 6, backgroundColor: colors.tagNeutralBg, borderRadius: 5 },
  fleetChipText: { fontFamily: fonts.mono.semibold, fontSize: 11, color: colors.textSecondary },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  mark: { width: 24, height: 24 },
  title: { fontFamily: fonts.archivo.semibold, fontSize: 23, lineHeight: 26, letterSpacing: -0.4, color: colors.textPrimary, flexShrink: 1 },
  address: { marginTop: 5, fontFamily: fonts.archivo.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted },
  statusChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontFamily: fonts.mono.semibold, fontSize: 11 },
  actionsRow: { marginTop: 16, flexDirection: 'row', gap: 9 },
  directionsBtn: {
    flex: 1,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  directionsBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: '#fff' },
  favBtn: {
    width: 56,
    height: 48,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favBtnSet: { backgroundColor: colors.tealDeep, borderColor: colors.tealDeep },
  favStar: { fontSize: 20, color: colors.textSecondary },
  favStarSet: { color: colors.lime },
  fleetNotice: {
    marginTop: 16,
    padding: 14,
    backgroundColor: colors.tagNeutralBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
  },
  fleetNoticeTitle: { fontFamily: fonts.archivo.semibold, fontSize: 14, color: colors.textPrimary },
  fleetNoticeBody: { marginTop: 5, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18.5, color: colors.textMuted },
  accessCard: {
    marginTop: 16,
    padding: 14,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
  },
  whyCard: {
    marginTop: 12,
    padding: 14,
    backgroundColor: colors.tealTint,
    borderRadius: 13,
  },
  cardLabel: { fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 1.1, color: colors.textFaint },
  cardBody: { marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 19, color: colors.textMuted },
  statsGrid: { marginTop: 20, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statCard: { width: '48%', backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 13 },
  statCardValue: { fontFamily: fonts.mono.semibold, fontSize: 17, color: colors.textPrimary },
  statCardValueSmall: { fontSize: 14, lineHeight: 19 },
  statCardLabel: { marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.textFaint },
  sectionLabel: { marginTop: 22, marginBottom: 10, fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 1.35, color: colors.textFaint },
  connectorRow: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  connectorMain: { flex: 1 },
  connectorTypeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  connectorType: { fontFamily: fonts.archivo.semibold, fontSize: 15.5, color: colors.textPrimary },
  connectorSpec: { fontFamily: fonts.mono.medium, fontSize: 11, color: colors.textMuted },
  connectorStatusRow: { marginTop: 5, flexDirection: 'row', alignItems: 'center', gap: 6 },
  connectorDot: { width: 7, height: 7, borderRadius: 4 },
  faultDot: { borderRadius: 1, transform: [{ rotate: '45deg' }] },
  connectorStatus: { fontFamily: fonts.mono.semibold, fontSize: 11, flexShrink: 1 },
  connectorNote: { marginTop: 6, fontFamily: fonts.archivo.regular, fontSize: 11.5, lineHeight: 16.5, color: colors.textFaint },
  startBtn: { height: 44, paddingHorizontal: 16, borderRadius: 10, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  startBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 13.5, color: '#fff' },
  inertBtn: {
    height: 44,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inertBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 13.5, color: colors.textFaint },
  amenityRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  amenityChip: { paddingVertical: 8, paddingHorizontal: 12, backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: 20 },
  amenityText: { fontFamily: fonts.archivo.medium, fontSize: 12.5, color: colors.textSecondary },
  supportCard: {
    marginTop: 20,
    padding: 14,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  supportTitle: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  supportSub: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textFaint },
  supportPhone: { fontFamily: fonts.mono.semibold, fontSize: 13, color: colors.teal },
});
