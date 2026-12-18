import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radii } from '../theme';
import { useApp } from '../state/AppState';
import { Card, ScreenHeader, SectionLabel } from '../components/ui';
import { YourDataPanel } from '../components/live';

const TONE_BG: Record<string, string> = {
  success: colors.successBg,
  neutral: colors.tagNeutralBg,
  brand: colors.tealTint,
};
const TONE_FG: Record<string, string> = {
  success: colors.successText,
  neutral: colors.textSecondary,
  brand: colors.teal,
};

export default function PrivacyScreen() {
  const { goAccount, goPermissions, goSessions, services, retention, scopeSummary, live, liveDriver } = useApp();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 100 }]}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader title="Privacy &amp; data" onBack={goAccount} />

      <Text style={styles.intro}>
        What Tropos holds about you, who can see it, how long it is kept, and how to stop it.
      </Text>

      {live ? (
        <YourDataPanel
          privacy={liveDriver.privacy}
          onExport={liveDriver.exportData}
          onErase={liveDriver.requestErasure}
          onAcknowledge={() => void liveDriver.acknowledgeNotice()}
        />
      ) : null}

      <View>
        <SectionLabel style={styles.sectionSpacing}>CONNECTED SERVICES</SectionLabel>
        <View style={styles.serviceList}>
          {services.map((s) => (
            <View key={s.name} style={styles.serviceCard}>
              <View style={styles.serviceTop}>
                <View style={styles.serviceCopy}>
                  <Text style={styles.serviceName}>{s.name}</Text>
                  <Text style={styles.serviceShares}>{s.shares}</Text>
                </View>
                <View style={[styles.statePill, { backgroundColor: TONE_BG[s.tone] }]}>
                  <Text style={[styles.statePillText, { color: TONE_FG[s.tone] }]}>{s.state}</Text>
                </View>
              </View>
              <View style={styles.serviceFooter}>
                <Text style={styles.serviceMeta}>{s.meta}</Text>
                <Text style={styles.serviceAction}>{s.action}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      <View>
        <SectionLabel style={styles.sectionSpacing}>WHAT IS KEPT, AND FOR HOW LONG</SectionLabel>
        <Card>
          {retention.map((r, i) => (
            <View key={r.name} style={[styles.retentionRow, i < retention.length - 1 && styles.retentionRowBorder]}>
              <View style={styles.retentionCopy}>
                <Text style={styles.retentionName}>{r.name}</Text>
                <Text style={styles.retentionWhy}>{r.why}</Text>
              </View>
              <Text style={styles.retentionKeep}>{r.keep}</Text>
            </View>
          ))}
        </Card>
      </View>

      <View>
        <SectionLabel style={styles.sectionSpacing}>YOUR CONTROLS</SectionLabel>
        <Card>
          <Pressable style={[styles.controlRow, styles.controlRowBorder]} onPress={goPermissions}>
            <Text style={styles.controlLabel}>Vehicle permissions</Text>
            <Text style={styles.controlValue}>{scopeSummary} ›</Text>
          </Pressable>
          <View style={[styles.controlRow, styles.controlRowBorder]}>
            <Text style={styles.controlLabel}>Phone location</Text>
            <Text style={styles.controlValue}>{live ? '›' : 'While using the app ›'}</Text>
          </View>
          <View style={[styles.controlRow, styles.controlRowBorder]}>
            <Text style={styles.controlLabel}>Consent history</Text>
            <Text style={styles.controlValue}>{live ? `${liveDriver.privacy?.consents?.length ?? '—'} entries ›` : '7 entries ›'}</Text>
          </View>
          <View style={[styles.controlRow, styles.controlRowBorder]}>
            <Text style={styles.controlLabel}>Marketing messages</Text>
            <Text style={styles.controlValue}>{live ? (liveDriver.privacy?.preferences?.productUpdates ? 'On ›' : 'Off ›') : 'Off ›'}</Text>
          </View>
          <Pressable style={[styles.controlRow, styles.controlRowBorder]} onPress={goSessions}>
            <Text style={styles.controlLabel}>Devices &amp; sign-ins</Text>
            <Text style={styles.controlValue}>{live ? '›' : '3 active ›'}</Text>
          </Pressable>
          <Pressable style={[styles.controlRow, styles.controlRowBorder]} onPress={live ? () => void liveDriver.exportData() : undefined} disabled={!live}>
            <Text style={styles.controlLabel}>Download my data</Text>
            <Text style={styles.controlValue}>›</Text>
          </Pressable>
          <View style={styles.controlRow}>
            <Text style={styles.controlLabelDanger}>Delete my account</Text>
            <Text style={styles.controlValue}>›</Text>
          </View>
        </Card>
      </View>

      <View style={styles.notice}>
        <Text style={styles.noticeText}>
          A data download arrives as a file within 30 days. Deleting your account removes your profile, vehicles and
          permissions; charging receipts are retained for the statutory accounting period and then destroyed. Full
          policy in the privacy notice.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.screenBg },
  content: { paddingHorizontal: 20, gap: 16 },
  intro: { fontFamily: fonts.archivo.regular, fontSize: 14, lineHeight: 21.5, color: colors.textMuted },
  sectionSpacing: { marginBottom: 10 },
  serviceList: { gap: 8 },
  serviceCard: {
    paddingVertical: 15,
    paddingHorizontal: 16,
    backgroundColor: colors.cardBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
  },
  serviceTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  serviceCopy: { flex: 1, paddingRight: 8 },
  serviceName: { fontFamily: fonts.archivo.semibold, fontSize: 14.5, color: colors.textPrimary },
  serviceShares: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18.5, color: colors.textFaint },
  statePill: { paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6 },
  statePillText: { fontFamily: fonts.mono.semibold, fontSize: 9.5, letterSpacing: 0.8 },
  serviceFooter: {
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  serviceMeta: { flex: 1, fontFamily: fonts.mono.regular, fontSize: 11.5, color: colors.textFaint },
  serviceAction: { fontFamily: fonts.archivo.semibold, fontSize: 12, color: colors.teal },
  retentionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  retentionRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  retentionCopy: { flex: 1, paddingRight: 8 },
  retentionName: { fontFamily: fonts.archivo.medium, fontSize: 14, color: colors.textPrimary },
  retentionWhy: { marginTop: 3, fontFamily: fonts.archivo.regular, fontSize: 11.5, lineHeight: 16, color: colors.textFaint },
  retentionKeep: { fontFamily: fonts.mono.semibold, fontSize: 12, color: colors.textSecondary, textAlign: 'right' },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  controlRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  controlLabel: { fontFamily: fonts.archivo.medium, fontSize: 15, color: colors.textPrimary },
  controlLabelDanger: { fontFamily: fonts.archivo.medium, fontSize: 15, color: colors.danger },
  controlValue: { fontFamily: fonts.archivo.regular, fontSize: 14, color: colors.textFaint },
  notice: { paddingVertical: 14, paddingHorizontal: 16, backgroundColor: '#F1F0EB', borderRadius: 13 },
  noticeText: { fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 20, color: colors.textMuted },
});
