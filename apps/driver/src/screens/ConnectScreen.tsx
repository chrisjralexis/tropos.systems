import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { LiveDeferred } from '../components/live';
import { ScreenHeader } from '../components/ui';

const BRANDS = ['BYD', 'Hyundai', 'Tesla', 'BMW', 'Mercedes-Benz', 'Riddara'];

export default function ConnectScreen() {
  const { goGarage, goBack, goConsent, goVehicle, live } = useApp();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 40 }]}
      showsVerticalScrollIndicator={false}
    >
      <LiveDeferred what="Choosing a car brand (the beta uses a simulated vehicle-data provider)" />
      <ScreenHeader title="Connect a vehicle" onBack={() => { if (!goBack()) goGarage(); }} />

      <Text style={styles.intro}>
        Connecting lets Tropos read your battery level and charging status so estimates stop being guesses. Not every
        vehicle can share live data — where it cannot, the app says so rather than showing a stale number.
      </Text>

      <View style={styles.routes}>
        {live ? (
          <Pressable style={styles.routeCard} onPress={goConsent} accessibilityRole="button">
            <View style={styles.routeHead}>
              <Text style={styles.routeTitle}>Simulated vehicle data</Text>
              <View style={[styles.pill, styles.pillAmber]}>
                <Text style={[styles.pillText, styles.pillTextAmber]}>BETA · SIMULATED</Text>
              </View>
            </View>
            <Text style={styles.routeBody}>
              No carmaker integration is connected yet. For testing, Tropos can link a simulated data feed to your
              active vehicle; its battery level is generated, not read from your car, and is labelled as simulated.
            </Text>
          </Pressable>
        ) : null}
        {!live ? (
        <Pressable accessibilityRole="button" style={styles.routeCard} onPress={goConsent}>
          <View style={styles.routeHead}>
            <Text style={styles.routeTitle}>Manufacturer account</Text>
            <View style={[styles.pill, styles.pillBrand]}>
              <Text style={[styles.pillText, styles.pillTextBrand]}>LIVE DATA</Text>
            </View>
          </View>
          <Text style={styles.routeBody}>
            Sign in with the carmaker. Battery level, range, odometer and charging status, updated while the car is
            awake.
          </Text>
          <View style={styles.brandRow}>
            {BRANDS.map((b) => (
              <View key={b} style={styles.brandChip}>
                <Text style={styles.brandChipText}>{b}</Text>
              </View>
            ))}
            <View style={styles.brandChip}>
              <Text style={styles.brandChipTextMuted}>+ others via Smartcar</Text>
            </View>
          </View>
        </Pressable>

        ) : null}

        <Pressable accessibilityRole="button" accessibilityState={{ disabled: live }} style={styles.routeCard} onPress={live ? undefined : goConsent} disabled={live}>
          <View style={styles.routeHead}>
            <Text style={styles.routeTitle}>Fleet or telematics account</Text>
            <View style={[styles.pill, styles.pillAmber]}>
              <Text style={[styles.pillText, styles.pillTextAmber]}>FLEET V2</Text>
            </View>
          </View>
          <Text style={styles.routeBody}>
            {live ? 'Not available in the beta. Fleet vehicles are assigned to you by your fleet manager in Tropos Operations and appear in Garage.' : 'For organisation vehicles already on Geotab or Samsara. Your fleet administrator authorises this once for the whole fleet.'}
          </Text>
        </Pressable>

        <Pressable accessibilityRole="button" style={styles.routeCard} onPress={goVehicle}>
          <View style={styles.routeHead}>
            <Text style={styles.routeTitle}>Add it manually</Text>
            <View style={[styles.pill, styles.pillNeutral]}>
              <Text style={[styles.pillText, styles.pillTextNeutral]}>NO TELEMETRY</Text>
            </View>
          </View>
          <Text style={styles.routeBody}>
            Make, model, battery size and connector. Everything still works — charging estimates come from the charger
            instead of the car.
          </Text>
        </Pressable>
      </View>

      <View style={styles.notice}>
        <Text style={styles.noticeText}>
          Tropos never asks for your carmaker password. You sign in on their page and grant permissions there; we
          receive a token you can revoke at any time from Vehicle permissions.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16 },
  intro: { fontFamily: fonts.archivo.regular, fontSize: 14, lineHeight: 21.5, color: colors.textMuted },
  routes: { gap: 9 },
  routeCard: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: 16,
  },
  routeHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  routeTitle: { fontFamily: fonts.archivo.semibold, fontSize: 15.5, color: colors.textPrimary, flexShrink: 1 },
  routeBody: { marginTop: 7, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18.5, color: colors.textFaint },
  pill: { paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6 },
  pillBrand: { backgroundColor: colors.tealTint },
  pillAmber: { backgroundColor: colors.labelChipBg },
  pillNeutral: { backgroundColor: colors.tagNeutralBg },
  pillText: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 0.9 },
  pillTextBrand: { color: colors.teal },
  pillTextAmber: { color: colors.amberInk },
  pillTextNeutral: { color: colors.textSecondary },
  brandRow: { marginTop: 11, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  brandChip: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: colors.screenBg,
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: 7,
  },
  brandChipText: { fontFamily: fonts.archivo.medium, fontSize: 11.5, color: colors.textSecondary },
  brandChipTextMuted: { fontFamily: fonts.archivo.medium, fontSize: 11.5, color: colors.textFaint },
  notice: { paddingVertical: 14, paddingHorizontal: 16, backgroundColor: '#F1F0EB', borderRadius: 13 },
  noticeText: { fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 20, color: colors.textMuted },
});
