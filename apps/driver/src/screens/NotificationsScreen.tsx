import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { ScreenHeader, SectionLabel } from '../components/ui';
import { LiveNotifications } from '../components/live';

export default function NotificationsScreen() {
  const {
    goHome,
    goComplete,
    goStation,
    hasUnread,
    markAllRead,
    resetUnread,
    finalCost,
    currencyLabel,
    idleFee,
    live,
    liveDriver, openNotification } = useApp();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100, paddingHorizontal: 20 }}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <ScreenHeader title="Notifications" onBack={goHome} />
        {!live && hasUnread && (
          <Pressable accessibilityRole="button" onPress={markAllRead} hitSlop={8}>
            <Text style={styles.markAllRead}>Mark all read</Text>
          </Pressable>
        )}
      </View>

      {live ? (
        <LiveNotifications
          items={liveDriver.notifications}
          loaded={liveDriver.notificationsOk}
          onMarkAll={() => void liveDriver.markAllRead()}
          prefs={liveDriver.privacy?.preferences?.notify ?? null}
          onPref={(k, on) => void liveDriver.setNotify(k, on)}
          onOpen={openNotification}
        />
      ) : hasUnread ? (
        <View style={styles.groups}>
          <View>
            <SectionLabel style={styles.groupLabel}>TODAY</SectionLabel>
            <View style={styles.list}>
              <Pressable accessibilityRole="button" style={[styles.item, styles.itemUnreadSession]} onPress={goComplete}>
                <View style={styles.itemHead}>
                  <Text style={styles.itemTitle}>Charging complete</Text>
                  <Text style={styles.itemTime}>14:25</Text>
                </View>
                <Text style={styles.itemBody}>
                  27.3 kWh at Grand Anse · {currencyLabel} {finalCost} charged to Visa ···· 4417.
                </Text>
              </Pressable>

              <Pressable accessibilityRole="button" style={[styles.item, styles.itemUnreadAvailability]} onPress={goStation}>
                <View style={styles.itemHead}>
                  <Text style={styles.itemTitle}>Connector free</Text>
                  <Text style={styles.itemTime}>11:08</Text>
                </View>
                <Text style={styles.itemBody}>
                  The CCS2 bay you asked about at Port Louis Marina is now available.
                </Text>
              </Pressable>
            </View>
          </View>

          <View>
            <SectionLabel style={styles.groupLabel}>EARLIER</SectionLabel>
            <View style={styles.list}>
              <View style={styles.item}>
                <View style={styles.itemHead}>
                  <Text style={styles.itemTitleRead}>Idle fee applied</Text>
                  <Text style={styles.itemTime}>Yest.</Text>
                </View>
                <Text style={styles.itemBodyRead}>
                  You stayed connected 22 minutes after the charge finished at True Blue Bay. {currencyLabel} {idleFee}{' '}
                  per minute after 15 minutes.
                </Text>
              </View>

              <View style={styles.item}>
                <View style={styles.itemHead}>
                  <Text style={styles.itemTitleRead}>Planned maintenance</Text>
                  <Text style={styles.itemTime}>11 Sep</Text>
                </View>
                <Text style={styles.itemBodyRead}>
                  Grenville Town Centre is offline 14 Sep, 06:00–11:00 for a transformer upgrade.
                </Text>
              </View>

              <View style={styles.item}>
                <View style={styles.itemHead}>
                  <Text style={styles.itemTitleRead}>New site live</Text>
                  <Text style={styles.itemTime}>8 Sep</Text>
                </View>
                <Text style={styles.itemBodyRead}>
                  Hillsborough, Carriacou — two 22 kW AC bays, open 06:00–22:00.
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.settingsRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.settingsTitle}>Notification settings</Text>
              <Text style={styles.settingsSub}>Session, price and outage alerts</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </View>
        </View>
      ) : (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <View style={styles.emptyBell} />
          </View>
          <Text style={styles.emptyTitle}>You&rsquo;re all caught up</Text>
          <Text style={styles.emptyBody}>
            Session updates, outages and price changes for your saved sites will appear here.
          </Text>
          <Pressable accessibilityRole="button" style={styles.replayBtn} onPress={resetUnread}>
            <Text style={styles.replayBtnText}>Replay alerts</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  markAllRead: { fontFamily: fonts.archivo.semibold, fontSize: 13, color: colors.teal },
  groups: { marginTop: 20, gap: 16 },
  groupLabel: { marginBottom: 9 },
  list: { gap: 8 },
  item: {
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    paddingVertical: 14,
    paddingHorizontal: 15,
  },
  itemUnreadSession: { borderLeftWidth: 3, borderLeftColor: colors.teal },
  itemUnreadAvailability: { borderLeftWidth: 3, borderLeftColor: colors.success },
  itemHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  itemTitle: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary, flex: 1 },
  itemTitleRead: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textSecondary, flex: 1 },
  itemTime: { fontFamily: fonts.mono.regular, fontSize: 11, color: colors.textFaint },
  itemBody: { marginTop: 5, fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 19, color: colors.textMuted },
  itemBodyRead: { marginTop: 5, fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 19, color: colors.textFaint },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
  },
  settingsTitle: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  settingsSub: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textFaint },
  chevron: { fontFamily: fonts.archivo.regular, fontSize: 14, color: colors.textFaint },
  empty: { marginTop: 80, alignItems: 'center', gap: 12, paddingHorizontal: 24 },
  emptyIcon: {
    width: 56,
    height: 56,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderDashed,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBell: {
    width: 16,
    height: 14,
    borderWidth: 2,
    borderColor: colors.chipMuted,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  emptyTitle: { fontFamily: fonts.archivo.semibold, fontSize: 18, color: colors.textPrimary },
  emptyBody: {
    fontFamily: fonts.archivo.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.textFaint,
    textAlign: 'center',
    maxWidth: 250,
  },
  replayBtn: {
    marginTop: 4,
    height: 42,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cardBg,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replayBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 13, color: colors.textSecondary },
});
