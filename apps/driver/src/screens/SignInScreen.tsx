import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';

export default function SignInScreen() {
  const { goWelcome, goHome, live, liveDriver } = useApp();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('a.charles@example.invalid');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  if (live) {
    // Live: the managed identity provider handles passwords and MFA; Tropos never sees them.
    return (
      <View style={[styles.container, { paddingTop: insets.top + 30, paddingBottom: insets.bottom + 40 }]}>
        <Pressable accessibilityRole="button" style={styles.backBtn} onPress={goWelcome} accessibilityLabel="Back">
          <Text style={styles.backChevron}>‹</Text>
        </Pressable>
        <Text style={styles.title}>Sign in</Text>
        <Text style={styles.subtitle}>You'll continue to the Tropos sign-in page, then come back here. Tropos never sees your password.</Text>
        <View style={styles.bottom}>
          <Pressable
            style={[styles.primaryBtn, busy && { opacity: 0.6 }]}
            disabled={busy}
            accessibilityRole="button"
            onPress={async () => {
              setBusy(true);
              const ok = liveDriver.auth === 'signed-in' || (await liveDriver.signIn());
              setBusy(false);
              if (ok) goHome();
            }}
          >
            <Text style={styles.primaryBtnText}>{liveDriver.auth === 'signed-in' ? 'Continue' : busy ? 'Opening sign-in…' : 'Continue to sign-in'}</Text>
          </Pressable>
          <Text style={styles.caption}>Closed beta: accounts are by invitation. Visitor charging with a card is not available in the beta.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + 30, paddingBottom: insets.bottom + 40 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.backBtn} onPress={goWelcome}>
        <Text style={styles.backChevron}>‹</Text>
      </Pressable>

      <Text style={styles.title}>Sign in</Text>
      <Text style={styles.subtitle}>Use the email linked to your Tropos account.</Text>

      <View style={styles.form}>
        <View style={styles.field}>
          <Text style={styles.label}>EMAIL</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>PASSWORD</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Passphrase"
            placeholderTextColor={colors.textFaint}
          />
        </View>
      </View>

      <Text style={styles.forgot}>Forgot password</Text>

      <View style={styles.bottom}>
        <Pressable accessibilityRole="button" style={styles.primaryBtn} onPress={goHome}>
          <Text style={styles.primaryBtnText}>Continue</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.secondaryBtn} onPress={goHome}>
          <Text style={styles.secondaryBtnText}>Continue as visitor</Text>
        </Pressable>
        <Text style={styles.caption}>
          Visitors can browse chargers without an account. Charging needs an account; prices are shown in each station's own currency.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.screenBg,
    paddingHorizontal: 24,
  },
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
  backChevron: { fontSize: 20, color: colors.textPrimary },
  title: {
    marginTop: 26,
    fontFamily: fonts.archivo.semibold,
    fontSize: 30,
    letterSpacing: -0.6,
    color: colors.textPrimary,
  },
  subtitle: {
    marginTop: 8,
    fontFamily: fonts.archivo.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
  form: {
    marginTop: 28,
    gap: 15,
  },
  field: { gap: 7 },
  label: {
    fontFamily: fonts.mono.medium,
    fontSize: 11,
    letterSpacing: 1.2,
    color: colors.textMuted,
  },
  input: {
    height: 52,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.cardBg,
    paddingHorizontal: 14,
    fontFamily: fonts.archivo.regular,
    fontSize: 16,
    color: colors.textPrimary,
  },
  forgot: {
    marginTop: 15,
    fontFamily: fonts.archivo.semibold,
    fontSize: 14,
    color: colors.teal,
  },
  bottom: {
    marginTop: 'auto',
    gap: 10,
  },
  primaryBtn: {
    height: 54,
    borderRadius: radii.md,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16, color: '#fff' },
  secondaryBtn: {
    height: 54,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16, color: colors.textPrimary },
  caption: {
    textAlign: 'center',
    fontFamily: fonts.archivo.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.textFaint,
    paddingHorizontal: 6,
  },
});
