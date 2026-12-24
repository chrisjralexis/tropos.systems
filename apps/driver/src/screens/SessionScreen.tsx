import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { colors, fonts } from '../theme';
import { useApp } from '../state/AppState';
import { RecoveredBanner } from '../components/live';

const RING_SIZE = 228;
const RING_RADIUS = 102;
const RING_CIRCUMFERENCE = 641;

export default function SessionScreen() {
  const { liveSessionView } = useApp();
  return liveSessionView ? <LiveSession /> : <DemoSession />;
}

const PHASE_COLOR: Record<string, string> = { charging: colors.lime, stopping: colors.amber, finalising: colors.amber, suspended: colors.amber, interrupted: colors.amber };
const time = (iso: string | null, timeZone?: string) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone }) : '—');

/** Live: everything on this screen is the last state Tropos Core reported for the session. */
function LiveSession() {
  const { liveSessionView: v, liveDriver, stopSession, goIssue, goHome } = useApp();
  const insets = useSafeAreaInsets();
  if (!v) return null;
  const color = PHASE_COLOR[v.phase] ?? colors.lime;
  const stopLabel = v.phase === 'finalising' ? 'Finalising…' : v.stopping ? 'Stopping…' : v.phase === 'interrupted' ? 'Stop from the charger' : v.phase === 'authorising' || v.phase === 'connecting' ? 'Cancel' : 'Stop charging';
  return (
    <ScrollView style={styles.container} contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }}>
      {liveDriver.recovered ? <RecoveredBanner onDismiss={liveDriver.dismissRecovered} /> : null}
      <Pressable style={styles.homeLink} onPress={goHome} accessibilityRole="button" accessibilityLabel="Back to Home. Charging continues.">
        <Text style={styles.homeLinkText}>‹ Home</Text>
        <Text style={styles.homeLinkNote}>Charging continues if you leave this screen</Text>
      </Pressable>
      <View accessibilityLiveRegion="polite">
        <View style={styles.liveRow}>
          <View style={[styles.pulseDot, { backgroundColor: color }]} />
          <Text style={[styles.liveLabel, { color }]} accessibilityRole="header">{v.label}</Text>
          {v.simulated ? <Text style={styles.simTag}>SIMULATED CHARGER</Text> : null}
        </View>
        <Text style={styles.siteName}>{v.siteName}</Text>
        <Text style={styles.siteMeta}>{v.chargerLine}</Text>
      </View>

      {v.link === 'retrying' ? (
        <View style={styles.noticeCard} accessibilityRole="alert">
          <Text style={styles.noticeTitle}>RECONNECTING TO TROPOS</Text>
          <Text style={styles.noticeBody}>Showing the last update ({time(v.lastSyncAt, v.timeZone)}). The charger carries on without the app; the screen updates when the connection returns.</Text>
          <Pressable style={styles.noticeBtn} onPress={liveDriver.retryNow} accessibilityRole="button"><Text style={styles.noticeBtnText}>Retry now</Text></Pressable>
        </View>
      ) : null}
      {v.stopError ? (
        <View style={styles.noticeCard} accessibilityRole="alert">
          <Text style={styles.noticeTitle}>STOP NOT CONFIRMED</Text>
          <Text style={styles.noticeBody}>{v.stopError}</Text>
        </View>
      ) : null}
      {v.phase === 'suspended' ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>CHARGING PAUSED</Text>
          <Text style={styles.noticeBody}>The vehicle or the charger has paused power delivery (for example, the battery is full or the car is scheduling). You pay only for energy delivered.</Text>
        </View>
      ) : null}
      {v.phase === 'interrupted' ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>CHARGER STOPPED REPORTING</Text>
          <Text style={styles.noticeBody}>Tropos lost contact with the charger, so the final reading is not known yet. You are never billed an estimate: the session is settled from the charger's own final reading when it reconnects, or reconciled by REAP operations. Stopping from the app is not possible meanwhile; use the stop button on the charger if you need to leave now.</Text>
        </View>
      ) : null}
      {v.phase === 'finalising' ? (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>FINALISING</Text>
          <Text style={styles.noticeBody}>The charger confirmed the end. Tropos is pricing the session and taking payment.</Text>
        </View>
      ) : null}

      <View style={styles.ringWrap} accessible accessibilityLabel={`${v.kwh} kilowatt hours delivered. Battery level not reported.`}>
        <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
          <Circle cx={RING_SIZE / 2} cy={RING_SIZE / 2} r={RING_RADIUS} fill="none" stroke={colors.tealRingTrack} strokeWidth={14} />
        </Svg>
        <View style={styles.ringCenter}>
          <Text style={styles.socText}>{v.kwh}<Text style={styles.socUnit}> kWh</Text></Text>
          <Text style={styles.etaLabel}>DELIVERED SO FAR</Text>
          <Text style={[styles.etaLabel, { marginTop: 4 }]}>BATTERY LEVEL NOT REPORTED</Text>
        </View>
      </View>

      <View style={styles.statsGrid}>
        <StatTile value={v.power} unit=" kW" label="Current power" />
        <StatTile value={v.elapsed} label="Duration" />
        <StatTile value={v.costEstimate ?? '—'} label={`Estimated cost · ${v.currency}`} />
        <StatTile value={time(v.lastSyncAt, v.timeZone)} label="Last update" />
      </View>
      <Text style={styles.estimateNote}>The final amount is priced by Tropos from the charger's meter when the session ends.</Text>

      <View style={styles.bottom}>
        <View style={styles.secondaryRow}>
          <Pressable style={styles.secondaryBtn} onPress={goIssue} accessibilityRole="button">
            <Text style={styles.secondaryBtnText}>Help</Text>
          </Pressable>
          <Pressable style={styles.secondaryBtn} onPress={goIssue} accessibilityRole="button">
            <Text style={styles.secondaryBtnText}>Report issue</Text>
          </Pressable>
        </View>
        <Pressable style={[styles.stopBtn, !v.canStop && styles.stopBtnDisabled]} onPress={stopSession} disabled={!v.canStop}
          accessibilityRole="button" accessibilityState={{ disabled: !v.canStop, busy: v.stopping }}>
          {v.stopping && v.phase !== 'finalising' && liveDriver.busy.stop ? <ActivityIndicator color={colors.tealDeep} /> : <Text style={styles.stopBtnText}>{stopLabel}</Text>}
        </Pressable>
      </View>
    </ScrollView>
  );
}

