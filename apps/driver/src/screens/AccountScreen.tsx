import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { ExperienceCentreLink } from '../components/ExperienceCentreLink';
import { currencyLabel as curLabel } from '../state/chargingFlow';

const reportsLabel = (c: readonly { state: string }[]) => {
  const open = c.filter((x) => x.state !== 'resolved' && x.state !== 'closed').length;
  return open ? `${open} open` : c.length ? 'None open' : 'None';
};

export default function AccountScreen() {
  const {
    vehicles,
    liveDriver,
    logOut,
    balance,
    referralCredit,
    unreadLabel,
    goWallet,
    goGarage,
    goHomeCharge,
    goRewards,
    goHistory,
    goNotifications,
    goIssue,
    goReports,
    goPrivacy,
    profile,
    services,
    live,
  } = useApp();
  const insets = useSafeAreaInsets();

  const walletCur = live ? curLabel(liveDriver.walletCurrency) : 'EC$';
  const supportRows = [
    live
      ? { label: 'Your reports', value: `${liveDriver.casesOk == null ? '' : liveDriver.casesOk || liveDriver.cases.length ? reportsLabel(liveDriver.cases) : '—'} ›`, onPress: goReports }
      : { label: 'Help & contact', value: '›', onPress: goIssue },
    { label: 'Report a charger problem', value: '›', onPress: goIssue },
    { label: 'Privacy & data', value: live && !services.length ? '›' : `${services.length} services ›`, onPress: goPrivacy },
  ];

  const accountRows = [
    { label: 'Wallet & payment', value: live && liveDriver.balanceMinor == null ? '— ›' : `${walletCur} ${balance} ›`, onPress: goWallet },
    { label: 'Garage', value: `${vehicles.length === 0 ? 'No vehicles' : vehicles.length === 1 ? '1 vehicle' : `${vehicles.length} vehicles`} ›`, onPress: goGarage },
    { label: 'Home charging', value: live ? 'Manual log ›' : 'REAP Home 7.4 kW ›', onPress: goHomeCharge },
    { label: 'Refer & earn', value: live ? 'Not in the beta ›' : `${referralCredit} earned ›`, onPress: goRewards },
    { label: 'Receipts', value: '›', onPress: goHistory },
    { label: 'Notifications', value: `${unreadLabel} ›`, onPress: goNotifications },
  ];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100, paddingHorizontal: 20 }}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.profileRow}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{profile.initials}</Text>
        </View>
        <View>
          <Text style={styles.name} accessibilityRole="header">{profile.name}</Text>
          <Text style={styles.email}>{profile.email}</Text>
        </View>
      </View>

      <View style={styles.currencyCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.currencyTitle}>Currency</Text>
          <Text style={styles.currencySub}>Prices and receipts are shown in the currency each station charges in{live && liveDriver.walletCurrency ? `; your wallet is held in ${walletCur}` : ''}. Tropos does not convert currencies.</Text>
        </View>
      </View>

      <Text style={styles.sectionLabel}>ACCOUNT</Text>
      <View style={styles.card}>
        {accountRows.map((row, i) => (
          <Pressable
            key={row.label}
            style={[styles.row, i < accountRows.length - 1 && styles.rowBorder]}
            onPress={row.onPress}
            accessibilityRole="button"
          >
            <Text style={styles.rowLabel}>{row.label}</Text>
            <Text style={styles.rowValue}>{row.value}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.sectionLabel}>SUPPORT</Text>
      <View style={styles.card}>
        {supportRows.map((row, i) => (
          <Pressable
            key={row.label}
            style={[styles.row, i < supportRows.length - 1 && styles.rowBorder]}
            onPress={row.onPress}
            accessibilityRole="button"
          >
            <Text style={styles.rowLabel}>{row.label}</Text>
            <Text style={styles.rowValue}>{row.value}</Text>
          </Pressable>
        ))}
      </View>

      <Pressable style={styles.logoutBtn} onPress={logOut} accessibilityRole="button">
        <Text style={styles.logoutText}>Log out</Text>
      </Pressable>

      <View style={styles.footer}>
        <Text style={styles.footerLabel}>TROPOS DRIVER · OPERATED BY</Text>
        <Image source={require('../../assets/reap/reap-wordmark.png')} style={styles.wordmark} resizeMode="contain" />
      </View>
      <ExperienceCentreLink />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.avatarBg, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.archivo.semibold, fontSize: 18, color: colors.textSecondary },
  name: { fontFamily: fonts.archivo.semibold, fontSize: 20, color: colors.textPrimary },
  email: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 13, color: colors.textFaint },
  currencyCard: { marginTop: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 15, paddingHorizontal: 16, backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: 13 },
  currencyTitle: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  currencySub: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textFaint },
  currencyBtn: { height: 36, paddingHorizontal: 14, borderWidth: 1, borderColor: '#D8D5CF', backgroundColor: colors.screenBg, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  currencyBtnText: { fontFamily: fonts.mono.semibold, fontSize: 12, color: colors.textPrimary },
  sectionLabel: { marginTop: 18, marginBottom: 10, fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 1.3, color: colors.textFaint },
  card: { backgroundColor: colors.cardBg, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 15 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowLabel: { fontFamily: fonts.archivo.medium, fontSize: 15, color: colors.textPrimary },
  rowValue: { fontFamily: fonts.archivo.regular, fontSize: 14, color: colors.textFaint },
  logoutBtn: { marginTop: 18, height: 50, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.cardBg, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  logoutText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.danger },
  footer: { marginTop: 22, alignItems: 'center', gap: 10 },
  footerLabel: { fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 1.5, color: colors.textFaint },
  wordmark: { width: 190, height: 53 },
});
