import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, describeError } from '../data/live';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';

export default function DevicesScreen() {
  const { live } = useApp();
  return live ? <LiveDevices /> : <DemoDevices />;
}

type AuthSession = { id: string; method: string; mfa: boolean; userAgent: string | null; createdAt: string; lastUsedAt: string; expiresAt: string; current: boolean };
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const deviceName = (ua: string | null) => !ua ? 'Unknown device' : /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android device' : /Windows/.test(ua) ? 'Windows browser' : /Mac OS/.test(ua) ? 'Mac browser' : /Linux/.test(ua) ? 'Linux browser' : 'Browser or app';

/** Live: the account's real sign-in sessions from Tropos Core; any of them can be signed out. */
function LiveDevices() {
  const { goPrivacy, goBack, logOut } = useApp();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<AuthSession[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => { try { setRows((await api.authSessions()).data); } catch (e) { setMsg(describeError(e)); } }, []);
  useEffect(() => { void load(); }, [load]);
  const revoke = async (r: AuthSession) => {
    if (r.current) { logOut(); return; }
    try { await api.request('POST', `/v1/auth/sessions/${encodeURIComponent(r.id)}/revoke`, {}); setMsg(`Signed out ${deviceName(r.userAgent)}.`); await load(); }
    catch (e) { setMsg(describeError(e)); }
  };
  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}>
      <View style={styles.headerRow}>
        <Pressable style={styles.backBtn} onPress={() => { if (!goBack()) goPrivacy(); }} hitSlop={6} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={styles.backChevron}>‹</Text>
        </Pressable>
        <Text style={styles.title} accessibilityRole="header">Devices &amp; sign-ins</Text>
      </View>
      {msg ? <Text style={styles.deviceMeta} accessibilityRole="alert">{msg}</Text> : null}
      {rows == null && !msg ? <Text style={styles.deviceMeta}>Loading…</Text> : null}
      <View style={styles.list}>
        {(rows ?? []).map((r) => (
          <View key={r.id} style={[styles.deviceCard, r.current && styles.deviceCardCurrent]}>
            <View style={styles.deviceRow}>
              <View style={{ flex: 1 }}>
                <View style={styles.deviceNameRow}>
                  <Text style={styles.deviceName}>{deviceName(r.userAgent)}</Text>
                  {r.current ? <Text style={[styles.deviceTag, { color: colors.teal }]}>THIS DEVICE</Text> : null}
                </View>
                <Text style={styles.deviceMeta}>Signed in {when(r.createdAt)} · last used {when(r.lastUsedAt)}{r.mfa ? ' · 2-step' : ''}</Text>
              </View>
              <Pressable onPress={() => void revoke(r)} accessibilityRole="button" accessibilityLabel={`Sign out ${deviceName(r.userAgent)}`} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Text style={[styles.deviceAction, { color: colors.teal }]}>Sign out</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>
      <Text style={[styles.deviceMeta, { marginTop: 12 }]}>Don't recognise a sign-in? Sign it out, then change the password of the account you use to sign in to Tropos.</Text>
    </ScrollView>
  );
}

function DemoDevices() {
  const { goPrivacy, devices, logOut } = useApp();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.backBtn} onPress={goPrivacy} hitSlop={6}>
          <Text style={styles.backChevron}>‹</Text>
        </Pressable>
        <Text style={styles.title}>Devices &amp; sign-ins</Text>
      </View>

      <View style={styles.list}>
        {devices.map((d) => (
          <View
            key={d.name}
            style={[
              styles.deviceCard,
              d.current && styles.deviceCardCurrent,
              d.unrecognised && styles.deviceCardUnrecognised,
            ]}
          >
            <View style={styles.deviceRow}>
              <View style={{ flex: 1 }}>
                <View style={styles.deviceNameRow}>
                  <Text style={styles.deviceName}>{d.name}</Text>
                  {!!d.tag && (
                    <Text
                      style={[
                        styles.deviceTag,
                        { color: d.unrecognised ? colors.dangerInk : d.current ? colors.teal : colors.textFaint },
                      ]}
                    >
                      {d.tag}
                    </Text>
                  )}
                </View>
                <Text style={styles.deviceMeta}>
                  {d.where} · {d.when}
                </Text>
              </View>
              {!!d.action && (
                <Text style={[styles.deviceAction, { color: d.unrecognised ? colors.danger : colors.teal }]}>
                  {d.action}
                </Text>
              )}
            </View>
          </View>
        ))}
      </View>

      <View style={styles.notice}>
        <View style={styles.noticeLabelRow}>
          <View style={styles.noticeDot} />
          <Text style={styles.noticeLabel}>NEW SIGN-IN 11 SEP</Text>
        </View>
        <Text style={styles.noticeBody}>
          A browser in Bridgetown signed in to your account. If that was not you, sign out everywhere and change your
          password.
        </Text>
      </View>

      <Pressable accessibilityRole="button" style={styles.signOutBtn} onPress={logOut}>
        <Text style={styles.signOutText}>Sign out of all devices</Text>
      </Pressable>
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
  title: { fontFamily: fonts.archivo.semibold, fontSize: 22, letterSpacing: -0.44, color: colors.textPrimary, flexShrink: 1 },
  list: { gap: 8 },
  deviceCard: {
    paddingVertical: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
  },
  deviceCardCurrent: { borderWidth: 1.5, borderColor: colors.teal },
  deviceCardUnrecognised: { borderColor: colors.dangerBorder },
  deviceRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  deviceNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  deviceName: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  deviceTag: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 1 },
  deviceMeta: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textFaint },
  deviceAction: { fontFamily: fonts.archivo.semibold, fontSize: 12.5 },
  notice: {
    paddingVertical: 14,
    paddingHorizontal: 15,
    backgroundColor: colors.amberTint,
    borderWidth: 1,
    borderColor: colors.amberBorder,
    borderRadius: 13,
  },
  noticeLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noticeDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.amberDot },
  noticeLabel: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 1.3, color: colors.amberInk },
  noticeBody: { marginTop: 7, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18.5, color: colors.amberInk2 },
  signOutBtn: {
    height: 50,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.danger },
});