function DemoSession() {
  const {
    stopSession,
    resumeSession,
    goIssue,
    ringOffset,
    sessionSoc,
    sessionChargerLine,
    etaLabel,
    power,
    kwh,
    elapsed,
    cost,
    currencyLabel,
    statusLabel,
    statusColor,
    paused,
    isOffline,
    liveDriver,
  } = useApp();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 20 }]}>
      {liveDriver.recovered ? <RecoveredBanner onDismiss={liveDriver.dismissRecovered} /> : null}
      <View>
        <View style={styles.liveRow}>
          <View style={[styles.pulseDot, { backgroundColor: statusColor }]} />
          <Text style={[styles.liveLabel, { color: statusColor }]}>{statusLabel}</Text>
        </View>
        <Text style={styles.siteName}>REAP Charge · Grand Anse</Text>
        <Text style={styles.siteMeta}>{sessionChargerLine}</Text>
      </View>

      <View style={styles.ringWrap}>
        <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={RING_SIZE / 2} cy={RING_SIZE / 2} r={RING_RADIUS} fill="none" stroke={colors.tealRingTrack} strokeWidth={14} />
          <Circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RING_RADIUS}
            fill="none"
            stroke={colors.lime}
            strokeWidth={14}
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={ringOffset}
          />
        </Svg>
        <View style={styles.ringCenter}>
          <Text style={styles.socText}>
            {sessionSoc}
            {sessionSoc !== '—' && <Text style={styles.socUnit}>%</Text>}
          </Text>
          <Text style={styles.etaLabel}>{etaLabel}</Text>
        </View>
      </View>

      {paused && (
        <View style={styles.pausedCard}>
          <View style={styles.pausedLabelRow}>
            <View style={styles.pausedDot} />
            <Text style={styles.pausedLabel}>CHARGING PAUSED</Text>
          </View>
          <Text style={styles.pausedBody}>
            The vehicle stopped accepting power at {elapsed}. Billing is paused. Unplug and replug the connector, or
            stop the session — you are only charged for {kwh} kWh.
          </Text>
          <View style={styles.pausedActions}>
            <Pressable accessibilityRole="button" style={styles.retryBtn} onPress={resumeSession}>
              <Text style={styles.retryBtnText}>Retry connection</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.endBtn} onPress={stopSession}>
              <Text style={styles.endBtnText}>End session</Text>
            </Pressable>
          </View>
        </View>
      )}

      {isOffline && (
        <View style={styles.offlineNote}>
          <Text style={styles.offlineNoteText}>
            Offline — meter readings are stored on the charger and will reconcile to your receipt when signal returns.
          </Text>
        </View>
      )}

      <View style={styles.statsGrid}>
        <StatTile value={power} unit=" kW" label="Current power" />
        <StatTile value={kwh} unit=" kWh" label="Delivered" />
        <StatTile value={elapsed} label="Duration" />
        <StatTile value={cost} label={`Cost so far · ${currencyLabel}`} />
      </View>

      <View style={styles.bottom}>
        <View style={styles.secondaryRow}>
          <Pressable style={styles.secondaryBtn} onPress={goIssue} accessibilityRole="button">
            <Text style={styles.secondaryBtnText}>Support</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.secondaryBtn} onPress={goIssue}>
            <Text style={styles.secondaryBtnText}>Report issue</Text>
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" style={styles.stopBtn} onPress={stopSession}>
          <Text style={styles.stopBtnText}>Stop charging</Text>
        </Pressable>
      </View>
    </View>
  );
}

