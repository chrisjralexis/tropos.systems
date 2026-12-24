import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme';
import { useApp } from '../state/AppState';

export default function WelcomeScreen() {
  const { goVehicle, goSignIn } = useApp();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top + 84, paddingBottom: insets.bottom + 40 }]}>
      <View>
        <Text style={styles.eyebrow}>TROPOS</Text>
        <Text style={styles.headline}>
          Know where{'\n'}the power is.
        </Text>
        <Text style={styles.subtitle}>Find, start and pay for charging across Grenada and the Eastern Caribbean.</Text>
      </View>

      <View style={styles.actions}>
        <Pressable accessibilityRole="button" style={styles.primaryBtn} onPress={goVehicle}>
          <Text style={styles.primaryBtnText}>Create account</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.secondaryBtn} onPress={goSignIn}>
          <Text style={styles.secondaryBtnText}>Sign in</Text>
        </Pressable>
        <View style={styles.brandRow}>
          <View style={styles.markChip}>
            <Image source={require('../../assets/reap/reap-mark.png')} style={styles.mark} resizeMode="contain" />
          </View>
          <Text style={styles.brandText}>REAP CHARGE — POWERED BY TROPOS</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.tealDeep,
    justifyContent: 'space-between',
    paddingHorizontal: 28,
  },
  eyebrow: {
    fontFamily: fonts.mono.semibold,
    fontSize: 13,
    letterSpacing: 4.4,
    color: colors.lime,
  },
  headline: {
    marginTop: 36,
    fontFamily: fonts.archivo.semibold,
    fontSize: 39,
    lineHeight: 42,
    letterSpacing: -1,
    color: colors.textOnDark,
  },
  subtitle: {
    marginTop: 20,
    fontFamily: fonts.archivo.regular,
    fontSize: 15.5,
    lineHeight: 24,
    color: colors.textOnDarkMuted,
    maxWidth: 290,
  },
  actions: {
    gap: 10,
  },
  primaryBtn: {
    height: 54,
    borderRadius: 12,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontFamily: fonts.archivo.semibold,
    fontSize: 16,
    color: colors.teal,
  },
  secondaryBtn: {
    height: 54,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.tealBorderDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontFamily: fonts.archivo.semibold,
    fontSize: 16,
    color: colors.textOnDark,
  },
  brandRow: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  markChip: {
    width: 30,
    height: 30,
    backgroundColor: colors.textOnDark,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { width: 22, height: 22 },
  brandText: {
    fontFamily: fonts.mono.medium,
    fontSize: 11,
    letterSpacing: 1.5,
    color: colors.textOnDarkMuted,
  },
});
