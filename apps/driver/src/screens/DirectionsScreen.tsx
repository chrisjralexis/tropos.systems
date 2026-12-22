import React, { useEffect } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { DRIVER, NETWORKS } from '../data/sites';
import TroposMapView from '../components/TroposMapView';
import { arrivalPct } from '../state/liveMapping';

const MAX_STEPS = 7;
/** Outer guard: if the map never reports a route, say so rather than spin forever. */
const ROUTE_GUARD_MS = 6000;

export default function DirectionsScreen() {
  const { goMap, openStation, selectedSite, routeId, route, setRoute, arrivalFrom } = useApp();
  const insets = useSafeAreaInsets();
  const net = NETWORKS[selectedSite.network];

  useEffect(() => {
    if (route) return;
    const timer = setTimeout(() => {
      setRoute({ km: selectedSite.crow, mins: null, source: 'unavailable', reason: 'failed', provider: null, steps: [] });
    }, ROUTE_GUARD_MS);
    return () => clearTimeout(timer);
  }, [route, selectedSite, setRoute]);

  const road = route?.source === 'road';
  // Arrival charge is always an estimate, and only offered against a real road distance.
  // C.10.3C: from this vehicle's own reported level and range. It used the demo car's battery in the live build.
  const arrival = arrivalPct(arrivalFrom.soc, arrivalFrom.rangeKm, route && road ? route.km : null);

  const provenance = !route
    ? 'CALCULATING ROUTE…'
    : road
      ? `ROAD ROUTE · ${(route.provider ?? 'routing service').toUpperCase()}`
      : route.reason === 'not_configured'
        ? 'NO ROUTING SERVICE CONFIGURED · STRAIGHT-LINE DISTANCE ONLY'
        : 'ROUTE UNAVAILABLE · STRAIGHT-LINE DISTANCE ONLY';

  const shown = route?.steps.slice(0, MAX_STEPS) ?? [];
  const remaining = (route?.steps.length ?? 0) - shown.length;

  const openInMaps = () => {
    const url = `https://google.com/maps/dir/?api=1&origin=${DRIVER.lat},${DRIVER.lng}&destination=${selectedSite.lat},${selectedSite.lng}&travelmode=driving`;
    Linking.openURL(url).catch(() => {});
  };

  return (
    <View style={styles.container}>
      <TroposMapView
        ids={[selectedSite.id]}
        selectedId={selectedSite.id}
        routeId={routeId}
        onRoute={(_id, r) => setRoute(r)}
      />

      <Pressable style={[styles.backBtn, { top: insets.top + 18 }]} onPress={goMap} accessibilityRole="button" accessibilityLabel="Back">
        <Text style={styles.backChevron}>‹</Text>
      </Pressable>

      <View style={[styles.sheet, { paddingBottom: insets.bottom + 96 }]}>
        <ScrollView showsVerticalScrollIndicator={false}>
          <View style={styles.netRow}>
            <View style={[styles.netDot, { backgroundColor: net.color }]} />
            <Text style={[styles.netName, { color: net.deep }]}>DIRECTIONS · {net.name.toUpperCase()}</Text>
          </View>

          <Text style={styles.title}>{selectedSite.name}</Text>
          <Text style={styles.subtitle}>
            {selectedSite.address} · {selectedSite.parish}
          </Text>

          <View style={styles.tiles}>
            <View style={styles.tile}>
              <Text style={styles.tileValue}>{route?.mins ?? '—'}</Text>
              <Text style={styles.tileLabel}>min drive</Text>
            </View>
            <View style={styles.tile}>
              <Text style={styles.tileValue}>{route ? route.km.toFixed(1) : '—'}</Text>
              <Text style={styles.tileLabel}>{route && !road ? 'km straight line' : 'km by road'}</Text>
            </View>
            <View style={styles.tile}>
              <Text style={styles.tileValue}>{arrival === null ? '—' : `${arrival}%`}</Text>
              <Text style={styles.tileLabel}>on arrival</Text>
            </View>
          </View>

          <Text style={styles.provenance}>{provenance}</Text>
          <Text style={styles.footnote}>
            {route && !road
              ? 'No drive time or arrival charge without a road route. Open in Maps for directions.'
              : arrival == null ? 'No arrival charge: your car has not reported a current battery level and range.' : 'Arrival charge is an estimate from the battery level and range your car last reported.'}
          </Text>

          {shown.length > 0 && (
            <>
              <Text style={styles.sectionLabel}>ROUTE</Text>
              <View style={styles.steps}>
                {shown.map((step, i) => (
                  <View key={`${step.text}-${i}`} style={[styles.stepRow, i < shown.length - 1 && styles.stepRowBorder]}>
                    <Text style={styles.stepText}>{step.text}</Text>
                    <Text style={styles.stepDistance}>{step.distance}</Text>
                  </View>
                ))}
                {remaining > 0 && (
                  <View style={styles.stepRow}>
                    <Text style={styles.stepMore}>Continue for {remaining} more turns</Text>
                  </View>
                )}
              </View>
            </>
          )}

          <View style={styles.actions}>
            <Pressable style={styles.primaryBtn} onPress={openInMaps} accessibilityRole="button">
              <Text style={styles.primaryBtnText}>Open in Maps</Text>
            </Pressable>
            <Pressable style={styles.secondaryBtn} onPress={() => openStation(selectedSite.id)} accessibilityRole="button">
              <Text style={styles.secondaryBtnText}>Charger details</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#E8E6E1' },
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
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '56%',
    backgroundColor: colors.screenBg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 18,
    shadowColor: '#14151A',
    shadowOpacity: 0.14,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  netRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  netDot: { width: 6, height: 6, borderRadius: 3 },
  netName: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 0.9 },
  title: { marginTop: 8, fontFamily: fonts.archivo.semibold, fontSize: 19, lineHeight: 23, color: colors.textPrimary },
  subtitle: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 13, color: colors.textMuted },
  tiles: { marginTop: 14, flexDirection: 'row', gap: 8 },
  tile: {
    flex: 1,
    backgroundColor: colors.screenBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 13,
  },
  tileValue: { fontFamily: fonts.mono.semibold, fontSize: 21, color: colors.textPrimary },
  tileLabel: { marginTop: 5, fontFamily: fonts.archivo.regular, fontSize: 11, color: colors.textFaint },
  provenance: {
    marginTop: 12,
    fontFamily: fonts.mono.medium,
    fontSize: 11,
    letterSpacing: 0.9,
    color: colors.textFaint,
  },
  footnote: { marginTop: 5, fontFamily: fonts.archivo.regular, fontSize: 11.5, lineHeight: 16, color: colors.textFaint },
  sectionLabel: {
    marginTop: 18,
    marginBottom: 9,
    fontFamily: fonts.mono.medium,
    fontSize: 11,
    letterSpacing: 1.35,
    color: colors.textFaint,
  },
  steps: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 15,
  },
  stepRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  stepText: { flex: 1, fontFamily: fonts.archivo.regular, fontSize: 13.5, color: colors.textPrimary },
  stepDistance: { fontFamily: fonts.mono.medium, fontSize: 11.5, color: colors.textFaint },
  stepMore: { fontFamily: fonts.archivo.medium, fontSize: 13, color: colors.textFaint },
  actions: { marginTop: 16, gap: 9 },
  primaryBtn: { height: 50, borderRadius: 12, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 15.5, color: '#fff' },
  secondaryBtn: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textPrimary },
});