function StatTile({ value, unit, label }: { value: string; unit?: string; label: string }) {
  return (
    <View style={styles.statTile}>
      <Text style={styles.statValue}>
        {value}
        {unit ? <Text style={styles.statUnit}>{unit}</Text> : null}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.tealDeepest, paddingHorizontal: 22 },
  // (ScrollView gets paddingHorizontal through the style; content grows to keep actions at the bottom.)
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pulseDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.lime },
  liveLabel: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 1.5, color: colors.lime },
  siteName: { marginTop: 8, fontFamily: fonts.archivo.semibold, fontSize: 19, color: colors.textOnDark },
  siteMeta: { marginTop: 4, fontFamily: fonts.archivo.regular, fontSize: 12.5, color: colors.textOnDarkMuted },
  ringWrap: { marginTop: 26, alignSelf: 'center', width: RING_SIZE, height: RING_SIZE, alignItems: 'center', justifyContent: 'center' },
  ringCenter: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  socText: { fontFamily: fonts.mono.semibold, fontSize: 56, color: colors.textOnDark },
  socUnit: { fontSize: 24, color: colors.textOnDarkMuted },
  etaLabel: { marginTop: 9, fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 1.1, color: colors.textOnDarkMuted },
  pausedCard: {
    marginTop: 20,
    paddingVertical: 14,
    paddingHorizontal: 15,
    backgroundColor: colors.amberDarkBg,
    borderWidth: 1,
    borderColor: colors.amberDarkBorder,
    borderRadius: 13,
  },
  pausedLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pausedDot: { width: 8, height: 8, borderRadius: 5, backgroundColor: colors.amber },
  pausedLabel: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 1.3, color: colors.amber },
  pausedBody: { marginTop: 7, fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 19, color: colors.amberDarkText },
  pausedActions: { marginTop: 11, flexDirection: 'row', gap: 8 },
  retryBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.amber,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 13, color: colors.amberDarkBg },
  endBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.amberDarkBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 13, color: colors.amberDarkText },
  offlineNote: {
    marginTop: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: colors.tealSurfaceDark,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.tealBorderDark,
    borderRadius: 12,
  },
  offlineNoteText: { fontFamily: fonts.archivo.regular, fontSize: 12.5, lineHeight: 18, color: colors.textOnDarkMuted },
  statsGrid: { marginTop: 28, flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  statTile: { width: '47.7%', backgroundColor: colors.tealSurfaceDark, borderWidth: 1, borderColor: colors.tealBorderDarker, borderRadius: 13, padding: 14 },
  statValue: { fontFamily: fonts.mono.semibold, fontSize: 22, color: colors.textOnDark },
  statUnit: { fontSize: 12, color: colors.textOnDarkMuted },
  statLabel: { marginTop: 7, fontFamily: fonts.archivo.regular, fontSize: 11.5, color: colors.textOnDarkMuted },
  bottom: { marginTop: 'auto', paddingTop: 20, gap: 10 },
  homeLink: { minHeight: 44, justifyContent: 'center', marginBottom: 8 },
  homeLinkText: { fontFamily: fonts.archivo.semibold, fontSize: 15, color: colors.textOnDark },
  homeLinkNote: { fontFamily: fonts.archivo.regular, fontSize: 12, color: colors.textOnDarkMuted },
  simTag: { marginLeft: 'auto', fontFamily: fonts.mono.medium, fontSize: 11, letterSpacing: 1, color: colors.textOnDarkMuted },
  noticeCard: { marginTop: 14, padding: 14, backgroundColor: colors.amberDarkBg, borderWidth: 1, borderColor: colors.amberDarkBorder, borderRadius: 13, gap: 6 },
  noticeTitle: { fontFamily: fonts.mono.semibold, fontSize: 11, letterSpacing: 1.3, color: colors.amber },
  noticeBody: { fontFamily: fonts.archivo.regular, fontSize: 13, lineHeight: 19, color: colors.amberDarkText },
  noticeBtn: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.amber, alignItems: 'center', justifyContent: 'center' },
  noticeBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 13, color: colors.amberDarkBg },
  estimateNote: { marginTop: 10, fontFamily: fonts.archivo.regular, fontSize: 12, lineHeight: 17, color: colors.textOnDarkMuted },
  stopBtnDisabled: { opacity: 0.55 },
  secondaryRow: { flexDirection: 'row', gap: 9 },
  secondaryBtn: { flex: 1, height: 46, borderWidth: 1, borderColor: colors.tealBorderDarker, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  secondaryBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 13.5, color: colors.textOnDarkMuted },
  stopBtn: { height: 56, borderRadius: 13, backgroundColor: colors.textOnDark, alignItems: 'center', justifyContent: 'center' },
  stopBtnText: { fontFamily: fonts.archivo.semibold, fontSize: 16.5, color: colors.tealDeep },
});
