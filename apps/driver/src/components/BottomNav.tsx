// The bar at the bottom: Home, Map, Charge, History, Account.
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme';
import { Screen, useApp } from '../state/AppState';
import { BoltIcon, HomeIcon, MapPinIcon, PersonIcon, QrIcon, ReceiptIcon } from './icons';

/** Without the phone's own bottom inset. The five labels share one line; the Charge label used to touch the edge. */
export const NAV_HEIGHT = 70;

const ON = colors.textPrimary;
const OFF = colors.navOff;

/** Account tab reads active across all of its sub-pages. */
const ACCOUNT_SCREENS: Screen[] = [
  'account',
  'wallet',
  'topup',
  'rewards',
  'garage',
  'homecharge',
  'ev',
  'analytics',
  'permissions',
  'privacy',
  'sessions',
  'connect',
  'consent',
  'reports',
  'notifications',
];

export default function BottomNav() {
  const { screen, goHome, goMap, goScan, goSession, goHistory, goAccount, sessionOpen } = useApp();
  const insets = useSafeAreaInsets();

  const homeColor = screen === 'home' ? ON : OFF;
  const mapColor = screen === 'map' || screen === 'station' ? ON : OFF;
  const historyColor = screen === 'history' ? ON : OFF;
  const accountColor = ACCOUNT_SCREENS.includes(screen) ? ON : OFF;

  const tab = (label: string, active: boolean, onPress: () => void, Icon: React.ComponentType<{ color: string }>) => (
    <Pressable style={styles.item} onPress={onPress} accessibilityRole="button" accessibilityLabel={active ? `${label}, current screen` : label}>
      <Icon color={active ? ON : OFF} />
      <Text style={[styles.label, { color: active ? ON : OFF }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={[styles.bar, { height: NAV_HEIGHT + insets.bottom, paddingBottom: insets.bottom }]}>
      {tab('Home', homeColor === ON, goHome, HomeIcon)}
      {tab('Map', mapColor === ON, goMap, MapPinIcon)}
      <Pressable style={styles.item} onPress={sessionOpen ? goSession : goScan} accessibilityRole="button" accessibilityLabel={sessionOpen ? 'Open your charging session' : 'Charge: scan a charger'}>
        <View style={[styles.qrButton, sessionOpen && styles.qrButtonLive]}>
          {sessionOpen ? <BoltIcon color={colors.teal} size={22} /> : <QrIcon color="#fff" size={22} />}
        </View>
        <Text style={[styles.label, { color: colors.teal }]}>{sessionOpen ? 'Charging' : 'Charge'}</Text>
      </Pressable>
      {tab('History', historyColor === ON, goHistory, ReceiptIcon)}
      {tab('Account', accountColor === ON, goAccount, PersonIcon)}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.screenBg, // opaque: at 96 % the text underneath showed through the labels
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    paddingTop: 8,
    paddingHorizontal: 6,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    height: 54,
  },
  qrButton: {
    width: 46,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrButtonLive: { backgroundColor: colors.lime },
  label: {
    fontFamily: fonts.archivo.semibold,
    fontSize: 11,
  },
});
